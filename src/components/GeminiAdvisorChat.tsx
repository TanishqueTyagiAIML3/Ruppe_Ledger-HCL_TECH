import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, RotateCcw, Send } from 'lucide-react';
import {
  CategoryBreakdownItem,
  DashboardKpis,
  FutureProjectionResult,
  formatINR,
} from '../utils/analytics';

type AdvisorRoleId = 'budget_coach' | 'tax_planner' | 'expense_auditor';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  isGreeting?: boolean;
}

interface GeminiAdvisorChatProps {
  kpis: DashboardKpis;
  categoryBreakdown: CategoryBreakdownItem[];
  futureProjection: FutureProjectionResult;
  selectedMonthLabel: string;
  selectedCategory: string;
}

const ADVISOR_ROLES: Array<{
  id: AdvisorRoleId;
  label: string;
  subtitle: string;
  greeting: string;
  starterPrompts: string[];
}> = [
  {
    id: 'budget_coach',
    label: 'Budget Coach',
    subtitle: 'Practical rupee discipline, category caps & 50/30/20 reallocation',
    greeting:
      'I am your Personal Budget Coach. Ask me how to bring projected spending back inside your monthly limits or where to trim recurring expenses first.',
    starterPrompts: [
      'Why is my end-of-month spend projected here, and what should I trim first?',
      'Give me a concrete ₹6,000/month savings plan without cutting essentials.',
      'Which category breach hurts my annual budget the most?',
    ],
  },
  {
    id: 'tax_planner',
    label: 'Tax & Savings Planner',
    subtitle: 'Emergency fund sizing, SIP allocation, FD/liquid yield & 80C/80D strategy',
    greeting:
      'I am your Indian Tax & Savings Strategist. Ask about emergency fund targets, monthly SIP splits, or optimizing savings under New vs. Old Tax Regimes.',
    starterPrompts: [
      'How large should my emergency fund be based on my current monthly spend?',
      'How should I split surplus cash between liquid funds, FDs, and Nifty 50 SIPs?',
      'What recurring expenses could qualify for Indian tax deductions?',
    ],
  },
  {
    id: 'expense_auditor',
    label: 'Forensic Expense Auditor',
    subtitle: 'Linear regression drift, spike diagnostics & refund recovery checks',
    greeting:
      'I am your Forensic Expense Auditor. Ask me to explain your OLS spend slope, identify category variance anomalies, or audit refund credits.',
    starterPrompts: [
      'Explain my linear regression slope and whether my spend drift is structural.',
      'Audit my top 3 overspending categories and quantify the annual impact.',
      'How healthy is my refund recovery ratio across recent months?',
    ],
  },
];

function cleanChatMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/`(.+?)`/g, '$1');
}

function formatChatLines(text: string) {
  return text.split('\n').map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-1.5" />;
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      return (
        <div key={i} className="flex gap-2 leading-relaxed pl-1">
          <span className="text-slate-500 select-none">•</span>
          <span>{cleanChatMarkdown(trimmed.slice(2))}</span>
        </div>
      );
    }
    return (
      <p key={i} className="leading-relaxed">
        {cleanChatMarkdown(trimmed)}
      </p>
    );
  });
}

