import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MONTHLY_BUDGETS,
  generateRawExpensesDataset,
  resolveMerchantCategory,
  runCleaningPipeline,
  runFilteredCleaningPipeline,
} from './expensePipeline.ts';
import {
  computeCategoryBreakdown,
  computeFutureProjection,
  computeKpis,
  computeMonthlyTrend,
  filterExpenses,
  getHighUtilizationCategories,
  validateExpenseInput,
} from './analytics.ts';

test('deterministic 12-month INR dataset contains 246 raw -> 240 cleaned rows and all Project No. 9 edge cases', () => {
  const raw = generateRawExpensesDataset();
  assert.equal(raw.length, 246, `Expected 246 raw rows, got ${raw.length}`);

  const audit = runCleaningPipeline(raw);
  assert.equal(audit.cleanedRowCount, 240, 'Expected 240 cleaned rows after 6 duplicate removals');
  assert.equal(audit.duplicatesRemoved, 6, 'Expected 6 exact duplicates removed');
  assert.equal(audit.autoCategorisedCount, 23, 'Expected 23 dirty/uncategorised rows handled');
  assert.equal(audit.refundCount, 16, 'Expected 16 negative refund entries preserved');
  assert.equal(audit.totalRefundValue, 26663, 'Expected ₹26,663 total refund credits');
  assert.equal(audit.totalVariance, 0, 'Monthly reconciliation variance must be exact 0.00');

  // Verify month-end boundary dates (including non-leap 2026-02-28 and 12/12 coverage)
  assert.equal(audit.monthEndBoundaryDates.length, 12);
  assert.ok(audit.monthEndBoundaryDates.includes('2025-07-31'));
  assert.ok(audit.monthEndBoundaryDates.includes('2026-02-28'));
  assert.ok(audit.monthEndBoundaryDates.includes('2026-06-30'));
});

test('keyword auto-categoriser accurately maps Ruppes_Budget_Tracker Indian merchants and defaults opaque transfers', () => {
  assert.equal(resolveMerchantCategory('EatClub Box8 Weekday Meals'), 'Food & Cafes');
  assert.equal(resolveMerchantCategory('Reliance Fresh Signature Basket'), 'Supermarket & Staples');
  assert.equal(resolveMerchantCategory('Tata Power Electricity & Mahanagar Gas'), 'Bills & Recharge');
  assert.equal(resolveMerchantCategory('BluSmart EV Airport Cab & Namma Metro'), 'Commute & Fuel');
  assert.equal(resolveMerchantCategory('PharmEasy Prescription & Fitpass Pass'), 'Medical & Wellness');
  assert.equal(resolveMerchantCategory('Vistara Air India Flight & Agoda Resort'), 'Travel & Leisure');
  assert.equal(resolveMerchantCategory('Local Peer Settlement #202602'), 'Uncategorised');
});

test('KPI calculations handle positive spend, negative refunds, and budget breaches accurately', () => {
  const sample = [
    {
      id: 1,
      txDate: '2026-03-05',
      description: 'EatClub Box8 Order',
      category: 'Food & Cafes' as const,
      amount: 6000,
      isRefund: false,
      wasUncategorised: false,
      source: 'seed' as const,
    },
    {
      id: 2,
      txDate: '2026-03-14',
      description: 'Haldirams Family Dining',
      category: 'Food & Cafes' as const,
      amount: 3500,
      isRefund: false,
      wasUncategorised: false,
      source: 'seed' as const,
    },
    {
      id: 3,
      txDate: '2026-03-16',
      description: 'EatClub Refund',
      category: 'Food & Cafes' as const,
      amount: -1000,
      isRefund: true,
      wasUncategorised: false,
      source: 'seed' as const,
    },
  ];

  // Net spend for Food & Cafes in 2026-03 = 6000 + 3500 - 1000 = 8500 > budget 8000 -> 1 breach
  const kpis = computeKpis(sample, DEFAULT_MONTHLY_BUDGETS, {
    month: '2026-03',
    category: 'ALL',
  });
  assert.equal(kpis.totalSpend, 9500);
  assert.equal(kpis.totalRefunds, 1000);
  assert.equal(kpis.netSpend, 8500);
  assert.equal(kpis.budgetBreachCount, 1);

  const breakdown = computeCategoryBreakdown(sample, DEFAULT_MONTHLY_BUDGETS, {
    month: '2026-03',
    category: 'Food & Cafes',
  });
  assert.equal(breakdown.length, 1);
  assert.equal(breakdown[0].isBreach, true);
  assert.equal(breakdown[0].variance, 500);

  const trend = computeMonthlyTrend(sample, DEFAULT_MONTHLY_BUDGETS, 'Food & Cafes');
  assert.equal(trend.length, 1);
  assert.equal(trend[0].netSpend, 8500);
});

