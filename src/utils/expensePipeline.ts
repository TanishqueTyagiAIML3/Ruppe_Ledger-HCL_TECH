import { RBT_RAW_LEDGER_SEED } from './rbtSeedData.ts';

export const EXPENSE_CATEGORIES = [
  'Home & Rent',
  'Supermarket & Staples',
  'Food & Cafes',
  'Bills & Recharge',
  'Commute & Fuel',
  'Retail & Apparel',
  'Medical & Wellness',
  'Travel & Leisure',
  'Uncategorised',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface RawExpenseRow {
  rowId: number;
  txDate: string; // YYYY-MM-DD or YYYY-MM-DD HH:MM:SS
  description: string;
  category: string; // May be blank, NULL, N/A, Unknown, or Uncategorised
  amount: number; // Positive outflow or negative refund (INR)
}

export interface ExpenseRecord {
  id: number;
  txDate: string; // Canonical wall-clock YYYY-MM-DD
  description: string;
  category: ExpenseCategory;
  amount: number;
  isRefund: boolean;
  wasUncategorised: boolean;
  source: 'seed' | 'manual';
}

export interface MonthlyBudgetRecord {
  category: ExpenseCategory;
  monthlyLimit: number;
}

export interface MonthlyReconciliationRow {
  month: string;
  rawRowCount: number;
  cleanedRowCount: number;
  duplicatesRemoved: number;
  rawNetTotal: number;
  duplicateNetValue: number;
  cleanedNetTotal: number;
  variance: number;
  hasMonthEndBoundary: boolean;
}

export interface PipelineAuditResult {
  rawRows: RawExpenseRow[];
  cleanedRows: ExpenseRecord[];
  rawRowCount: number;
  cleanedRowCount: number;
  duplicatesRemoved: number;
  duplicateNetValue: number;
  autoCategorisedCount: number;
  autoCategorisedSamples: Array<{
    txDate: string;
    description: string;
    originalCategory: string;
    assignedCategory: ExpenseCategory;
    amount: number;
  }>;
  refundCount: number;
  totalRefundValue: number;
  monthEndBoundaryDates: string[];
  monthlyReconciliation: MonthlyReconciliationRow[];
  totalVariance: number;
}

// Monthly INR category ceilings (Total = ₹95,000 / month; ₹11,40,000 / year)
export const DEFAULT_MONTHLY_BUDGETS: MonthlyBudgetRecord[] = [
  { category: 'Home & Rent', monthlyLimit: 30000 },
  { category: 'Supermarket & Staples', monthlyLimit: 15000 },
  { category: 'Food & Cafes', monthlyLimit: 8000 },
  { category: 'Bills & Recharge', monthlyLimit: 5500 },
  { category: 'Commute & Fuel', monthlyLimit: 7500 },
  { category: 'Retail & Apparel', monthlyLimit: 13500 },
  { category: 'Medical & Wellness', monthlyLimit: 4500 },
  { category: 'Travel & Leisure', monthlyLimit: 11000 },
  { category: 'Uncategorised', monthlyLimit: 0 },
];

export const CATEGORY_KEYWORDS: Record<ExpenseCategory, string[]> = {
  'Home & Rent': ['mygate', 'rent', 'prestige rwa', 'society', 'maintenance', 'brokerage', 'lease'],
  'Supermarket & Staples': [
    'reliance fresh',
    'jiomart',
    'natures basket',
    'licious',
    'more megastore',
    'dmart',
    'kirana',
    'staples',
  ],
  'Food & Cafes': [
    'eatclub',
    'box8',
    'chai point',
    'haldirams',
    'barista',
    'third wave',
    'bikanervala',
    'cafe',
    'dining',
  ],
  'Bills & Recharge': [
    'tata power',
    'jiofiber',
    'vi postpaid',
    'mahanagar gas',
    'bescom',
    'broadband',
    'electricity',
    'piped gas',
  ],
  'Commute & Fuel': [
    'indianoil',
    'xp95',
    'namma metro',
    'blusmart',
    'fastag',
    'hpcl',
    'petrol',
    'airport cab',
    'metro',
  ],
  'Retail & Apparel': [
    'tata cliq',
    'nykaa',
    'reliance digital',
    'ikea',
    'westside',
    'decathlon',
    'apparel',
    'electronics',
  ],
  'Medical & Wellness': [
    'max healthcare',
    'pharmeasy',
    'tata 1mg',
    'fitpass',
    'apollo diagnostics',
    'lab panel',
    'opd',
    'pharmacy',
  ],
  'Travel & Leisure': [
    'vistara',
    'air india',
    'agoda',
    'pvr inox',
    'youtube premium',
    'apple one',
    'indigo',
    'resort',
    'flight',
  ],
  Uncategorised: [],
};

const DIRTY_CATEGORY_SET = new Set([
  '',
  'null',
  'none',
  'n/a',
  'na',
  'unknown',
  'uncategorised',
  'uncategorized',
  'misc',
  '-',
]);

export function normalizeWallClockDate(rawDate: string): string {
  const trimmed = (rawDate || '').trim();
  const datePart = trimmed.split('T')[0].split(' ')[0].trim();
  return datePart;
}

export function resolveMerchantCategory(description: string): ExpenseCategory {
  const normalized = description.trim().toLowerCase();
  for (const category of EXPENSE_CATEGORIES) {
    if (category === 'Uncategorised') continue;
    const keywords = CATEGORY_KEYWORDS[category];
    if (keywords.some((kw) => normalized.includes(kw))) {
      return category;
    }
  }
  return 'Uncategorised';
}

// Backwards-compatible export alias
export const categoriseDescription = resolveMerchantCategory;

export function isValidCategory(value: string): value is ExpenseCategory {
  return (EXPENSE_CATEGORIES as readonly string[]).includes(value);
}

const MONTH_END_LOOKUP: Record<string, string> = {
  '2025-07': '2025-07-31',
  '2025-08': '2025-08-31',
  '2025-09': '2025-09-30',
  '2025-10': '2025-10-31',
  '2025-11': '2025-11-30',
  '2025-12': '2025-12-31',
  '2026-01': '2026-01-31',
  '2026-02': '2026-02-28',
  '2026-03': '2026-03-31',
  '2026-04': '2026-04-30',
  '2026-05': '2026-05-31',
  '2026-06': '2026-06-30',
};

export function generateRawExpensesDataset(_seed = 202507): RawExpenseRow[] {
  return RBT_RAW_LEDGER_SEED.map((row) => ({ ...row }));
}

export function runCleaningPipeline(rawRows: RawExpenseRow[]): PipelineAuditResult {
  const seenKeys = new Set<string>();
  const cleanedRows: ExpenseRecord[] = [];
  const autoCategorisedSamples: PipelineAuditResult['autoCategorisedSamples'] = [];

  let duplicatesRemoved = 0;
  let duplicateNetValue = 0;
  let autoCategorisedCount = 0;
  let refundCount = 0;
  let totalRefundValue = 0;

  const monthlyStats = new Map<
    string,
    {
      rawRowCount: number;
      cleanedRowCount: number;
      duplicatesRemoved: number;
      rawNetTotal: number;
      duplicateNetValue: number;
      cleanedNetTotal: number;
      hasMonthEndBoundary: boolean;
    }
  >();

  const monthEndSet = new Set<string>();
  let nextId = 1;

  for (const row of rawRows) {
    const canonicalDate = normalizeWallClockDate(row.txDate);
    const monthKey = canonicalDate.slice(0, 7);
    if (!monthlyStats.has(monthKey)) {
      monthlyStats.set(monthKey, {
        rawRowCount: 0,
        cleanedRowCount: 0,
        duplicatesRemoved: 0,
        rawNetTotal: 0,
        duplicateNetValue: 0,
        cleanedNetTotal: 0,
        hasMonthEndBoundary: false,
      });
    }
    const mStat = monthlyStats.get(monthKey)!;
    mStat.rawRowCount += 1;
    mStat.rawNetTotal = Math.round((mStat.rawNetTotal + row.amount) * 100) / 100;

    const dedupKey = `${canonicalDate}|${row.description.trim().toLowerCase()}|${row.amount.toFixed(2)}`;
    if (seenKeys.has(dedupKey)) {
      duplicatesRemoved += 1;
      duplicateNetValue = Math.round((duplicateNetValue + row.amount) * 100) / 100;
      mStat.duplicatesRemoved += 1;
      mStat.duplicateNetValue = Math.round((mStat.duplicateNetValue + row.amount) * 100) / 100;
      continue;
    }
    seenKeys.add(dedupKey);

    const trimmedCat = (row.category || '').trim();
    const loweredCat = trimmedCat.toLowerCase();
    const needsAutoCat = DIRTY_CATEGORY_SET.has(loweredCat) || !isValidCategory(trimmedCat);

    const finalCategory: ExpenseCategory = needsAutoCat
      ? resolveMerchantCategory(row.description)
      : trimmedCat;

    if (needsAutoCat) {
      autoCategorisedCount += 1;
      if (autoCategorisedSamples.length < 12) {
        autoCategorisedSamples.push({
          txDate: canonicalDate,
          description: row.description,
          originalCategory: trimmedCat || '(blank)',
          assignedCategory: finalCategory,
          amount: row.amount,
        });
      }
    }

    const isRefund = row.amount < 0;
    if (isRefund) {
      refundCount += 1;
      totalRefundValue = Math.round((totalRefundValue + Math.abs(row.amount)) * 100) / 100;
    }

    if (MONTH_END_LOOKUP[monthKey] === canonicalDate) {
      mStat.hasMonthEndBoundary = true;
      monthEndSet.add(canonicalDate);
    }

    mStat.cleanedRowCount += 1;
    mStat.cleanedNetTotal = Math.round((mStat.cleanedNetTotal + row.amount) * 100) / 100;

    cleanedRows.push({
      id: nextId++,
      txDate: canonicalDate,
      description: row.description.trim(),
      category: finalCategory,
      amount: row.amount,
      isRefund,
      wasUncategorised: needsAutoCat,
      source: 'seed',
    });
  }

  cleanedRows.sort((a, b) => (a.txDate < b.txDate ? 1 : a.txDate > b.txDate ? -1 : b.id - a.id));

  const monthlyReconciliation: MonthlyReconciliationRow[] = Array.from(monthlyStats.entries())
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([month, s]) => {
      const expectedClean = Math.round((s.rawNetTotal - s.duplicateNetValue) * 100) / 100;
      const variance = Math.round((s.cleanedNetTotal - expectedClean) * 100) / 100;
      return {
        month,
        rawRowCount: s.rawRowCount,
        cleanedRowCount: s.cleanedRowCount,
        duplicatesRemoved: s.duplicatesRemoved,
        rawNetTotal: s.rawNetTotal,
        duplicateNetValue: s.duplicateNetValue,
        cleanedNetTotal: s.cleanedNetTotal,
        variance,
        hasMonthEndBoundary: s.hasMonthEndBoundary,
      };
    });

  const totalVariance =
    Math.round(monthlyReconciliation.reduce((acc, row) => acc + Math.abs(row.variance), 0) * 100) /
    100;

  return {
    rawRows,
    cleanedRows,
    rawRowCount: rawRows.length,
    cleanedRowCount: cleanedRows.length,
    duplicatesRemoved,
    duplicateNetValue,
    autoCategorisedCount,
    autoCategorisedSamples,
    refundCount,
    totalRefundValue,
    monthEndBoundaryDates: Array.from(monthEndSet).sort(),
    monthlyReconciliation,
    totalVariance,
  };
}