export function GeminiAdvisorChat({
  kpis,
  categoryBreakdown,
  futureProjection,
  selectedMonthLabel,
  selectedCategory,
}: GeminiAdvisorChatProps) {
  const [roleId, setRoleId] = useState<AdvisorRoleId>('budget_coach');
  const activeRole =
    ADVISOR_ROLES.find((r) => r.id === roleId) ?? ADVISOR_ROLES[0];

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'greeting-budget_coach',
      role: 'model',
      text: ADVISOR_ROLES[0].greeting,
      isGreeting: true,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const handleRoleChange = (nextRoleId: AdvisorRoleId) => {
    if (nextRoleId === roleId || loading) return;
    const nextRole =
      ADVISOR_ROLES.find((r) => r.id === nextRoleId) ?? ADVISOR_ROLES[0];
    setRoleId(nextRoleId);
    setError(null);
    setMessages([
      {
        id: `greeting-${nextRoleId}-${Date.now()}`,
        role: 'model',
        text: nextRole.greeting,
        isGreeting: true,
      },
    ]);
  };

  const handleClearChat = () => {
    if (loading) return;
    setError(null);
    setMessages([
      {
        id: `greeting-${roleId}-${Date.now()}`,
        role: 'model',
        text: activeRole.greeting,
        isGreeting: true,
      },
    ]);
  };

  const sendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      // Send only real conversational turns starting at the first user message
      const apiMessages = nextMessages
        .filter((m) => !m.isGreeting)
        .map((m) => ({ role: m.role, text: m.text }));

      const financialContext = {
        scope: {
          period: selectedMonthLabel,
          category: selectedCategory,
        },
        kpis: {
          totalSpendINR: kpis.totalSpend,
          netSpendINR: kpis.netSpend,
          totalRefundsINR: kpis.totalRefunds,
          budgetAllocatedINR: kpis.totalBudgetAllocated,
          utilizationPct: kpis.budgetUtilizationPct,
          budgetBreachCount: kpis.budgetBreachCount,
        },
        futureProjection: {
          targetMonth: futureProjection.targetMonthLabel,
          projectedSpendINR: futureProjection.projectedSpend,
          monthlyBudgetTargetINR: futureProjection.monthlyBudgetTarget,
          projectedVarianceINR: futureProjection.projectedVariance,
          olsSlopePerMonthINR: futureProjection.slopePerMonth,
          rSquared: futureProjection.rSquared,
          status: futureProjection.status,
        },
        topCategories: categoryBreakdown.slice(0, 6).map((c) => ({
          category: c.category,
          netSpendINR: c.netSpend,
          budgetINR: c.budget,
          utilizationPct: c.utilizationPct,
          isBreach: c.isBreach,
        })),
      };

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roleId,
          messages: apiMessages,
          financialContext,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Advisor response failed. Please try again.');
      }

      const replyText =
        typeof data.reply === 'string' && data.reply.trim()
          ? data.reply.trim()
          : 'I could not generate a response for that question.';

      setMessages((prev) => [
        ...prev,
        {
          id: `model-${Date.now()}`,
          role: 'model',
          text: replyText,
        },
      ]);
    } catch (err: any) {
      // Roll back the unanswered user turn so conversation alternation stays valid on retry
      setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
      setInput(trimmed);
      setError(err?.message || 'Unable to reach Gemini Financial Advisor.');
    } finally {
      setLoading(false);
    }
  };

  const hasConversation = messages.some((m) => !m.isGreeting);

  return (
    <section
      aria-label="Multi-Turn Gemini Financial Advisor Chat"
      data-testid="gemini-advisor-chat"
      className="rounded-xl border border-slate-800 bg-[#111827] p-5 flex flex-col"
    >
      {/* Header + Role Selector */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-emerald-400 shrink-0" />
            <h2 className="text-base font-semibold text-slate-100">
              Financial Advisor Chat
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {activeRole.subtitle} · Context: {selectedMonthLabel} (EOM Projection:{' '}
            <span className="font-mono tabular-nums text-slate-300">
              {formatINR(futureProjection.projectedSpend)}
            </span>
            )
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Select Advisor Role"
            className="inline-flex rounded-lg border border-slate-800 bg-[#0B1120] p-0.5"
          >
            {ADVISOR_ROLES.map((role) => {
              const selected = role.id === roleId;
              return (
                <button
                  key={role.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  disabled={loading}
                  onClick={() => handleRoleChange(role.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {role.label}
                </button>
              );
            })}
          </div>

          {hasConversation && (
            <button
              type="button"
              onClick={handleClearChat}
              disabled={loading}
              title="Reset conversation history"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Multi-Turn Conversation Thread */}
      <div
        ref={threadRef}
        data-testid="chat-thread"
        className="mt-4 rounded-lg border border-slate-800 bg-[#0B1120] p-4 min-h-[260px] max-h-[380px] overflow-y-auto space-y-3"
      >
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              data-role={msg.role}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <span className="text-[11px] font-medium text-slate-500 mb-1 px-1">
                {isUser ? 'You' : activeRole.label}
              </span>
              <div
                className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs space-y-1 ${
                  isUser
                    ? 'bg-emerald-600/20 border border-emerald-500/30 text-slate-100'
                    : 'bg-slate-900 border border-slate-800 text-slate-200'
                }`}
              >
                {formatChatLines(msg.text)}
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="flex flex-col items-start">
            <span className="text-[11px] font-medium text-slate-500 mb-1 px-1">
              {activeRole.label}
            </span>
            <div className="rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2.5 text-xs text-slate-400">
              Reviewing your ledger and linear projection...
            </div>
          </div>
        )}
      </div>

      {/* Starter Prompt Buttons (shown before conversation grows) */}
      {!hasConversation && (
        <div className="mt-3 flex flex-wrap gap-2">
          {activeRole.starterPrompts.map((prompt, idx) => (
            <button
              key={idx}
              type="button"
              disabled={loading}
              onClick={() => sendMessage(prompt)}
              className="text-left rounded-lg border border-slate-800 bg-[#0B1120] px-3 py-1.5 text-xs text-slate-300 hover:border-slate-700 hover:text-slate-100 transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-red-900/80 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-300"
        >
          {error}
        </div>
      )}

      {/* Message Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="mt-3 flex gap-2"
      >
        <label htmlFor="advisor-chat-input" className="sr-only">
          Ask your {activeRole.label}
        </label>
        <input
          id="advisor-chat-input"
          data-testid="chat-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          placeholder={`Ask ${activeRole.label} about your INR budget, forecasts, or savings...`}
          className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-[#0B1120] px-3.5 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          data-testid="chat-send-btn"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          <Send className="h-3.5 w-3.5" />
          Send
        </button>
      </form>
    </section>
  );
}
