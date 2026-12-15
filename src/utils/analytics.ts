import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseRecord,
  type MonthlyBudgetRecord,
  isValidCategory,
} from './expensePipeline.ts';

export interface DashboardFilter {
  month: string; // 'ALL' or 'YYYY-MM'
  category: string; // 'ALL' or ExpenseCategory
  search?: string;
}

export interface DashboardKpis {
  totalSpend: number;
  totalRefunds: number;
  netSpend: number;
  budgetBreachCount: number;
  totalBudgetAllocated: number;
  budgetUtilizationPct: number;
  transactionCount: number;
  refundCount: number;
  activeMonthsCount: number;
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  grossSpend: number;
  refunds: number;
  netSpend: number;
  budget: number;
  variance: number; // positive means over budget
  utilizationPct: number;
  isBreach: boolean;
  sharePct: number;
  txCount: number;
}

export interface HighUtilizationCategory extends CategoryBreakdownItem {
  alertLevel: 'warning' | 'breach';
  remainingBudget: number;
}

export function getHighUtilizationCategories(
  breakdown: CategoryBreakdownItem[],
  thresholdPct = 80
): HighUtilizationCategory[] {
  return breakdown
    .filter((item) => item.budget > 0 && item.utilizationPct >= thresholdPct)
    .map((item) => ({
      ...item,
      alertLevel: (item.utilizationPct > 100 ? 'breach' : 'warning') as
        | 'warning'
        | 'breach',
      remainingBudget: Math.max(0, Math.round((item.budget - item.netSpend) * 100) / 100),
    }))
    .sort((a, b) => b.utilizationPct - a.utilizationPct);
}

export interface MonthlyTrendPoint {
  month: string;
  label: string;
  grossSpend: number;
  refunds: number;
  netSpend: number;
  budgetTarget: number;
  isBreach: boolean;
}

export interface ExpenseFormInput {
  txDate: string;
  description: string;
  category: string;
  amount: string | number;
  isRefund?: boolean;
}

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<'txDate' | 'description' | 'category' | 'amount', string>>;
  parsed?: {
    txDate: string;
    description: string;
    category: ExpenseCategory;
    amount: number;
    isRefund: boolean;
  };
}

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const mIdx = Number(monthStr) - 1;
  if (!yearStr || Number.isNaN(mIdx) || mIdx < 0 || mIdx > 11) {
    return monthKey;
  }
  return `${MONTH_SHORT_NAMES[mIdx]} ${yearStr.slice(2)}`;
}

export function formatINR(amount: number, showSign = false): string {
  const absVal = Math.abs(Math.round(amount));
  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(absVal);

  if (amount < 0) return `-${formatted}`;
  if (showSign && amount > 0) return `+${formatted}`;
  return formatted;
}

export function getAvailableMonths(expenses: ExpenseRecord[]): string[] {
  const set = new Set<string>();
  for (const e of expenses) {
    if (e.txDate && e.txDate.length >= 7) {
      set.add(e.txDate.slice(0, 7));
    }
  }
  return Array.from(set).sort();
}

export function filterExpenses(
  expenses: ExpenseRecord[],
  filter: DashboardFilter
): ExpenseRecord[] {
  const query = (filter.search || '').trim().toLowerCase();
  return expenses.filter((e) => {
    if (filter.month !== 'ALL' && !e.txDate.startsWith(filter.month)) {
      return false;
    }
    if (filter.category !== 'ALL' && e.category !== filter.category) {
      return false;
    }
    if (
      query &&
      !e.description.toLowerCase().includes(query) &&
      !e.category.toLowerCase().includes(query) &&
      !e.txDate.includes(query)
    ) {
      return false;
    }
    return true;
  });
}