test('filterExpenses filters cleanly by month, category, and search query', () => {
  const audit = runCleaningPipeline(generateRawExpensesDataset());
  const marchFood = filterExpenses(audit.cleanedRows, {
    month: '2026-03',
    category: 'Food & Cafes',
    search: 'EatClub',
  });
  assert.ok(marchFood.length > 0);
  for (const row of marchFood) {
    assert.ok(row.txDate.startsWith('2026-03'));
    assert.equal(row.category, 'Food & Cafes');
    assert.ok(row.description.toLowerCase().includes('eatclub'));
  }
});

test('validateExpenseInput rejects empty/invalid inputs and accepts valid INR transactions', () => {
  const emptyFail = validateExpenseInput({
    txDate: '2026-02-30',
    description: '',
    category: 'InvalidCat',
    amount: '0',
  });
  assert.equal(emptyFail.valid, false);
  assert.ok(emptyFail.errors.txDate);
  assert.ok(emptyFail.errors.description);
  assert.ok(emptyFail.errors.category);
  assert.ok(emptyFail.errors.amount);

  const validPass = validateExpenseInput({
    txDate: '2026-06-28',
    description: 'Chai Point & Barista Espresso',
    category: 'Food & Cafes',
    amount: '1850',
    isRefund: false,
  });
  assert.equal(validPass.valid, true);
  assert.equal(validPass.parsed?.amount, 1850);
  assert.equal(validPass.parsed?.isRefund, false);

  const refundPass = validateExpenseInput({
    txDate: '2026-06-28',
    description: 'Tata Cliq Partial Refund',
    category: 'Retail & Apparel',
    amount: '1200',
    isRefund: true,
  });
  assert.equal(refundPass.valid, true);
  assert.equal(refundPass.parsed?.amount, -1200);
  assert.equal(refundPass.parsed?.isRefund, true);
});

test('getHighUtilizationCategories flags >=80% warning and >100% breach sorted descending', () => {
  const sampleBreakdown = [
    {
      category: 'Medical & Wellness' as const,
      grossSpend: 3500,
      refunds: 0,
      netSpend: 3500,
      budget: 4500,
      variance: -1000,
      utilizationPct: 77.8,
      isBreach: false,
      sharePct: 10,
      txCount: 2,
    },
    {
      category: 'Home & Rent' as const,
      grossSpend: 27000,
      refunds: 0,
      netSpend: 27000,
      budget: 30000,
      variance: -3000,
      utilizationPct: 90,
      isBreach: false,
      sharePct: 50,
      txCount: 2,
    },
    {
      category: 'Food & Cafes' as const,
      grossSpend: 8800,
      refunds: 0,
      netSpend: 8800,
      budget: 8000,
      variance: 800,
      utilizationPct: 110,
      isBreach: true,
      sharePct: 40,
      txCount: 4,
    },
  ];

  const alerts = getHighUtilizationCategories(sampleBreakdown, 80);
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].category, 'Food & Cafes');
  assert.equal(alerts[0].alertLevel, 'breach');
  assert.equal(alerts[0].remainingBudget, 0);
  assert.equal(alerts[1].category, 'Home & Rent');
  assert.equal(alerts[1].alertLevel, 'warning');
  assert.equal(alerts[1].remainingBudget, 3000);
});

