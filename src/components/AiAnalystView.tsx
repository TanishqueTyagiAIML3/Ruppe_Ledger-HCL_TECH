import React, { useState } from 'react';
import { Brain, ExternalLink, Search } from 'lucide-react';
import {
  CategoryBreakdownItem,
  DashboardKpis,
  FutureProjectionResult,
  MonthlyTrendPoint,
  formatINR,
} from '../utils/analytics';
import { GeminiAdvisorChat } from './GeminiAdvisorChat';

interface AiAnalystViewProps {
  kpis: DashboardKpis;
  categoryBreakdown: CategoryBreakdownItem[];
  monthlyTrend: MonthlyTrendPoint[];
  futureProjection: FutureProjectionResult;
  selectedMonthLabel: string;
  selectedCategory: string;
}

interface GroundedSource {
  title: string;
  uri: string;
}

const BENCHMARK_PRESETS = [
  'Current RBI repo rate, Indian CPI inflation, and top high-yield savings / FD rates in India',
  'Best ways to optimize monthly household expenses in India under New vs Old Tax Regime',
  'Recommended emergency fund liquid mutual fund yields in India right now',
];

function cleanInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1');
}

function renderMarkdownLines(text: string) {
  const lines = text.split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed || trimmed === '---' || trimmed === '***') {
      elements.push(<div key={`sp-${i}`} className="h-2" />);
      i += 1;
      continue;
    }

    // Parse Markdown pipe tables cleanly
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim().startsWith('|') &&
        lines[i].trim().endsWith('|')
      ) {
        tableLines.push(lines[i].trim());
        i += 1;
      }

      const parsedRows = tableLines
        .filter((row) => !/^\|[\s:|-]+\|$/.test(row))
        .map((row) =>
          row
            .slice(1, -1)
            .split('|')
            .map((cell) => cleanInlineMarkdown(cell.trim()))
        );

      if (parsedRows.length > 0) {
        const [header, ...body] = parsedRows;
        elements.push(
          <div
            key={`tbl-${i}`}
            className="my-3 overflow-x-auto rounded-lg border border-slate-800"
          >
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/70 text-slate-300">
                  {header.map((col, cIdx) => (
                    <th key={cIdx} className="py-2 px-3 font-semibold">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {body.map((row, rIdx) => (
                  <tr key={rIdx} className="text-slate-300">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="py-1.5 px-3 font-mono tabular-nums"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      continue;
    }

    if (trimmed.startsWith('#### ')) {
      elements.push(
        <h4 key={i} className="text-xs font-semibold uppercase tracking-wide text-sky-300 mt-3.5 mb-1">
          {cleanInlineMarkdown(trimmed.slice(5))}
        </h4>
      );
    } else if (trimmed.startsWith('### ')) {
      elements.push(
        <h4 key={i} className="text-sm font-semibold text-slate-100 mt-3 mb-1">
          {cleanInlineMarkdown(trimmed.slice(4))}
        </h4>
      );
    } else if (trimmed.startsWith('## ')) {
      elements.push(
        <h3 key={i} className="text-base font-semibold text-slate-100 mt-4 mb-1.5">
          {cleanInlineMarkdown(trimmed.slice(3))}
        </h3>
      );
    } else if (trimmed.startsWith('# ')) {
      elements.push(
        <h3 key={i} className="text-base font-bold text-slate-100 mt-3 mb-1.5">
          {cleanInlineMarkdown(trimmed.slice(2))}
        </h3>
      );
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      elements.push(
        <div key={i} className="flex gap-2 text-sm text-slate-300 leading-relaxed pl-2">
          <span className="text-slate-500 select-none">•</span>
          <span>{cleanInlineMarkdown(trimmed.slice(2))}</span>
        </div>
      );
    } else {
      elements.push(
        <p key={i} className="text-sm text-slate-300 leading-relaxed">
          {cleanInlineMarkdown(trimmed)}
        </p>
      );
    }
    i += 1;
  }

  return elements;
}

export function AiAnalystView({
  kpis,
  categoryBreakdown,
  monthlyTrend,
  futureProjection,
  selectedMonthLabel,
  selectedCategory,
}: AiAnalystViewProps) {
  const [question, setQuestion] = useState('');
  const [deepLoading, setDeepLoading] = useState(false);
  const [deepError, setDeepError] = useState<string | null>(null);
  const [deepAnalysis, setDeepAnalysis] = useState<string | null>(null);
  const [deepModel, setDeepModel] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState(BENCHMARK_PRESETS[0]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchAnswer, setSearchAnswer] = useState<string | null>(null);
  const [searchModel, setSearchModel] = useState<string | null>(null);
  const [groundingUnavailable, setGroundingUnavailable] = useState(false);
  const [sources, setSources] = useState<GroundedSource[]>([]);

  const runDeepAnalysis = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setDeepLoading(true);
    setDeepError(null);

    try {
      const summary = {
        scope: {
          period: selectedMonthLabel,
          category: selectedCategory,
          activeMonthsCount: kpis.activeMonthsCount,
        },
        kpis: {
          totalSpendINR: kpis.totalSpend,
          totalRefundsINR: kpis.totalRefunds,
          netSpendINR: kpis.netSpend,
          totalBudgetAllocatedINR: kpis.totalBudgetAllocated,
          utilizationPct: kpis.budgetUtilizationPct,
          budgetBreachCount: kpis.budgetBreachCount,
        },
        categories: categoryBreakdown.map((c) => ({
          category: c.category,
          netSpendINR: c.netSpend,
          budgetINR: c.budget,
          varianceINR: c.variance,
          isBreach: c.isBreach,
        })),
        recentMonths: monthlyTrend.slice(-6).map((m) => ({
          month: m.month,
          netSpendINR: m.netSpend,
          budgetTargetINR: m.budgetTarget,
          isBreach: m.isBreach,
        })),
      };

      const res = await fetch('/api/ai/deep-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ summary, question }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Deep budget analysis failed.');
      }
      setDeepAnalysis(data.analysis);
      setDeepModel(data.model);
    } catch (err: any) {
      setDeepError(err?.message || 'Unable to run Gemini deep analysis.');
    } finally {
      setDeepLoading(false);
    }
  };

  const runMarketSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchQuery).trim();
    if (!q) return;
    setSearchLoading(true);
    setSearchError(null);

    try {
      const avgMonthlyNet =
        kpis.activeMonthsCount > 0 ? kpis.netSpend / kpis.activeMonthsCount : kpis.netSpend;

      const res = await fetch('/api/ai/market-benchmarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, monthlyNetSpend: avgMonthlyNet }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Benchmark query failed.');
      }
      setSearchAnswer(data.answer);
      setSearchModel(data.model || null);
      setGroundingUnavailable(Boolean(data.groundingUnavailable));
      setSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (err: any) {
      setSearchError(err?.message || 'Unable to fetch market benchmarks.');
    } finally {
      setSearchLoading(false);
    }
  };

  const avgMonthlyNet =
    kpis.activeMonthsCount > 0 ? kpis.netSpend / kpis.activeMonthsCount : kpis.netSpend;

  return (
    <div className="space-y-6">
      <GeminiAdvisorChat
        kpis={kpis}
        categoryBreakdown={categoryBreakdown}
        futureProjection={futureProjection}
        selectedMonthLabel={selectedMonthLabel}
        selectedCategory={selectedCategory}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Left: Deep Budget Strategist (High Thinking) */}
      <section className="xl:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-5 flex flex-col">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Deep Budget Strategist
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              High-reasoning audit of your filtered ledger ({selectedMonthLabel} ·{' '}
              {formatINR(kpis.netSpend)} net spend · {kpis.budgetBreachCount} breaches)
            </p>
          </div>
          <Brain className="h-5 w-5 text-sky-400 shrink-0" />
        </div>

        <form onSubmit={runDeepAnalysis} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="deep-question-input"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Optional focus question
            </label>
            <input
              id="deep-question-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g., How can I cut ₹8,000/month without touching rent or healthcare?"
              className="w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={deepLoading}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {deepLoading ? 'Analyzing with High Thinking...' : 'Run Deep Budget Audit'}
          </button>
        </form>

        {deepError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-900/80 bg-red-950/40 px-4 py-3 text-xs text-red-300"
          >
            {deepError}
          </div>
        )}

        <div className="mt-5 flex-1 rounded-lg border border-slate-800 bg-[#0B1120] p-4 min-h-[260px]">
          {deepLoading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-4 w-1/3 rounded bg-slate-800" />
              <div className="h-3 w-full rounded bg-slate-800/80" />
              <div className="h-3 w-5/6 rounded bg-slate-800/80" />
              <div className="h-3 w-4/6 rounded bg-slate-800/80" />
            </div>
          ) : deepAnalysis ? (
            <div>
              {deepModel && (
                <div className="text-xs text-slate-500 mb-3">
                  Model: {deepModel}
                </div>
              )}
              <div className="space-y-1">{renderMarkdownLines(deepAnalysis)}</div>
            </div>
          ) : (
            <div className="flex h-full flex-col justify-center text-sm text-slate-400">
              <p className="text-slate-300 font-medium">
                Ready to diagnose category breaches and cash-flow leakage
              </p>
              <p className="mt-1 text-xs text-slate-400 max-w-md leading-relaxed">
                Uses Gemini 4 High Thinking on your exact INR spending, refund recovery rate, and monthly variance totals to generate a prioritized savings roadmap.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Right: Google Search Grounding for Live Indian Finance Benchmarks */}
      <section className="xl:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-5 flex flex-col">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Live Indian Finance Benchmarks
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Grounded with live Google Search · Benchmark against {formatINR(avgMonthlyNet)}/mo average spend
            </p>
          </div>
          <Search className="h-5 w-5 text-emerald-400 shrink-0" />
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {BENCHMARK_PRESETS.map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setSearchQuery(preset);
                  runMarketSearch(preset);
                }}
                className="text-left rounded-lg border border-slate-800 bg-[#0B1120] px-3 py-1.5 text-xs text-slate-300 hover:border-slate-700 hover:text-slate-100 transition-colors"
              >
                {idx === 0
                  ? 'RBI Repo & FD Rates'
                  : idx === 1
                  ? 'New vs Old Tax Regime'
                  : 'Liquid Fund Yields'}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runMarketSearch();
            }}
            className="flex gap-2"
          >
            <label htmlFor="benchmark-search" className="sr-only">
              Search Indian financial benchmarks
            </label>
            <input
              id="benchmark-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={searchLoading}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
            >
              {searchLoading ? 'Searching...' : 'Search'}
            </button>
          </form>
        </div>

        {searchError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-900/80 bg-red-950/40 px-4 py-3 text-xs text-red-300"
          >
            {searchError}
          </div>
        )}

        <div className="mt-4 flex-1 rounded-lg border border-slate-800 bg-[#0B1120] p-4 min-h-[260px] space-y-4">
          {searchLoading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-4 w-2/5 rounded bg-slate-800" />
              <div className="h-3 w-full rounded bg-slate-800/80" />
              <div className="h-3 w-5/6 rounded bg-slate-800/80" />
            </div>
          ) : searchAnswer ? (
            <>
              {searchModel && (
                <div className="text-xs text-slate-500">
                  Model: {searchModel}
                  {groundingUnavailable
                    ? ' · Live Google Search quota reached; verify current rates directly.'
                    : ''}
                </div>
              )}
              <div className="space-y-1">{renderMarkdownLines(searchAnswer)}</div>
              {sources.length > 0 && (
                <div className="border-t border-slate-800 pt-3">
                  <div className="text-xs font-medium text-slate-400 mb-2">
                    Verified Search Sources
                  </div>
                  <ul className="space-y-1.5">
                    {sources.slice(0, 6).map((src, idx) => (
                      <li key={idx}>
                        <a
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300 underline-offset-2 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span className="truncate max-w-[340px]">{src.title}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className="flex h-full flex-col justify-center text-sm text-slate-400">
              <p className="text-slate-300 font-medium">
                Live Indian macroeconomic &amp; retail banking benchmarks
              </p>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                Pick a preset above or run a custom query to pull real-time RBI rates, inflation figures, and high-yield savings comparisons with linked web citations.
              </p>
            </div>
          )}
        </div>
      </section>
      </div>
    </div>
  );
}