export function computeKpis(
  allExpenses: ExpenseRecord[],
  budgets: MonthlyBudgetRecord[],
  filter: DashboardFilter
): DashboardKpis {
  const filtered = filterExpenses(allExpenses, filter);
  const allMonths = getAvailableMonths(allExpenses);
  const activeMonths =
    filter.month === 'ALL'
      ? allMonths.length > 0
        ? allMonths
        : []
      : [filter.month];

  const budgetMap = new Map<string, number>();
  for (const b of budgets) {
    budgetMap.set(b.category, b.monthlyLimit);
  }

  let totalSpend = 0;
  let totalRefunds = 0;
  let refundCount = 0;

  // Track net spend per (month, category) to accurately count budget breaches
  const monthCategoryNet = new Map<string, number>();

  for (const e of filtered) {
    if (e.amount >= 0) {
      totalSpend += e.amount;
    } else {
      totalRefunds += Math.abs(e.amount);
      refundCount += 1;
    }
    const key = `${e.txDate.slice(0, 7)}|${e.category}`;
    monthCategoryNet.set(key, (monthCategoryNet.get(key) || 0) + e.amount);
  }

  const netSpend = Math.round((totalSpend - totalRefunds) * 100) / 100;

  let budgetBreachCount = 0;
  for (const [key, catMonthNet] of monthCategoryNet.entries()) {
    const [, category] = key.split('|');
    const limit = budgetMap.get(category) ?? 0;
    if (limit > 0 && catMonthNet > limit) {
      budgetBreachCount += 1;
    }
  }

  const relevantBudgets =
    filter.category === 'ALL'
      ? budgets
      : budgets.filter((b) => b.category === filter.category);

  const monthlyBudgetTotal = relevantBudgets.reduce((sum, b) => sum + b.monthlyLimit, 0);
  const activeMonthsCount = Math.max(activeMonths.length, 1);
  const totalBudgetAllocated = monthlyBudgetTotal * activeMonthsCount;
  const budgetUtilizationPct =
    totalBudgetAllocated > 0
      ? Math.round((netSpend / totalBudgetAllocated) * 1000) / 10
      : 0;

  return {
    totalSpend: Math.round(totalSpend * 100) / 100,
    totalRefunds: Math.round(totalRefunds * 100) / 100,
    netSpend,
    budgetBreachCount,
    totalBudgetAllocated,
    budgetUtilizationPct,
    transactionCount: filtered.length,
    refundCount,
    activeMonthsCount,
  };
}

export function computeCategoryBreakdown(
  allExpenses: ExpenseRecord[],
  budgets: MonthlyBudgetRecord[],
  filter: DashboardFilter
): CategoryBreakdownItem[] {
  const filtered = filterExpenses(allExpenses, filter);
  const allMonths = getAvailableMonths(allExpenses);
  const monthsMultiplier =
    filter.month === 'ALL' ? Math.max(allMonths.length, 1) : 1;

  const budgetMap = new Map<ExpenseCategory, number>();
  for (const b of budgets) {
    budgetMap.set(b.category, b.monthlyLimit);
  }

  const stats = new Map<
    ExpenseCategory,
    { grossSpend: number; refunds: number; txCount: number }
  >();
  for (const cat of EXPENSE_CATEGORIES) {
    stats.set(cat, { grossSpend: 0, refunds: 0, txCount: 0 });
  }

  for (const e of filtered) {
    const entry = stats.get(e.category);
    if (!entry) continue;
    entry.txCount += 1;
    if (e.amount >= 0) {
      entry.grossSpend += e.amount;
    } else {
      entry.refunds += Math.abs(e.amount);
    }
  }

  const totalNetPositive = Array.from(stats.values()).reduce(
    (acc, s) => acc + Math.max(0, s.grossSpend - s.refunds),
    0
  );

  const categoriesToInclude =
    filter.category === 'ALL'
      ? [...EXPENSE_CATEGORIES]
      : EXPENSE_CATEGORIES.filter((c) => c === filter.category);

  return categoriesToInclude
    .map((category) => {
      const s = stats.get(category)!;
      const netSpend = Math.round((s.grossSpend - s.refunds) * 100) / 100;
      const budget = (budgetMap.get(category) ?? 0) * monthsMultiplier;
      const variance = Math.round((netSpend - budget) * 100) / 100;
      const utilizationPct =
        budget > 0 ? Math.round((netSpend / budget) * 1000) / 10 : 0;
      const sharePct =
        totalNetPositive > 0
          ? Math.round((Math.max(0, netSpend) / totalNetPositive) * 1000) / 10
          : 0;

      return {
        category,
        grossSpend: Math.round(s.grossSpend * 100) / 100,
        refunds: Math.round(s.refunds * 100) / 100,
        netSpend,
        budget,
        variance,
        utilizationPct,
        isBreach: budget > 0 && netSpend > budget,
        sharePct,
        txCount: s.txCount,
      };
    })
    .sort((a, b) => b.netSpend - a.netSpend);
}

export function computeMonthlyTrend(
  allExpenses: ExpenseRecord[],
  budgets: MonthlyBudgetRecord[],
  selectedCategory: string
): MonthlyTrendPoint[] {
  const months = getAvailableMonths(allExpenses);
  const relevantBudgets =
    selectedCategory === 'ALL'
      ? budgets
      : budgets.filter((b) => b.category === selectedCategory);
  const monthlyBudgetTarget = relevantBudgets.reduce(
    (sum, b) => sum + b.monthlyLimit,
    0
  );

  return months.map((month) => {
    const rows = allExpenses.filter(
      (e) =>
        e.txDate.startsWith(month) &&
        (selectedCategory === 'ALL' || e.category === selectedCategory)
    );
    let grossSpend = 0;
    let refunds = 0;
    for (const r of rows) {
      if (r.amount >= 0) grossSpend += r.amount;
      else refunds += Math.abs(r.amount);
    }
    const netSpend = Math.round((grossSpend - refunds) * 100) / 100;
    return {
      month,
      label: formatMonthLabel(month),
      grossSpend: Math.round(grossSpend * 100) / 100,
      refunds: Math.round(refunds * 100) / 100,
      netSpend,
      budgetTarget: monthlyBudgetTarget,
      isBreach: monthlyBudgetTarget > 0 && netSpend > monthlyBudgetTarget,
    };
  });
}

