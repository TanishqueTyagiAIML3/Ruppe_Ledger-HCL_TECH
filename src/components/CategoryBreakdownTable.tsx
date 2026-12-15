import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { CategoryBreakdownItem, formatINR } from '../utils/analytics';

interface CategoryBreakdownTableProps {
  categoryBreakdown: CategoryBreakdownItem[];
  selectedMonthLabel: string;
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
}

export function CategoryBreakdownTable({
  categoryBreakdown,
  selectedMonthLabel,
  selectedCategory,
  onSelectCategory,
}: CategoryBreakdownTableProps) {
  const totals = categoryBreakdown.reduce(
    (acc, item) => ({
      txCount: acc.txCount + item.txCount,
      grossSpend: acc.grossSpend + item.grossSpend,
      refunds: acc.refunds + item.refunds,
      netSpend: acc.netSpend + item.netSpend,
      budget: acc.budget + item.budget,
    }),
    { txCount: 0, grossSpend: 0, refunds: 0, netSpend: 0, budget: 0 }
  );

  const totalUtilizationPct =
    totals.budget > 0
      ? Math.round((totals.netSpend / totals.budget) * 1000) / 10
      : 0;
  const totalOverBudget = totals.budget > 0 && totals.netSpend > totals.budget;
  const totalNearLimit = !totalOverBudget && totalUtilizationPct >= 80;

  return (
    <section
      aria-label="Category-Wise Spend and Budget Breakdown"
      data-testid="category-breakdown-table"
      className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Category-Wise Budget &amp; Spend Summary
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Gross outflow, refund credits, net spend, and budget ceiling status · {selectedMonthLabel} · Click any row to filter
          </p>
        </div>

        {selectedCategory !== 'ALL' && (
          <button
            type="button"
            onClick={() => onSelectCategory('ALL')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Show All Categories
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-3 px-5 font-medium">Category</th>
              <th className="py-3 px-3 text-right font-medium">Txns</th>
              <th className="py-3 px-4 text-right font-medium">Gross Spend</th>
              <th className="py-3 px-4 text-right font-medium">Refunds / Credits</th>
              <th className="py-3 px-4 text-right font-medium">Net Spend</th>
              <th className="py-3 px-4 text-right font-medium">Budget Limit</th>
              <th className="py-3 px-4 text-right font-medium">Utilization</th>
              <th className="py-3 px-5 text-right font-medium">Budget Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {categoryBreakdown.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-400">
                  No category records match the current filter.
                </td>
              </tr>
            ) : (
              categoryBreakdown.map((item) => {
                const isSelected = selectedCategory === item.category;
                const isAuditBucket = item.budget <= 0;
                const isOver = !isAuditBucket && item.isBreach;
                const isNear = !isAuditBucket && !isOver && item.utilizationPct >= 80;
                const barWidth = Math.min(100, Math.max(0, item.utilizationPct));

                const barColor = isAuditBucket
                  ? 'bg-slate-500'
                  : isOver
                  ? 'bg-red-500'
                  : isNear
                  ? 'bg-amber-400'
                  : 'bg-teal-400';

                return (
                  <tr
                    key={item.category}
                    data-testid={`category-row-${item.category}`}
                    onClick={() =>
                      onSelectCategory(isSelected ? 'ALL' : item.category)
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-cyan-950/35 hover:bg-cyan-950/45'
                        : 'hover:bg-slate-800/45'
                    }`}
                  >
                    <td className="py-3 px-5 font-medium text-slate-100 whitespace-nowrap">
                      <span>{item.category}</span>
                      <span className="ml-2 text-[11px] font-mono tabular-nums text-slate-500">
                        {item.sharePct}%
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {item.txCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {formatINR(item.grossSpend)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                        item.refunds > 0 ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {item.refunds > 0 ? `-${formatINR(item.refunds)}` : '₹0'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-100 whitespace-nowrap">
                      {formatINR(item.netSpend)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {isAuditBucket ? '₹0 (Audit)' : formatINR(item.budget)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2.5">
                        <div className="hidden sm:block h-1.5 w-16 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${isAuditBucket ? 0 : barWidth}%` }}
                          />
                        </div>
                        <span className="font-mono tabular-nums text-slate-200 w-12 text-right">
                          {isAuditBucket ? '—' : `${item.utilizationPct.toFixed(1)}%`}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {isAuditBucket ? (
                        <span className="inline-flex items-center gap-1 text-slate-400 font-medium">
                          <Info className="h-3.5 w-3.5 shrink-0" />
                          Audit Bucket
                        </span>
                      ) : isOver ? (
                        <span className="inline-flex items-center gap-1 text-red-400 font-medium">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          Over Budget (+{formatINR(item.variance)})
                        </span>
                      ) : isNear ? (
                        <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          Near Limit
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          Within Budget
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {categoryBreakdown.length > 0 && (
            <tfoot>
              <tr className="border-t border-slate-700 bg-[#0D1424] font-semibold">
                <td className="py-3 px-5 text-slate-100 whitespace-nowrap">
                  Total ({categoryBreakdown.length} categories)
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                  {totals.txCount}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                  {formatINR(totals.grossSpend)}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                  {totals.refunds > 0 ? `-${formatINR(totals.refunds)}` : '₹0'}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-sky-400 whitespace-nowrap">
                  {formatINR(totals.netSpend)}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                  {formatINR(totals.budget)}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                  {totals.budget > 0 ? `${totalUtilizationPct.toFixed(1)}%` : '—'}
                </td>
                <td className="py-3 px-5 text-right whitespace-nowrap">
                  {totalOverBudget ? (
                    <span className="text-red-400">
                      Over Budget (+{formatINR(totals.netSpend - totals.budget)})
                    </span>
                  ) : totalNearLimit ? (
                    <span className="text-amber-400">Near Limit (≥80%)</span>
                  ) : (
                    <span className="text-emerald-400">Within Budget</span>
                  )}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}
