import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Brain,
  Code2,
  FileSpreadsheet,
  Gamepad2,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from './context/AuthContext';
import {
  DEFAULT_MONTHLY_BUDGETS,
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  ExpenseRecord,
  MonthlyBudgetRecord,
  generateRawExpensesDataset,
  runCleaningPipeline,
  runFilteredCleaningPipeline,
} from './utils/expensePipeline';
import {
  computeCategoryBreakdown,
  computeFutureProjection,
  computeKpis,
  computeMonthlyTrend,
  filterExpenses,
  formatINR,
  formatMonthLabel,
  getAvailableMonths,
  getHighUtilizationCategories,
} from './utils/analytics';
import { OverviewCharts } from './components/OverviewCharts';
import { CategoryBreakdownTable } from './components/CategoryBreakdownTable';
import { FutureProjectionCard } from './components/FutureProjectionCard';
import { AddExpenseModal } from './components/AddExpenseModal';
import { LedgerAuditView } from './components/LedgerAuditView';
import { AiAnalystView } from './components/AiAnalystView';
import { PythonProjectView } from './components/PythonProjectView';
import { BudgetThresholdTooltip } from './components/BudgetThresholdTooltip';
import { BudgetBlitzGame } from './components/BudgetBlitzGame';
import { AuthSignInModal, GoogleMark } from './components/AuthSignInModal';
import { TechfestEntryPortal } from './components/TechfestEntryPortal';

type ActiveView = 'overview' | 'ledger' | 'ai' | 'game' | 'python';

const NAV_ITEMS: Array<{ id: ActiveView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Budget Overview', icon: BarChart3 },
  { id: 'ledger', label: 'Ledger & ETL Audit', icon: FileSpreadsheet },
  { id: 'ai', label: 'AI Financial Analyst', icon: Brain },
  { id: 'game', label: 'Budget Blitz Game', icon: Gamepad2 },
  { id: 'python', label: 'Python Project Files', icon: Code2 },
];