export interface ProjectionChartPoint {
  month: string;
  label: string;
  actualNet: number | null;
  trendLine: number;
  projectedEndOfMonth: number | null;
}

export interface FutureProjectionResult {
  targetMonth: string;
  targetMonthLabel: string;
  projectedSpend: number;
  regressionEstimate: number;
  paceEstimate: number;
  currentMonthSpend: number;
  daysElapsed: number;
  daysInMonth: number;
  monthlyBudgetTarget: number;
  projectedVariance: number; // positive means projected over budget
  projectedUtilizationPct: number;
  slopePerMonth: number;
  intercept: number;
  rSquared: number;
  trendDirection: 'rising' | 'falling' | 'flat';
  status: 'over_budget' | 'near_limit' | 'within_budget';
  dataPointsUsed: number;
  series: ProjectionChartPoint[];
}

function getDaysInYearMonth(monthKey: string): number {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return 30;
  }
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function computeFutureProjection(
  allExpenses: ExpenseRecord[],
  budgets: MonthlyBudgetRecord[],
  selectedCategory: string
): FutureProjectionResult {
  const monthlyTrend = computeMonthlyTrend(allExpenses, budgets, selectedCategory);
  const relevantBudgets =
    selectedCategory === 'ALL'
      ? budgets
      : budgets.filter((b) => b.category === selectedCategory);
  const monthlyBudgetTarget = relevantBudgets.reduce(
    (sum, b) => sum + b.monthlyLimit,
    0
  );

  if (monthlyTrend.length === 0) {
    return {
      targetMonth: '2026-06',
      targetMonthLabel: 'Jun 26',
      projectedSpend: 0,
      regressionEstimate: 0,
      paceEstimate: 0,
      currentMonthSpend: 0,
      daysElapsed: 1,
      daysInMonth: 30,
      monthlyBudgetTarget,
      projectedVariance: -monthlyBudgetTarget,
      projectedUtilizationPct: 0,
      slopePerMonth: 0,
      intercept: 0,
      rSquared: 0,
      trendDirection: 'flat',
      status: 'within_budget',
      dataPointsUsed: 0,
      series: [],
    };
  }

  const latestPoint = monthlyTrend[monthlyTrend.length - 1];
  const targetMonth = latestPoint.month;
  const targetMonthLabel = latestPoint.label;
  const daysInMonth = getDaysInYearMonth(targetMonth);

  // Determine current activity progress in the latest month
  const currentMonthTx = allExpenses.filter(
    (e) =>
      e.txDate.startsWith(targetMonth) &&
      (selectedCategory === 'ALL' || e.category === selectedCategory)
  );
  const maxTxDay = currentMonthTx.reduce((maxD, tx) => {
    const day = Number(tx.txDate.slice(8, 10));
    return Number.isFinite(day) && day > maxD ? day : maxD;
  }, 1);
  const daysElapsed = Math.min(daysInMonth, Math.max(1, maxTxDay));
  const currentMonthSpend = latestPoint.netSpend;
  const paceEstimate =
    Math.round(((currentMonthSpend / daysElapsed) * daysInMonth) * 100) / 100;

  // Use completed historical months for OLS when latest month is partial; otherwise fit all months
  const regressionSource =
    monthlyTrend.length >= 3 && daysElapsed < daysInMonth
      ? monthlyTrend.slice(0, -1)
      : monthlyTrend;

  const n = regressionSource.length;
  let slope = 0;
  let intercept = regressionSource[0].netSpend;
  let rSquared = 0;

  if (n >= 2) {
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    for (let i = 0; i < n; i++) {
      const y = regressionSource[i].netSpend;
      sumX += i;
      sumY += y;
      sumXY += i * y;
      sumXX += i * i;
    }
    const denom = n * sumXX - sumX * sumX;
    if (denom !== 0) {
      slope = (n * sumXY - sumX * sumY) / denom;
      intercept = (sumY - slope * sumX) / n;
    }
    const meanY = sumY / n;
    let ssTot = 0;
    let ssRes = 0;
    for (let i = 0; i < n; i++) {
      const y = regressionSource[i].netSpend;
      const yHat = intercept + slope * i;
      ssTot += (y - meanY) ** 2;
      ssRes += (y - yHat) ** 2;
    }
    rSquared = ssTot > 0 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 1;
  }

  // Predict at target index (if partial month, predict at index n; if full month, predict next cycle n)
  const isPartialMonth = daysElapsed < daysInMonth;
  const targetX = isPartialMonth ? n : n;
  const rawRegressionPred = Math.max(0, intercept + slope * targetX);
  const regressionEstimate = Math.round(rawRegressionPred);

  // Blend OLS trend estimate with live month-to-date pace (weighted by month progress)
  const completionRatio = daysElapsed / daysInMonth;
  const paceWeight = isPartialMonth ? 0.55 * completionRatio : 0.35;
  const blended =
    regressionEstimate * (1 - paceWeight) + Math.max(0, paceEstimate) * paceWeight;
  const projectedSpend = Math.round(Math.max(currentMonthSpend > 0 && isPartialMonth ? currentMonthSpend : 0, blended));

  const projectedVariance = Math.round(projectedSpend - monthlyBudgetTarget);
  const projectedUtilizationPct =
    monthlyBudgetTarget > 0
      ? Math.round((projectedSpend / monthlyBudgetTarget) * 1000) / 10
      : 0;

  const trendDirection: FutureProjectionResult['trendDirection'] =
    slope > 150 ? 'rising' : slope < -150 ? 'falling' : 'flat';

  const status: FutureProjectionResult['status'] =
    monthlyBudgetTarget > 0 && projectedSpend > monthlyBudgetTarget
      ? 'over_budget'
      : monthlyBudgetTarget > 0 && projectedUtilizationPct >= 80
      ? 'near_limit'
      : 'within_budget';

  // Build chart series (last 6 months + projected point)
  const recentWindowStart = Math.max(0, monthlyTrend.length - 6);
  const series: ProjectionChartPoint[] = [];
  for (let i = recentWindowStart; i < monthlyTrend.length; i++) {
    const pt = monthlyTrend[i];
    series.push({
      month: pt.month,
      label: pt.label,
      actualNet: pt.netSpend,
      trendLine: Math.round(Math.max(0, intercept + slope * i)),
      projectedEndOfMonth: null,
    });
  }
  series.push({
    month: 'PROJECTED',
    label: isPartialMonth ? `${targetMonthLabel} Est.` : 'Next EOM',
    actualNet: null,
    trendLine: regressionEstimate,
    projectedEndOfMonth: projectedSpend,
  });

  return {
    targetMonth,
    targetMonthLabel,
    projectedSpend,
    regressionEstimate,
    paceEstimate: Math.round(paceEstimate),
    currentMonthSpend: Math.round(currentMonthSpend),
    daysElapsed,
    daysInMonth,
    monthlyBudgetTarget,
    projectedVariance,
    projectedUtilizationPct,
    slopePerMonth: Math.round(slope),
    intercept: Math.round(intercept),
    rSquared: Math.round(rSquared * 100) / 100,
    trendDirection,
    status,
    dataPointsUsed: n,
    series,
  };
}

