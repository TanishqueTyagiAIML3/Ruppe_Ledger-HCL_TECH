import React from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CategoryBreakdownItem,
  MonthlyTrendPoint,
  formatINR,
} from '../utils/analytics';

const CATEGORY_PALETTE = [
  '#06B6D4',
  '#6366F1',
  '#14B8A6',
  '#F59E0B',
  '#F43F5E',
  '#8B5CF6',
  '#38BDF8',
  '#EC4899',
  '#94A3B8',
];

interface OverviewChartsProps {
  monthlyTrend: MonthlyTrendPoint[];
  categoryBreakdown: CategoryBreakdownItem[];
  selectedMonthLabel: string;
  selectedCategory: string;
  onSelectCategory?: (category: string) => void;
}

function CustomTrendTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as MonthlyTrendPoint;
  if (!row) return null;
  return (
    <div className="rounded-lg border border-slate-700 bg-[#0F172A] px-3.5 py-2.5 text-xs shadow-xl">
      <div className="font-semibold text-slate-100 mb-1.5">{label}</div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex justify-between gap-5 text-slate-300">
          <span>Gross Spend</span>
          <span>{formatINR(row.grossSpend)}</span>
        </div>
        <div className="flex justify-between gap-5 text-emerald-400">
          <span>Refunds</span>
          <span>-{formatINR(row.refunds)}</span>
        </div>
        <div className="flex justify-between gap-5 text-sky-400 font-semibold border-t border-slate-800 pt-1">
          <span>Net Spend</span>
          <span>{formatINR(row.netSpend)}</span>
        </div>
        <div className="flex justify-between gap-5 text-slate-400">
          <span>Budget Target</span>
          <span>{formatINR(row.budgetTarget)}</span>
        </div>
        <div
          className={`pt-0.5 text-[11px] font-sans font-medium ${
            row.isBreach ? 'text-red-400' : 'text-emerald-400'
          }`}
        >
          {row.isBreach
            ? `Over budget by ${formatINR(row.netSpend - row.budgetTarget)}`
            : `Under budget by ${formatINR(row.budgetTarget - row.netSpend)}`}
        </div>
      </div>
    </div>
  );
}

function CustomBudgetTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload as CategoryBreakdownItem;
  if (!item) return null;
  const isNearLimit = !item.isBreach && item.utilizationPct >= 80;
  return (
    <div className="rounded-lg border border-slate-700 bg-[#0F172A] px-3.5 py-2.5 text-xs shadow-xl">
      <div className="font-semibold text-slate-100 mb-1.5">{item.category}</div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex justify-between gap-5 text-slate-300">
          <span>Allocated Budget</span>
          <span>{formatINR(item.budget)}</span>
        </div>
        <div className="flex justify-between gap-5 text-slate-100 font-semibold">
          <span>Actual Net Spend</span>
          <span>{formatINR(item.netSpend)}</span>
        </div>
        <div className="flex justify-between gap-5 text-emerald-400">
          <span>Refunds Applied</span>
          <span>-{formatINR(item.refunds)}</span>
        </div>
        <div
          className={`border-t border-slate-800 pt-1 font-sans font-medium ${
            item.isBreach
              ? 'text-red-400'
              : isNearLimit
              ? 'text-amber-400'
              : 'text-emerald-400'
          }`}
        >
          {item.isBreach
            ? `Over limit: +${formatINR(item.variance)} (${item.utilizationPct}%)`
            : isNearLimit
            ? `Near limit (≥80%): ${item.utilizationPct}% used`
            : `Within limit (${item.utilizationPct}%)`}
        </div>
      </div>
    </div>
  );
}

function CustomDonutTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload as CategoryBreakdownItem;
  if (!item) return null;
  const isNearLimit = !item.isBreach && item.utilizationPct >= 80;
  return (
    <div className="rounded-lg border border-slate-700 bg-[#0F172A] px-3.5 py-2.5 text-xs shadow-xl">
      <div className="font-semibold text-slate-100">{item.category}</div>
      <div className="mt-1 font-mono tabular-nums text-sky-300">
        {formatINR(item.netSpend)} · {item.sharePct}% share
      </div>
      <div
        className={`mt-1 text-[11px] font-medium ${
          item.isBreach
            ? 'text-red-400'
            : isNearLimit
            ? 'text-amber-400'
            : 'text-slate-400'
        }`}
      >
        {item.utilizationPct}% of {formatINR(item.budget)} budget
        {item.isBreach ? ' (Over limit)' : isNearLimit ? ' (≥80% warning)' : ''}
      </div>
    </div>
  );
}