export interface AuditFilter {
  month: string; // 'ALL' or 'YYYY-MM'
  category: string; // 'ALL' or ExpenseCategory
  search?: string;
}

export function runFilteredCleaningPipeline(
  rawRows: RawExpenseRow[],
  filter: AuditFilter
): PipelineAuditResult {
  const query = (filter.search || '').trim().toLowerCase();
  const hasMonth = filter.month !== 'ALL';
  const hasCategory = filter.category !== 'ALL';
  const hasSearch = query.length > 0;

  if (!hasMonth && !hasCategory && !hasSearch) {
    return runCleaningPipeline(rawRows);
  }

  const matchedRaw = rawRows.filter((row) => {
    const canonicalDate = normalizeWallClockDate(row.txDate);
    if (hasMonth && !canonicalDate.startsWith(filter.month)) {
      return false;
    }

    const trimmedCat = (row.category || '').trim();
    const loweredCat = trimmedCat.toLowerCase();
    const needsAutoCat = DIRTY_CATEGORY_SET.has(loweredCat) || !isValidCategory(trimmedCat);
    const resolvedCategory: ExpenseCategory = needsAutoCat
      ? resolveMerchantCategory(row.description)
      : trimmedCat;

    if (hasCategory && resolvedCategory !== filter.category) {
      return false;
    }

    if (
      hasSearch &&
      !row.description.toLowerCase().includes(query) &&
      !resolvedCategory.toLowerCase().includes(query) &&
      !canonicalDate.includes(query)
    ) {
      return false;
    }

    return true;
  });

  return runCleaningPipeline(matchedRaw);
}