export function validateExpenseInput(input: ExpenseFormInput): ValidationResult {
  const errors: ValidationResult['errors'] = {};

  const txDate = (input.txDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(txDate)) {
    errors.txDate = 'Enter a valid date in YYYY-MM-DD format.';
  } else {
    const parsedDate = new Date(`${txDate}T00:00:00Z`);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== txDate) {
      errors.txDate = 'Date does not exist on the calendar.';
    }
  }

  const description = (input.description || '').trim();
  if (description.length < 2) {
    errors.description = 'Description must be at least 2 characters.';
  } else if (description.length > 160) {
    errors.description = 'Description must be 160 characters or fewer.';
  }

  const category = (input.category || '').trim();
  if (!isValidCategory(category)) {
    errors.category = 'Select a valid expense category.';
  }

  const numericAmount =
    typeof input.amount === 'number' ? input.amount : Number(String(input.amount).trim());
  if (!Number.isFinite(numericAmount) || numericAmount === 0) {
    errors.amount = 'Enter a non-zero INR amount.';
  } else if (Math.abs(numericAmount) > 50000000) {
    errors.amount = 'Amount exceeds ₹5,00,00,000 transaction limit.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  const signedAmount = input.isRefund
    ? -Math.abs(numericAmount)
    : numericAmount;

  return {
    valid: true,
    errors: {},
    parsed: {
      txDate,
      description,
      category: category as ExpenseCategory,
      amount: Math.round(signedAmount * 100) / 100,
      isRefund: signedAmount < 0,
    },
  };
}