test('computeFutureProjection computes exact OLS linear regression slope, R2, and end-of-month estimate', () => {
  const synthetic = [
    { id: 1, txDate: '2026-01-31', description: 'M1', category: 'Retail & Apparel' as const, amount: 11000, isRefund: false, wasUncategorised: false, source: 'seed' as const },
    { id: 2, txDate: '2026-02-28', description: 'M2', category: 'Retail & Apparel' as const, amount: 13000, isRefund: false, wasUncategorised: false, source: 'seed' as const },
    { id: 3, txDate: '2026-03-31', description: 'M3', category: 'Retail & Apparel' as const, amount: 15000, isRefund: false, wasUncategorised: false, source: 'seed' as const },
    { id: 4, txDate: '2026-04-30', description: 'M4', category: 'Retail & Apparel' as const, amount: 17000, isRefund: false, wasUncategorised: false, source: 'seed' as const },
  ];

  const projection = computeFutureProjection(synthetic, DEFAULT_MONTHLY_BUDGETS, 'Retail & Apparel');
  assert.equal(projection.slopePerMonth, 2000);
  assert.equal(projection.rSquared, 1);
  assert.equal(projection.regressionEstimate, 19000);
  assert.equal(projection.trendDirection, 'rising');
  assert.equal(projection.status, 'over_budget');
  assert.ok(projection.series.length === 5);
});

test('computeCategoryBreakdown aggregates all 9 categories with exact gross, refund, net, and budget parity', () => {
  const audit = runCleaningPipeline(generateRawExpensesDataset());
  const breakdown = computeCategoryBreakdown(audit.cleanedRows, DEFAULT_MONTHLY_BUDGETS, {
    month: 'ALL',
    category: 'ALL',
  });

  assert.equal(breakdown.length, 9);
  const sumGross = Math.round(breakdown.reduce((s, r) => s + r.grossSpend, 0));
  const sumRefunds = Math.round(breakdown.reduce((s, r) => s + r.refunds, 0));
  const sumNet = Math.round(breakdown.reduce((s, r) => s + r.netSpend, 0));
  const sumBudget = Math.round(breakdown.reduce((s, r) => s + r.budget, 0));
  const sumTx = breakdown.reduce((s, r) => s + r.txCount, 0);

  assert.equal(sumTx, 240);
  assert.equal(sumGross, 1122838);
  assert.equal(sumRefunds, 26663);
  assert.equal(sumNet, 1096175);
  assert.equal(sumBudget, 1140000);
  assert.equal(breakdown.find((r) => r.category === 'Home & Rent')?.isBreach, true);
  assert.equal(breakdown.find((r) => r.category === 'Uncategorised')?.txCount, 3);
});

test('runFilteredCleaningPipeline filters ETL audit KPIs and monthly reconciliation by month and category', () => {
  const raw = generateRawExpensesDataset();

  const aprMedical = runFilteredCleaningPipeline(raw, {
    month: '2026-04',
    category: 'Medical & Wellness',
  });
  assert.equal(aprMedical.cleanedRowCount, 2);
  assert.equal(aprMedical.monthlyReconciliation.length, 1);
  assert.equal(aprMedical.monthlyReconciliation[0].month, '2026-04');
  assert.equal(aprMedical.totalVariance, 0);

  const retailAll = runFilteredCleaningPipeline(raw, {
    month: 'ALL',
    category: 'Retail & Apparel',
  });
  assert.equal(retailAll.cleanedRowCount, 30);
  assert.equal(retailAll.totalRefundValue, 10708);
  assert.equal(retailAll.totalVariance, 0);
});


