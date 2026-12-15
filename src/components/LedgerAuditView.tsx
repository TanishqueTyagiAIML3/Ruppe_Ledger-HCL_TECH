import React, { useEffect, useRef, useState } from 'react';
import { Download, Trash2, Check } from 'lucide-react';
import {
  ExpenseCategory,
  ExpenseRecord,
  MonthlyBudgetRecord,
  PipelineAuditResult,
  expensesToCsv,
  generateDataQualityReportMarkdown,
} from '../utils/expensePipeline';
import { formatINR } from '../utils/analytics';

interface LedgerAuditViewProps {
  filteredExpenses: ExpenseRecord[];
  budgets: MonthlyBudgetRecord[];
  audit: PipelineAuditResult;
  selectedMonthLabel: string;
  selectedCategory: string;
  onResetCategory?: () => void;
  onDeleteExpense: (id: number) => Promise<void>;
  onUpdateBudget: (category: ExpenseCategory, monthlyLimit: number) => Promise<void>;
}

function triggerTextDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function LedgerAuditView({
  filteredExpenses,
  budgets,
  audit,
  selectedMonthLabel,
  selectedCategory,
  onResetCategory,
  onDeleteExpense,
  onUpdateBudget,
}: LedgerAuditViewProps) {
  const [subTab, setSubTab] = useState<'ledger' | 'audit' | 'budgets'>('ledger');
  const [page, setPage] = useState(1);
  const [editingBudgets, setEditingBudgets] = useState<Record<string, string>>({});
  const [savedCat, setSavedCat] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setPage(1);
  }, [filteredExpenses.length, selectedMonthLabel, selectedCategory]);

  useEffect(() => {
    setEditingBudgets({});
  }, [budgets]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(filteredExpenses.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleRows = filteredExpenses.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const handleSaveBudget = async (category: ExpenseCategory, fallbackLimit: number) => {
    setBudgetError(null);
    const raw = editingBudgets[category] ?? String(fallbackLimit);
    const val = Number(raw);
    if (!Number.isFinite(val) || val <= 0) {
      setBudgetError(`Enter a valid positive INR budget for ${category}.`);
      return;
    }
    try {
      await onUpdateBudget(category, Math.round(val));
      setEditingBudgets((prev) => {
        const next = { ...prev };
        delete next[category];
        return next;
      });
      setSavedCat(category);
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
      savedTimerRef.current = window.setTimeout(() => {
        setSavedCat(null);
        savedTimerRef.current = null;
      }, 1800);
    } catch (err: any) {
      setBudgetError(err?.message || 'Unable to save budget.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation + Export Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Ledger and Audit Views"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#111827] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'ledger'}
            onClick={() => setSubTab('ledger')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'ledger'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Transaction Ledger ({filteredExpenses.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'audit'}
            onClick={() => setSubTab('audit')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'audit'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            ETL Quality & Reconciliation
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'budgets'}
            onClick={() => setSubTab('budgets')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'budgets'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Monthly Budgets
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              triggerTextDownload(
                'raw_expenses.csv',
                expensesToCsv(audit.rawRows),
                'text/csv;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            raw_expenses.csv
          </button>
          <button
            type="button"
            onClick={() =>
              triggerTextDownload(
                'cleaned_expenses.csv',
                expensesToCsv(filteredExpenses),
                'text/csv;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            cleaned_expenses.csv
          </button>
          <button
            type="button"
            onClick={() =>
              triggerTextDownload(
                'data_quality_report.md',
                generateDataQualityReportMarkdown(audit),
                'text/markdown;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            data_quality_report.md
          </button>
        </div>
      </div>

      {subTab === 'ledger' && (
        <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Amount (INR)</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400 text-sm">
                      No transactions match your active month, category, or search filter.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                        {row.txDate}
                      </td>
                      <td className="py-2.5 px-4 text-slate-100 max-w-md truncate">
                        {row.description}
                        {row.wasUncategorised && (
                          <span className="ml-2 text-xs text-sky-400">
                            · Auto-categorised
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                        <span
                          className={
                            row.isRefund ? 'text-emerald-400 font-medium' : 'text-slate-400'
                          }
                        >
                          {row.isRefund ? 'Refund Credit' : 'Debit'}
                        </span>
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums text-xs font-semibold whitespace-nowrap ${
                          row.isRefund ? 'text-emerald-400' : 'text-slate-100'
                        }`}
                      >
                        {formatINR(row.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(row.id)}
                          aria-label={`Delete ${row.description} on ${row.txDate}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-950/50 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
              <span className="font-mono tabular-nums">
                Page {safePage} of {totalPages} · {filteredExpenses.length} entries
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-slate-700 px-3 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-md border border-slate-700 px-3 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {subTab === 'audit' && (
        <div className="space-y-6">
          {/* Edge Case Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div className="text-xs text-slate-400">Raw to Cleaned Rows</div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-100">
                {audit.rawRowCount} → {audit.cleanedRowCount}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                {audit.duplicatesRemoved} exact duplicates removed ({formatINR(audit.duplicateNetValue)})
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div className="text-xs text-slate-400">Auto-Categorised Rows</div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-sky-400">
                {audit.autoCategorisedCount}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Blank &amp; uncategorised entries mapped via keyword rules
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div className="text-xs text-slate-400">Refunds Preserved</div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-emerald-400">
                {audit.refundCount} ({formatINR(audit.totalRefundValue)})
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Negative inflows retained for accurate net spend
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div className="text-xs text-slate-400">Reconciliation Variance</div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-emerald-400">
                ₹{audit.totalVariance.toFixed(2)}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                {audit.monthEndBoundaryDates.length} month-end boundary dates verified
              </div>
            </div>
          </div>

          {/* Monthly Reconciliation Table */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
            <div className="border-b border-slate-800 px-5 py-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Monthly Reconciliation Audit (Raw CSV vs. Cleaned Ledger)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Active slice: {selectedMonthLabel} ·{' '}
                  {selectedCategory === 'ALL' ? 'All Categories' : selectedCategory} · Verifies Raw Net − Duplicate Value = Cleaned Net
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {audit.monthlyReconciliation.length}{' '}
                {audit.monthlyReconciliation.length === 1 ? 'month' : 'months'} matched
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 px-4">Month</th>
                    <th className="py-2.5 px-4 text-right">Raw Rows</th>
                    <th className="py-2.5 px-4 text-right">Duplicates</th>
                    <th className="py-2.5 px-4 text-right">Cleaned Rows</th>
                    <th className="py-2.5 px-4 text-right">Raw Net (INR)</th>
                    <th className="py-2.5 px-4 text-right">Dup Value</th>
                    <th className="py-2.5 px-4 text-right">Cleaned Net</th>
                    <th className="py-2.5 px-4 text-right">Variance</th>
                    <th className="py-2.5 px-4">Month-End Boundary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {audit.monthlyReconciliation.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center font-sans text-slate-400">
                        No reconciliation records match the active month, category, or search filter.
                      </td>
                    </tr>
                  ) : (
                    audit.monthlyReconciliation.map((m) => (
                      <tr key={m.month} className="hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 text-slate-200">{m.month}</td>
                        <td className="py-2.5 px-4 text-right text-slate-300">{m.rawRowCount}</td>
                        <td className="py-2.5 px-4 text-right text-amber-400">{m.duplicatesRemoved}</td>
                        <td className="py-2.5 px-4 text-right text-slate-200">{m.cleanedRowCount}</td>
                        <td className="py-2.5 px-4 text-right text-slate-300">{formatINR(m.rawNetTotal)}</td>
                        <td className="py-2.5 px-4 text-right text-amber-400">{formatINR(m.duplicateNetValue)}</td>
                        <td className="py-2.5 px-4 text-right text-slate-100 font-semibold">{formatINR(m.cleanedNetTotal)}</td>
                        <td className="py-2.5 px-4 text-right text-emerald-400">₹{m.variance.toFixed(2)}</td>
                        <td className="py-2.5 px-4 font-sans text-emerald-400">
                          {m.hasMonthEndBoundary ? 'Verified' : 'None'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {subTab === 'budgets' && (
        <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="border-b border-slate-800 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Category Monthly Budget Limits
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {selectedCategory === 'ALL'
                  ? 'Adjust monthly INR ceilings to recalculate budget breach counts and chart thresholds immediately'
                  : `Showing monthly INR ceiling for ${selectedCategory}`}
              </p>
            </div>
            {selectedCategory !== 'ALL' && onResetCategory && (
              <button
                type="button"
                onClick={onResetCategory}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-slate-100 transition-colors whitespace-nowrap"
              >
                Show All Categories
              </button>
            )}
            {budgetError && (
              <p className="w-full mt-1 text-xs text-red-400" role="alert">
                {budgetError}
              </p>
            )}
          </div>
          <div className="divide-y divide-slate-800">
            {(selectedCategory === 'ALL'
              ? budgets
              : budgets.filter((b) => b.category === selectedCategory)
            ).map((b) => {
              const inputVal = editingBudgets[b.category] ?? String(b.monthlyLimit);
              return (
                <div
                  key={b.category}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                >
                  <label
                    htmlFor={`budget-${b.category}`}
                    className="text-sm font-medium text-slate-200"
                  >
                    {b.category}
                  </label>
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-mono text-slate-400">₹</span>
                    <input
                      id={`budget-${b.category}`}
                      type="number"
                      min={100}
                      step={500}
                      value={inputVal}
                      onChange={(e) =>
                        setEditingBudgets((prev) => ({
                          ...prev,
                          [b.category]: e.target.value,
                        }))
                      }
                      className="w-32 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-right font-mono tabular-nums text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveBudget(b.category, b.monthlyLimit)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap"
                    >
                      {savedCat === b.category ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Saved
                        </>
                      ) : (
                        'Update'
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