export function expensesToCsv(
  rows: Array<{ txDate: string; description: string; category: string; amount: number; isRefund?: boolean }>
): string {
  const header = 'date,description,category,amount_inr,is_refund';
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = rows.map(
    (r) =>
      `${r.txDate},${escape(r.description)},${escape(r.category)},${r.amount.toFixed(2)},${
        r.amount < 0 ? 'true' : 'false'
      }`
  );
  return [header, ...lines].join('\n');
}

export function generateDataQualityReportMarkdown(audit: PipelineAuditResult): string {
  const lines: string[] = [
    '# Ruppes_Budget_Tracker — Data Quality & Reconciliation Audit Report',
    '',
    '## Pipeline Summary',
    `- **Raw Input Rows**: ${audit.rawRowCount}`,
    `- **Cleaned Output Rows**: ${audit.cleanedRowCount}`,
    `- **Exact Duplicates Removed**: ${audit.duplicatesRemoved} (Value removed: INR ${audit.duplicateNetValue.toLocaleString('en-IN')})`,
    `- **Dirty / Uncategorised Rows Handled**: ${audit.autoCategorisedCount}`,
    `- **Refund Entries Preserved (Negative Amounts)**: ${audit.refundCount} (Total Credits: INR ${audit.totalRefundValue.toLocaleString('en-IN')})`,
    `- **Month-End Boundary Dates Verified**: ${audit.monthEndBoundaryDates.join(', ')}`,
    `- **Cumulative Reconciliation Variance**: INR ${audit.totalVariance.toFixed(2)}`,
    '',
    '## Monthly Totals Reconciliation (Raw vs. Cleaned)',
    '| Month | Raw Rows | Duplicates | Cleaned Rows | Raw Net (INR) | Dup Value (INR) | Cleaned Net (INR) | Variance (INR) |',
    '| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...audit.monthlyReconciliation.map(
      (m) =>
        `| ${m.month} | ${m.rawRowCount} | ${m.duplicatesRemoved} | ${m.cleanedRowCount} | ${m.rawNetTotal.toLocaleString('en-IN')} | ${m.duplicateNetValue.toLocaleString('en-IN')} | ${m.cleanedNetTotal.toLocaleString('en-IN')} | ${m.variance.toFixed(2)} |`
    ),
    '',
  ];
  return lines.join('\n');
}