export default function App() {
  const {
    user,
    signingIn,
    authError,
    signInWithGoogle,
    signOut,
    clearAuthError,
    getIdToken,
  } = useAuth();

  // Deterministic 12-month INR pipeline runs locally for instant preview & ETL audit
  const initialAudit = useMemo(
    () => runCleaningPipeline(generateRawExpensesDataset()),
    []
  );

  const [expenses, setExpenses] = useState<ExpenseRecord[]>(initialAudit.cleanedRows);
  const [budgets, setBudgets] = useState<MonthlyBudgetRecord[]>(DEFAULT_MONTHLY_BUDGETS);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' || params.get('game') === '1'
      ? 'game'
      : 'overview';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [showEntryPortal, setShowEntryPortal] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('intro') === '1';
  });

  const openSignInModal = () => {
    clearAuthError();
    setMobileMenuOpen(false);
    setAuthModalOpen(true);
  };

  const handleContinueWithGoogle = async () => {
    const ok = await signInWithGoogle();
    if (ok) {
      setAuthModalOpen(false);
    }
  };

  // Interactive Slicers
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Load authenticated user's persistent ledger from PostgreSQL when signed in
  useEffect(() => {
    let active = true;
    async function loadCloudLedger() {
      if (!user) {
        setExpenses(initialAudit.cleanedRows);
        setBudgets(DEFAULT_MONTHLY_BUDGETS);
        setSyncError(null);
        return;
      }
      setSyncLoading(true);
      setSyncError(null);
      try {
        const token = await getIdToken();
        if (!token) throw new Error('Unable to acquire authentication token.');
        const res = await fetch('/api/ledger', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || 'Unable to load saved ledger.');
        }
        if (active) {
          const loadedExpenses =
            Array.isArray(data.expenses) && data.expenses.length > 0
              ? (data.expenses as ExpenseRecord[])
              : initialAudit.cleanedRows;

          const budgetLookup = new Map<ExpenseCategory, number>(
            DEFAULT_MONTHLY_BUDGETS.map((b) => [b.category, b.monthlyLimit])
          );
          if (Array.isArray(data.budgets)) {
            for (const b of data.budgets as MonthlyBudgetRecord[]) {
              if (b?.category && Number.isFinite(Number(b.monthlyLimit))) {
                budgetLookup.set(b.category, Number(b.monthlyLimit));
              }
            }
          }

          setExpenses(loadedExpenses);
          setBudgets(
            DEFAULT_MONTHLY_BUDGETS.map((b) => ({
              category: b.category,
              monthlyLimit: budgetLookup.get(b.category) ?? b.monthlyLimit,
            }))
          );
        }
      } catch (err: any) {
        if (active) {
          // Keep full local seeded dataset active whenever backend/API is offline
          setExpenses((prev) => (prev.length > 0 ? prev : initialAudit.cleanedRows));
          setBudgets((prev) => (prev.length > 0 ? prev : DEFAULT_MONTHLY_BUDGETS));
          setSyncError(
            `${err?.message || 'Cloud ledger unavailable.'} Showing verified local INR dataset.`
          );
        }
      } finally {
        if (active) setSyncLoading(false);
      }
    }
    loadCloudLedger();
    return () => {
      active = false;
    };
  }, [user, getIdToken, initialAudit.cleanedRows]);

  const availableMonths = useMemo(() => getAvailableMonths(expenses), [expenses]);

  const filter = useMemo(
    () => ({
      month: selectedMonth,
      category: selectedCategory,
      search: searchQuery,
    }),
    [selectedMonth, selectedCategory, searchQuery]
  );

  const filteredExpenses = useMemo(
    () => filterExpenses(expenses, filter),
    [expenses, filter]
  );

  const filteredAudit = useMemo(
    () => runFilteredCleaningPipeline(initialAudit.rawRows, filter),
    [initialAudit.rawRows, filter]
  );

  const kpis = useMemo(
    () => computeKpis(expenses, budgets, filter),
    [expenses, budgets, filter]
  );

  const categoryBreakdown = useMemo(
    () => computeCategoryBreakdown(expenses, budgets, filter),
    [expenses, budgets, filter]
  );

  const highUtilizationAlerts = useMemo(
    () => getHighUtilizationCategories(categoryBreakdown, 80),
    [categoryBreakdown]
  );

  const monthlyTrend = useMemo(
    () => computeMonthlyTrend(expenses, budgets, selectedCategory),
    [expenses, budgets, selectedCategory]
  );

  const futureProjection = useMemo(
    () => computeFutureProjection(expenses, budgets, selectedCategory),
    [expenses, budgets, selectedCategory]
  );

  const selectedMonthLabel =
    selectedMonth === 'ALL'
      ? `All ${availableMonths.length || 12} Months`
      : formatMonthLabel(selectedMonth);

  const hasActiveFilter =
    selectedMonth !== 'ALL' || selectedCategory !== 'ALL' || searchQuery.trim() !== '';

  const resetFilters = () => {
    setSelectedMonth('ALL');
    setSelectedCategory('ALL');
    setSearchQuery('');
  };

  const handleSaveExpense = async (entry: {
    txDate: string;
    description: string;
    category: ExpenseCategory;
    amount: number;
    isRefund: boolean;
  }) => {
    if (user) {
      const token = await getIdToken();
      if (!token) throw new Error('Please sign in again to save.');
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(entry),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to save transaction.');
      }
      setExpenses((prev) =>
        [data.expense as ExpenseRecord, ...prev].sort((a, b) =>
          a.txDate < b.txDate ? 1 : a.txDate > b.txDate ? -1 : b.id - a.id
        )
      );
      return;
    }

    // Immediate local workspace update when exploring before sign-in
    setExpenses((prev) => {
      const nextId = prev.reduce((max, item) => Math.max(max, item.id), 0) + 1;
      const localRecord: ExpenseRecord = {
        id: nextId,
        txDate: entry.txDate,
        description: entry.description,
        category: entry.category,
        amount: entry.amount,
        isRefund: entry.isRefund,
        wasUncategorised: false,
        source: 'manual',
      };
      return [localRecord, ...prev].sort((a, b) =>
        a.txDate < b.txDate ? 1 : a.txDate > b.txDate ? -1 : b.id - a.id
      );
    });
  };

  const handleDeleteExpense = async (id: number) => {
    if (user) {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch(`/api/expenses/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setSyncError(data?.error || 'Could not delete transaction.');
        return;
      }
    }
    setExpenses((prev) => prev.filter((item) => item.id !== id));
  };

  const handleUpdateBudget = async (
    category: ExpenseCategory,
    monthlyLimit: number
  ) => {
    if (user) {
      const token = await getIdToken();
      if (!token) throw new Error('Please sign in again.');
      const res = await fetch('/api/budgets', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ category, monthlyLimit }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to update budget limit.');
      }
    }
    setBudgets((prev) =>
      prev.map((b) =>
        b.category === category ? { ...b, monthlyLimit } : b
      )
    );
  };

  const currentNavLabel =
    NAV_ITEMS.find((item) => item.id === activeView)?.label || 'Budget Overview';

  // Dedicated full-viewport Game Shell (no website navbars or chrome during play)
  if (activeView === 'game') {
    return <BudgetBlitzGame onExit={() => setActiveView('overview')} />;
  }

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[258px] lg:shrink-0 flex-col border-r border-slate-800 bg-[#0D1424]">
        <div className="flex h-16 items-center gap-2.5 px-5 border-b border-slate-800">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 font-bold text-sm shrink-0">
            ₹
          </span>
          <span className="text-base font-bold tracking-tight text-slate-100 whitespace-nowrap truncate">
            Ruppes_Budget_Tracker
          </span>
        </div>

        <nav aria-label="Primary Workspace Navigation" className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
          <div className="pt-3 mt-3 border-t border-slate-800/80">
            <button
              type="button"
              data-testid="replay-intro-btn"
              onClick={() => setShowEntryPortal(true)}
              className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-400 hover:bg-slate-800/50 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="h-4 w-4 shrink-0 text-cyan-400" />
              <span className="truncate">Replay Intro</span>
            </button>
          </div>
        </nav>

        {/* Account Section */}
        <div className="border-t border-slate-800 p-4">
          {user ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full border border-slate-700 object-cover shrink-0"
                  />
                ) : (
                  <div className="h-8 w-8 rounded-full border border-cyan-500/40 bg-cyan-500/15 text-cyan-300 flex items-center justify-center text-xs font-bold shrink-0">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200 truncate">
                    {user.displayName || 'Signed in account'}
                  </div>
                  <div className="text-xs text-slate-400 truncate">{user.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={signOut}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-slate-100 transition-colors whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-400 leading-relaxed">
                Sign in with Google to persist your personal ledger and custom budgets across sessions.
              </p>
              <button
                type="button"
                data-testid="sidebar-google-signin-btn"
                onClick={openSignInModal}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/90 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 hover:border-slate-600 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <GoogleMark className="h-3.5 w-3.5 shrink-0" />
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/75"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] bg-[#0D1424] border-r border-slate-800 flex flex-col">
            <div className="flex h-16 items-center justify-between px-5 border-b border-slate-800">
              <span className="text-sm font-bold text-slate-100 truncate">Ruppes_Budget_Tracker</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-2 text-slate-400 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav aria-label="Mobile Navigation" className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      isActive
                        ? 'bg-slate-800 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <div className="pt-3 mt-3 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowEntryPortal(true);
                  }}
                  className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-400 hover:text-cyan-300"
                >
                  <Sparkles className="h-4 w-4 shrink-0 text-cyan-400" />
                  <span>Replay Intro</span>
                </button>
              </div>
            </nav>
            <div className="border-t border-slate-800 p-4">
              {user ? (
                <button
                  type="button"
                  onClick={signOut}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out ({user.email})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openSignInModal}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100"
                >
                  <GoogleMark className="h-3.5 w-3.5 shrink-0" />
                  Sign in with Google
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, Primary CTA on right */}
        <header className="sticky top-0 z-30 h-16 border-b border-slate-800 bg-[#0B1120]/95 backdrop-blur-xs px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                Personal Finance
              </span>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-100 truncate">
                {currentNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Add Expense
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto space-y-6">
          {((!authModalOpen && authError) || syncError) && (
            <div
              role="alert"
              className="rounded-lg border border-red-900/80 bg-red-950/40 px-4 py-3 text-xs text-red-300"
            >
              {(!authModalOpen && authError) || syncError}
            </div>
          )}

          {/* Slicer Bar (Shown on Overview, Ledger, and AI Analyst views) */}
          {activeView !== 'python' && (
            <section
              aria-label="Dashboard Slicers"
              className="rounded-xl border border-slate-800 bg-[#111827] px-4 py-3.5 flex flex-wrap items-end gap-4"
            >
              <div className="w-full sm:w-44">
                <label
                  htmlFor="month-slicer"
                  className="block text-xs font-medium text-slate-400 mb-1"
                >
                  Month
                </label>
                <select
                  id="month-slicer"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-xs font-medium text-slate-100 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="ALL">All {availableMonths.length || 12} Months</option>
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)} ({m})
                    </option>
                  ))}
                </select>
              </div>

              <div className="w-full sm:w-52">
                <label
                  htmlFor="category-slicer"
                  className="block text-xs font-medium text-slate-400 mb-1"
                >
                  Category
                </label>
                <select
                  id="category-slicer"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0B1120] px-3 py-2 text-xs font-medium text-slate-100 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="ALL">All Categories</option>
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex-1 min-w-[200px]">
                <label
                  htmlFor="ledger-search"
                  className="block text-xs font-medium text-slate-400 mb-1"
                >
                  Merchant Search
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    id="ledger-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by MyGate, Reliance, Nykaa, Refund..."
                    className="w-full rounded-lg border border-slate-700 bg-[#0B1120] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-slate-100 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Filters
                </button>
              )}
            </section>
          )}

          {/* 4 KPI Summary Strip (Shown on Overview) */}
          {activeView === 'overview' && (
            <>
              <section
                aria-label="Key Performance Indicators"
                className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
              >
                <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
                  <div className="text-xs font-medium text-slate-400">
                    Total Spend
                  </div>
                  <div
                    data-testid="kpi-total-spend"
                    className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-100"
                  >
                    {syncLoading ? '—' : formatINR(kpis.totalSpend)}
                  </div>
                  <div className="mt-1.5 text-xs text-slate-400">
                    {kpis.transactionCount - kpis.refundCount} debit entries · {selectedMonthLabel}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
                  <div className="text-xs font-medium text-slate-400 whitespace-nowrap">
                    Net Spend (After Refunds)
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <div
                      data-testid="kpi-net-spend"
                      className="text-2xl font-bold font-mono tabular-nums text-sky-400"
                    >
                      {syncLoading ? '—' : formatINR(kpis.netSpend)}
                    </div>
                    {!syncLoading && kpis.budgetUtilizationPct >= 80 && (
                      <span
                        title={`Overall spend is at ${kpis.budgetUtilizationPct}% of the ${formatINR(kpis.totalBudgetAllocated)} allocated limit`}
                        className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${
                          kpis.budgetUtilizationPct > 100
                            ? 'text-red-400'
                            : 'text-amber-400'
                        }`}
                      >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        {kpis.budgetUtilizationPct > 100 ? 'Over limit' : '≥80% used'}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 text-xs text-slate-400 font-mono tabular-nums">
                    {kpis.budgetUtilizationPct}% of {formatINR(kpis.totalBudgetAllocated)} budget
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
                  <div className="text-xs font-medium text-slate-400 whitespace-nowrap">
                    Total Refunds
                  </div>
                  <div
                    data-testid="kpi-total-refunds"
                    className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-400"
                  >
                    {syncLoading ? '—' : formatINR(kpis.totalRefunds)}
                  </div>
                  <div className="mt-1.5 text-xs text-slate-400">
                    {kpis.refundCount} negative credit adjustments
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
                  <div className="text-xs font-medium text-slate-400 whitespace-nowrap">
                    Budget Breach Count
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div
                      data-testid="kpi-breach-count"
                      className={`text-2xl font-bold font-mono tabular-nums ${
                        kpis.budgetBreachCount > 0 ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {syncLoading ? '—' : kpis.budgetBreachCount}
                    </div>
                    {!syncLoading && (
                      <BudgetThresholdTooltip
                        alerts={highUtilizationAlerts}
                        periodLabel={selectedMonthLabel}
                      />
                    )}
                  </div>
                  <div className="mt-1.5 text-xs text-slate-400">
                    {kpis.budgetBreachCount > 0
                      ? 'Over budget · category-months above ceiling'
                      : 'Within limit · zero category breaches'}
                  </div>
                </div>
              </section>

              <FutureProjectionCard
                projection={futureProjection}
                selectedCategory={selectedCategory}
              />

              <OverviewCharts
                monthlyTrend={monthlyTrend}
                categoryBreakdown={categoryBreakdown}
                selectedMonthLabel={selectedMonthLabel}
                selectedCategory={selectedCategory}
                onSelectCategory={(cat) => setSelectedCategory(cat)}
              />

              <CategoryBreakdownTable
                categoryBreakdown={categoryBreakdown}
                selectedMonthLabel={selectedMonthLabel}
                selectedCategory={selectedCategory}
                onSelectCategory={(cat) => setSelectedCategory(cat)}
              />

              {/* Compact Recent Transactions Preview */}
              <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-100">
                      Recent Transactions
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Latest 8 entries in active slice ({filteredExpenses.length} total)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveView('ledger')}
                    className="text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors whitespace-nowrap"
                  >
                    View full ledger &amp; audit →
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2.5 px-5">Date</th>
                        <th className="py-2.5 px-5">Description</th>
                        <th className="py-2.5 px-5">Category</th>
                        <th className="py-2.5 px-5 text-right">Amount (INR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {filteredExpenses.slice(0, 8).map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-800/40">
                          <td className="py-2.5 px-5 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                            {tx.txDate}
                          </td>
                          <td className="py-2.5 px-5 text-slate-100 max-w-sm truncate">
                            {tx.description}
                          </td>
                          <td className="py-2.5 px-5 text-slate-400 whitespace-nowrap">
                            {tx.category}
                          </td>
                          <td
                            className={`py-2.5 px-5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              tx.isRefund ? 'text-emerald-400' : 'text-slate-100'
                            }`}
                          >
                            {formatINR(tx.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {activeView === 'ledger' && (
            <LedgerAuditView
              filteredExpenses={filteredExpenses}
              budgets={budgets}
              audit={filteredAudit}
              selectedMonthLabel={selectedMonthLabel}
              selectedCategory={selectedCategory}
              onResetCategory={() => setSelectedCategory('ALL')}
              onDeleteExpense={handleDeleteExpense}
              onUpdateBudget={handleUpdateBudget}
            />
          )}

          {activeView === 'ai' && (
            <AiAnalystView
              kpis={kpis}
              categoryBreakdown={categoryBreakdown}
              monthlyTrend={monthlyTrend}
              futureProjection={futureProjection}
              selectedMonthLabel={selectedMonthLabel}
              selectedCategory={selectedCategory}
            />
          )}

          {activeView === 'python' && <PythonProjectView />}
        </main>
      </div>

      <AddExpenseModal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onSave={handleSaveExpense}
      />

      <AuthSignInModal
        isOpen={authModalOpen}
        signingIn={signingIn}
        authError={authError}
        onClose={() => {
          clearAuthError();
          setAuthModalOpen(false);
        }}
        onContinueWithGoogle={handleContinueWithGoogle}
      />

      {showEntryPortal && (
        <TechfestEntryPortal
          netSpend={kpis.netSpend}
          transactionCount={kpis.transactionCount}
          projectedSpend={futureProjection.projectedSpend}
          monthsCount={availableMonths.length || 12}
          userDisplayName={user?.displayName || user?.email || null}
          authModalOpen={authModalOpen}
          onEnterDashboard={() => setShowEntryPortal(false)}
          onOpenGame={() => {
            setShowEntryPortal(false);
            setActiveView('game');
          }}
          onOpenSignIn={openSignInModal}
        />
      )}
    </div>
  );
}