export function OverviewCharts({
  monthlyTrend,
  categoryBreakdown,
  selectedMonthLabel,
  selectedCategory,
  onSelectCategory,
}: OverviewChartsProps) {
  const donutData = categoryBreakdown.filter((c) => c.netSpend > 0);
  const monthlyBudgetLine = monthlyTrend[0]?.budgetTarget ?? 0;

  return (
    <div className="space-y-6">
      {/* Row 1: Monthly Spend Trend (7 cols) + Category Breakdown Donut (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section
          aria-label="Monthly Spend Trend Chart"
          className="xl:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Monthly Spend Trend
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Gross outflow vs. net spend after refunds ·{' '}
                {selectedCategory === 'ALL' ? 'All categories' : selectedCategory}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-xs bg-sky-400" />
                Net Spend
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-3 bg-amber-400" />
                Gross
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-3 border-t border-dashed border-red-400" />
                Budget
              </span>
            </div>
          </div>

          <div className="h-[300px] w-full min-w-0" data-testid="monthly-trend-chart">
            {monthlyTrend.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                No monthly data available for the active filter.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={260}>
                <ComposedChart
                  data={monthlyTrend}
                  margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                >
                  <defs>
                    <linearGradient id="netSpendFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.26} />
                      <stop offset="95%" stopColor="#6366F1" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    axisLine={{ stroke: '#1E293B' }}
                    tickLine={false}
                    interval={0}
                  />
                  <YAxis
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                    tickFormatter={(val: number) =>
                      val >= 1000 ? `₹${Math.round(val / 1000)}k` : `₹${val}`
                    }
                  />
                  <Tooltip content={<CustomTrendTooltip />} />
                  {monthlyBudgetLine > 0 && (
                    <ReferenceLine
                      y={monthlyBudgetLine}
                      stroke="#EF4444"
                      strokeDasharray="5 5"
                      strokeWidth={1.5}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="netSpend"
                    stroke="#06B6D4"
                    strokeWidth={2.5}
                    fill="url(#netSpendFill)"
                    activeDot={{ r: 5, fill: '#22D3EE', stroke: '#090D16', strokeWidth: 2 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="grossSpend"
                    stroke="#F59E0B"
                    strokeWidth={1.75}
                    strokeDasharray="4 4"
                    dot={false}
                    activeDot={{ r: 4, fill: '#F59E0B' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section
          aria-label="Category Breakdown Donut Chart"
          className="xl:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-5"
        >
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-100">
              Category Breakdown
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Net INR share · Warning icon marks categories at ≥80% budget
            </p>
          </div>

          {donutData.length === 0 ? (
            <div className="flex h-[300px] items-center justify-center text-sm text-slate-400">
              No positive net spend in this slice.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              <div
                className="sm:col-span-4 h-[230px] w-full min-w-0"
                data-testid="category-donut-chart"
              >
                <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={200}>
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="netSpend"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={66}
                      paddingAngle={2}
                      stroke="#111827"
                      strokeWidth={2}
                    >
                      {donutData.map((entry, idx) => (
                        <Cell
                          key={entry.category}
                          fill={CATEGORY_PALETTE[idx % CATEGORY_PALETTE.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomDonutTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="sm:col-span-8 space-y-2.5">
                {donutData.map((item, idx) => {
                  const isOver80 = item.budget > 0 && item.utilizationPct >= 80;
                  const isOver100 = item.isBreach;
                  const tooltipText = isOver100
                    ? `${item.category}: ${item.utilizationPct}% of ${formatINR(item.budget)} limit (Over limit by ${formatINR(item.variance)})`
                    : `${item.category}: ${item.utilizationPct}% of ${formatINR(item.budget)} limit (≥80% threshold warning)`;

                  const isActiveCat = selectedCategory === item.category;
                  return (
                    <button
                      type="button"
                      key={item.category}
                      onClick={() =>
                        onSelectCategory?.(isActiveCat ? 'ALL' : item.category)
                      }
                      className={`w-full flex items-center justify-between gap-2 text-xs rounded-md px-1.5 py-0.5 transition-colors text-left ${
                        onSelectCategory ? 'cursor-pointer hover:bg-slate-800/70' : ''
                      } ${isActiveCat ? 'bg-cyan-950/40' : ''}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{
                            backgroundColor:
                              CATEGORY_PALETTE[idx % CATEGORY_PALETTE.length],
                          }}
                        />
                        <span className="truncate text-slate-300">
                          {item.category}
                        </span>
                        {isOver80 && (
                          <span
                            title={tooltipText}
                            aria-label={tooltipText}
                            data-testid={`category-alert-${item.category}`}
                            className={`inline-flex items-center gap-0.5 shrink-0 font-mono tabular-nums text-[11px] ${
                              isOver100 ? 'text-red-400' : 'text-amber-400'
                            }`}
                          >
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span>{Math.round(item.utilizationPct)}%</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                        <span className="text-slate-100 font-medium">
                          {formatINR(item.netSpend)}
                        </span>
                        <span className="text-slate-500 w-9 text-right">
                          {item.sharePct}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Row 2: Budget vs Actual Bar Chart */}
      <section
        aria-label="Budget vs Actual Bar Chart"
        className="rounded-xl border border-slate-800 bg-[#111827] p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Budget vs. Actual Spend by Category
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Allocated budget limit vs. actual net spend · {selectedMonthLabel}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs bg-slate-600" />
              Budget Limit
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs bg-emerald-500" />
              &lt;80% Healthy
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs bg-amber-400" />
              80–100% Warning
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs bg-red-500" />
              &gt;100% Over Limit
            </span>
          </div>
        </div>

        <div className="h-[300px] w-full min-w-0" data-testid="budget-vs-actual-chart">
          {categoryBreakdown.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              No category records match the selected filter.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={260}>
              <BarChart
                data={categoryBreakdown}
                margin={{ top: 10, right: 16, left: 6, bottom: 20 }}
                barGap={6}
              >
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="category"
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  axisLine={{ stroke: '#1E293B' }}
                  tickLine={false}
                  interval={0}
                  angle={-12}
                  textAnchor="end"
                  height={48}
                />
                <YAxis
                  stroke="#64748B"
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                  tickFormatter={(val: number) =>
                    val >= 1000 ? `₹${Math.round(val / 1000)}k` : `₹${val}`
                  }
                />
                <Tooltip content={<CustomBudgetTooltip />} cursor={{ fill: '#1E293B', opacity: 0.45 }} />
                <Bar dataKey="budget" name="Budget Limit" fill="#475569" radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="netSpend" name="Actual Net Spend" radius={[4, 4, 0, 0]} maxBarSize={36}>
                  {categoryBreakdown.map((entry) => (
                    <Cell
                      key={entry.category}
                      fill={
                        entry.isBreach
                          ? '#F43F5E'
                          : entry.utilizationPct >= 80
                          ? '#F59E0B'
                          : '#14B8A6'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>
    </div>
  );
}

