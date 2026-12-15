import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  TrendingUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CardArchetype,
  GameSnapshot,
  TOTAL_MONTHS,
  TriageAction,
  createInitialGameState,
  resolveCardDecision,
  startNewGame,
} from '../utils/budgetGame';
import { formatINR } from '../utils/analytics';

interface BudgetBlitzGameProps {
  onExit: () => void;
}

const BEST_SCORE_STORAGE_KEY = 'rupee_vault_blitz_best_score_v1';

function readStoredBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

function writeStoredBestScore(score: number): void {
  try {
    window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(Math.floor(score)));
  } catch {
    // Ignore storage errors in restricted iframes
  }
}

type SfxKind = 'start' | 'good' | 'invest' | 'bad' | 'victory' | 'gameover';

function useGameAudio(muted: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);

  const playSfx = useCallback(
    (kind: SfxKind) => {
      if (muted) return;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        if (!ctxRef.current) {
          ctxRef.current = new AudioCtx();
        }
        const ctx = ctxRef.current;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }

        const now = ctx.currentTime;
        const playTone = (
          freq: number,
          endFreq: number,
          duration: number,
          type: OscillatorType,
          gainPeak: number,
          delay = 0
        ) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, now + delay);
          if (endFreq !== freq) {
            osc.frequency.exponentialRampToValueAtTime(
              Math.max(40, endFreq),
              now + delay + duration
            );
          }
          gain.gain.setValueAtTime(0.0001, now + delay);
          gain.gain.exponentialRampToValueAtTime(gainPeak, now + delay + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + delay);
          osc.stop(now + delay + duration + 0.02);
        };

        if (kind === 'start') {
          playTone(392, 523.25, 0.14, 'triangle', 0.12, 0);
          playTone(523.25, 659.25, 0.18, 'triangle', 0.12, 0.09);
        } else if (kind === 'good') {
          playTone(523.25, 659.25, 0.11, 'sine', 0.11, 0);
          playTone(659.25, 783.99, 0.13, 'sine', 0.09, 0.06);
        } else if (kind === 'invest') {
          playTone(440, 554.37, 0.11, 'triangle', 0.11, 0);
          playTone(554.37, 659.25, 0.12, 'triangle', 0.11, 0.07);
          playTone(659.25, 880, 0.18, 'sine', 0.12, 0.14);
        } else if (kind === 'bad') {
          playTone(190, 115, 0.22, 'sawtooth', 0.1, 0);
        } else if (kind === 'victory') {
          playTone(523.25, 523.25, 0.14, 'triangle', 0.12, 0);
          playTone(659.25, 659.25, 0.14, 'triangle', 0.12, 0.12);
          playTone(783.99, 1046.5, 0.28, 'triangle', 0.14, 0.24);
        } else if (kind === 'gameover') {
          playTone(293.66, 220, 0.22, 'sawtooth', 0.09, 0);
          playTone(220, 146.83, 0.34, 'sawtooth', 0.09, 0.18);
        }
      } catch {
        // Silently ignore audio failures
      }
    },
    [muted]
  );

  useEffect(() => {
    return () => {
      if (ctxRef.current) {
        ctxRef.current.close().catch(() => {});
        ctxRef.current = null;
      }
    };
  }, []);

  return playSfx;
}

function ArchetypeEmblem({ archetype }: { archetype: CardArchetype }) {
  if (archetype === 'essential') {
    return (
      <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0" aria-hidden="true">
        <rect
          x="3"
          y="3"
          width="34"
          height="34"
          rx="10"
          fill="#0F2942"
          stroke="#38BDF8"
          strokeWidth="2"
        />
        <path
          d="M20 10L29 14.5V21C29 26.2 25.1 29.8 20 31.5C14.9 29.8 11 26.2 11 21V14.5L20 10Z"
          fill="#38BDF8"
          fillOpacity="0.22"
          stroke="#38BDF8"
          strokeWidth="1.8"
        />
        <path
          d="M16.5 20.5L19 23L24 17.5"
          fill="none"
          stroke="#E0F2FE"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (archetype === 'shock') {
    return (
      <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0" aria-hidden="true">
        <rect
          x="3"
          y="3"
          width="34"
          height="34"
          rx="10"
          fill="#3B1117"
          stroke="#F87171"
          strokeWidth="2"
        />
        <path
          d="M22 9L13 22H20L18 31L27 18H20L22 9Z"
          fill="#F87171"
          stroke="#FEE2E2"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (archetype === 'impulse') {
    return (
      <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0" aria-hidden="true">
        <rect
          x="3"
          y="3"
          width="34"
          height="34"
          rx="10"
          fill="#3B270B"
          stroke="#FBBF24"
          strokeWidth="2"
        />
        <path
          d="M13 15H27L25.5 28H14.5L13 15Z"
          fill="#FBBF24"
          fillOpacity="0.22"
          stroke="#FBBF24"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M16.5 15V13C16.5 11.1 18.1 9.5 20 9.5C21.9 9.5 23.5 11.1 23.5 13V15"
          fill="none"
          stroke="#FEF3C7"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0" aria-hidden="true">
      <rect
        x="3"
        y="3"
        width="34"
        height="34"
        rx="10"
        fill="#0B3328"
        stroke="#34D399"
        strokeWidth="2"
      />
      <path
        d="M11 26L17.5 19.5L21.5 23.5L29 14"
        fill="none"
        stroke="#34D399"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M23.5 14H29V19.5"
        fill="none"
        stroke="#A7F3D0"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RupeeVaultLogo() {
  return (
    <svg
      viewBox="0 0 380 112"
      className="w-full max-w-[360px] h-auto mx-auto select-none"
      role="img"
      aria-label="Ruppes_Budget_Tracker Budget Sprint"
    >
      <defs>
        <linearGradient id="rvGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="50%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="rvEmerald" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="100%" stopColor="#06B6D4" />
        </linearGradient>
      </defs>
      {/* Vault Crest Emblem */}
      <g transform="translate(14, 16)">
        <polygon
          points="38,2 72,21 72,59 38,78 4,59 4,21"
          fill="#0B2230"
          stroke="url(#rvEmerald)"
          strokeWidth="2.5"
        />
        <circle
          cx="38"
          cy="40"
          r="22"
          fill="#071722"
          stroke="url(#rvGold)"
          strokeWidth="2.2"
          strokeDasharray="6 3"
        />
        <text
          x="38"
          y="49"
          textAnchor="middle"
          fill="url(#rvGold)"
          fontSize="28"
          fontWeight="800"
          fontFamily="Plus Jakarta Sans, sans-serif"
        >
          ₹
        </text>
      </g>
      {/* Display Lockup */}
      <text
        x="104"
        y="54"
        fill="#F8FAFC"
        fontSize="32"
        fontWeight="800"
        letterSpacing="1.5"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        RUPEE VAULT
      </text>
      <line
        x1="104"
        y1="66"
        x2="358"
        y2="66"
        stroke="#1E3A4C"
        strokeWidth="1.5"
      />
      <text
        x="104"
        y="88"
        fill="#34D399"
        fontSize="14"
        fontWeight="700"
        letterSpacing="5.5"
        fontFamily="JetBrains Mono, monospace"
      >
        BUDGET BLITZ
      </text>
    </svg>
  );
}

function VitalityPips({ current, max }: { current: number; max: number }) {
  return (
    <div
      className="flex items-center gap-1"
      aria-label={`Vitality ${current} of ${max}`}
    >
      {Array.from({ length: max }).map((_, idx) => {
        const filled = idx < current;
        return (
          <svg
            key={idx}
            viewBox="0 0 20 20"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <path
              d="M10 2L17 5.2V10.4C17 14.4 14 17.3 10 18.5C6 17.3 3 14.4 3 10.4V5.2L10 2Z"
              fill={filled ? '#10B981' : '#0F1F2E'}
              stroke={filled ? '#6EE7B7' : '#334155'}
              strokeWidth="1.6"
            />
          </svg>
        );
      })}
    </div>
  );
}

const ARCHETYPE_STYLES: Record<
  CardArchetype,
  { label: string; border: string; accentText: string; surface: string }
> = {
  essential: {
    label: 'Essential Bill',
    border: 'border-sky-500/50',
    accentText: 'text-sky-300',
    surface: 'bg-[#0C1D2E]',
  },
  shock: {
    label: 'Urgent Shock',
    border: 'border-red-500/60',
    accentText: 'text-red-300',
    surface: 'bg-[#211017]',
  },
  impulse: {
    label: 'Lifestyle Impulse',
    border: 'border-amber-500/50',
    accentText: 'text-amber-300',
    surface: 'bg-[#1F190D]',
  },
  invest: {
    label: 'Wealth Opportunity (+15%)',
    border: 'border-emerald-500/55',
    accentText: 'text-emerald-300',
    surface: 'bg-[#0A221C]',
  },
};

export function BudgetBlitzGame({ onExit }: BudgetBlitzGameProps) {
  const [muted, setMuted] = useState(false);
  const [snapshot, setSnapshot] = useState<GameSnapshot>(() => {
    const best = readStoredBestScore();
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1'
      ? startNewGame(best)
      : createInitialGameState(best);
  });

  const [feedbackPulse, setFeedbackPulse] = useState<'none' | 'good' | 'bad'>('none');
  const timerBarRef = useRef<HTMLDivElement | null>(null);
  const remainingRef = useRef<number>(14);
  const activeCardIdRef = useRef<number | null>(null);
  const heldKeysRef = useRef<Set<string>>(new Set());
  const snapshotRef = useRef<GameSnapshot>(snapshot);
  const feedbackTimerRef = useRef<number | null>(null);
  const playSfx = useGameAudio(muted);

  snapshotRef.current = snapshot;

  // Persist high score
  useEffect(() => {
    if (snapshot.bestScore > 0) {
      writeStoredBestScore(snapshot.bestScore);
    }
  }, [snapshot.bestScore]);

  // Clean up feedback pulse timeout on unmount
  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  // Mirror phase on document.body.dataset.state ('title' | 'playing' | 'paused' | 'gameover')
  useEffect(() => {
    const mappedState =
      snapshot.phase === 'victory' ? 'gameover' : snapshot.phase;
    document.body.dataset.state = mappedState;
    return () => {
      delete document.body.dataset.state;
    };
  }, [snapshot.phase]);

  // Reset card timer whenever activeCard changes
  useEffect(() => {
    if (snapshot.activeCard && snapshot.activeCard.id !== activeCardIdRef.current) {
      activeCardIdRef.current = snapshot.activeCard.id;
      remainingRef.current = snapshot.activeCard.timeLimitSec;
      if (timerBarRef.current) {
        timerBarRef.current.style.transform = 'scaleX(1)';
      }
    }
  }, [snapshot.activeCard]);

  const triggerFeedback = useCallback((kind: 'good' | 'bad' | 'neutral') => {
    if (kind === 'neutral') return;
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setFeedbackPulse(kind);
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedbackPulse('none');
      feedbackTimerRef.current = null;
    }, 240);
  }, []);

  const handleStart = useCallback(() => {
    playSfx('start');
    const next = startNewGame(snapshotRef.current.bestScore);
    snapshotRef.current = next;
    setSnapshot(next);
  }, [playSfx]);

  const handleAction = useCallback(
    (action: TriageAction | 'timeout') => {
      const prev = snapshotRef.current;
      if (prev.phase !== 'playing') return;
      const next = resolveCardDecision(prev, action);
      snapshotRef.current = next;
      setSnapshot(next);

      if (next.phase === 'victory') {
        playSfx('victory');
      } else if (next.phase === 'gameover') {
        playSfx('gameover');
      } else if (next.lastOutcome?.kind === 'good') {
        playSfx(action === 'invest' ? 'invest' : 'good');
      } else if (next.lastOutcome?.kind === 'bad') {
        playSfx('bad');
      }
      if (next.lastOutcome) {
        triggerFeedback(next.lastOutcome.kind);
      }
    },
    [playSfx, triggerFeedback]
  );

  const togglePause = useCallback(() => {
    setSnapshot((prev) => {
      if (prev.phase === 'playing') return { ...prev, phase: 'paused' };
      if (prev.phase === 'paused') return { ...prev, phase: 'playing' };
      return prev;
    });
  }, []);

  // Clamped requestAnimationFrame countdown loop (updates DOM scaleX directly, zero 60Hz React state spam)
  useEffect(() => {
    if (snapshot.phase !== 'playing' || !snapshot.activeCard) return;
    const limit = snapshot.activeCard.timeLimitSec;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      remainingRef.current = Math.max(0, remainingRef.current - dt);
      const ratio = limit > 0 ? remainingRef.current / limit : 0;

      if (timerBarRef.current) {
        timerBarRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
        timerBarRef.current.style.backgroundColor =
          ratio < 0.28 ? '#EF4444' : ratio < 0.55 ? '#F59E0B' : '#10B981';
      }

      if (remainingRef.current <= 0) {
        handleAction('timeout');
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [snapshot.phase, snapshot.activeCard, handleAction]);

  // Global keyboard controls + window blur cleanup
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (heldKeysRef.current.has(key)) return;
      heldKeysRef.current.add(key);

      if (snapshot.phase === 'title') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleStart();
        }
        return;
      }

      if (key === 'm') {
        e.preventDefault();
        setMuted((m) => !m);
        return;
      }

      if (key === 'p' || e.key === 'Escape') {
        if (snapshot.phase === 'playing' || snapshot.phase === 'paused') {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (key === 'r') {
        if (
          snapshot.phase === 'playing' ||
          snapshot.phase === 'paused' ||
          snapshot.phase === 'victory' ||
          snapshot.phase === 'gameover'
        ) {
          e.preventDefault();
          handleStart();
        }
        return;
      }

      if (snapshot.phase === 'playing') {
        if (key === '1' || key === 'a') {
          e.preventDefault();
          handleAction('approve');
        } else if (key === '2' || key === 's') {
          e.preventDefault();
          handleAction('cut');
        } else if (key === '3' || key === 'd') {
          e.preventDefault();
          handleAction('invest');
        }
      } else if (
        (snapshot.phase === 'victory' || snapshot.phase === 'gameover') &&
        (e.key === 'Enter' || e.key === ' ')
      ) {
        e.preventDefault();
        handleStart();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      heldKeysRef.current.delete(e.key.toLowerCase());
    };

    const onBlur = () => {
      heldKeysRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [snapshot.phase, handleStart, handleAction, togglePause]);

  const savingsPct = Math.min(
    100,
    Math.round((snapshot.savingsVault / snapshot.savingsGoal) * 100)
  );
  const accuracyPct =
    snapshot.cardsResolved > 0
      ? Math.round((snapshot.correctDecisions / snapshot.cardsResolved) * 100)
      : 100;

  return (
    <div
      data-testid="budget-blitz-game"
      data-phase={snapshot.phase}
      className="fixed inset-0 z-50 bg-[#07111A] text-slate-100 flex flex-col overflow-hidden select-none"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 18%, rgba(16, 185, 129, 0.14) 0%, rgba(7, 17, 26, 0) 56%), linear-gradient(180deg, #091724 0%, #050D15 100%)',
      }}
    >
      {/* Subtle geometric vault grid background */}
      <svg
        className="pointer-events-none fixed inset-0 h-full w-full opacity-[0.07]"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id="vaultGrid"
            width="48"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 48 0 L 0 0 0 48"
              fill="none"
              stroke="#38BDF8"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#vaultGrid)" />
      </svg>

      {/* TITLE SCREEN */}
      {snapshot.phase === 'title' && (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-between px-6 py-8">
          {/* Top minimal back link */}
          <div className="w-full max-w-4xl flex items-center justify-between">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0B1926] px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Dashboard
            </button>

            {snapshot.bestScore > 0 && (
              <div className="text-xs font-mono tabular-nums text-amber-300">
                BEST {snapshot.bestScore.toLocaleString('en-IN')}
              </div>
            )}
          </div>

          {/* Center Title Lockup over calm negative space */}
          <div className="w-full max-w-xl text-center space-y-8 my-auto">
            <div className="space-y-4">
              <RupeeVaultLogo />
              <p className="text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                Triage 12 months of live INR bills, impulse traps, and wealth SIP dips before the timer runs out. Keep cash positive, protect vitality, and build a ₹2.2L vault.
              </p>
            </div>

            {/* Compact 3-rule key */}
            <div className="grid grid-cols-3 gap-3 text-left text-xs">
              <div className="rounded-lg border border-sky-900/70 bg-[#0B1B2A] px-3.5 py-3">
                <div className="font-semibold text-sky-300">1 · Approve</div>
                <div className="text-slate-400 mt-1">
                  Pay essentials &amp; urgent shocks on time.
                </div>
              </div>
              <div className="rounded-lg border border-amber-900/70 bg-[#1B170C] px-3.5 py-3">
                <div className="font-semibold text-amber-300">2 · Cut</div>
                <div className="text-slate-400 mt-1">
                  Block impulse buys &amp; sweep 25% into savings.
                </div>
              </div>
              <div className="rounded-lg border border-emerald-900/70 bg-[#0A201A] px-3.5 py-3">
                <div className="font-semibold text-emerald-300">3 · Invest</div>
                <div className="text-slate-400 mt-1">
                  Fund SIP &amp; bond cards for +15% yield bonus.
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center">
              <button
                type="button"
                data-start="true"
                data-testid="game-start-btn"
                onClick={handleStart}
                className="inline-flex items-center justify-center gap-2.5 min-h-[52px] min-w-[220px] rounded-xl bg-emerald-500 px-8 py-3.5 text-sm font-bold tracking-wide text-slate-950 hover:bg-emerald-400 active:scale-[0.99] transition-transform cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                Start Game
              </button>
            </div>
          </div>

          {/* Single flat control hint line */}
          <div className="text-xs font-mono text-slate-400 tracking-wide text-center">
            1/A Approve · 2/S Cut · 3/D Invest · P/Esc Pause · M Mute
          </div>
        </div>
      )}

      {/* PLAYING / PAUSED / VICTORY / GAMEOVER ARENA */}
      {snapshot.phase !== 'title' && (
        <div className="relative z-10 flex-1 flex flex-col max-w-5xl w-full mx-auto px-4 sm:px-6 py-4">
          {/* Perimeter World-Matched HUD Bar */}
          <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0A1724] px-4 py-3">
            <div className="flex items-center gap-5 flex-wrap">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Month
                </div>
                <div
                  data-testid="hud-month"
                  className="text-sm font-bold font-mono tabular-nums text-slate-100"
                >
                  {snapshot.month}/{TOTAL_MONTHS}
                </div>
              </div>

              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Cash Vault
                </div>
                <div
                  data-testid="hud-cash"
                  className={`text-sm font-bold font-mono tabular-nums ${
                    snapshot.cashVault < 15000 ? 'text-red-400' : 'text-sky-300'
                  }`}
                >
                  {formatINR(snapshot.cashVault)}
                </div>
              </div>

              <div className="min-w-[140px]">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
                  <span>Savings</span>
                  <span className="font-mono tabular-nums text-emerald-300">
                    {formatINR(snapshot.savingsVault)}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-transform duration-200 origin-left"
                    style={{ transform: `scaleX(${savingsPct / 100})` }}
                  />
                </div>
              </div>

              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">
                  Vitality
                </div>
                <VitalityPips
                  current={snapshot.vitality}
                  max={snapshot.maxVitality}
                />
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Score {snapshot.streak > 1 ? `· ${snapshot.streak}x` : ''}
                </div>
                <div
                  data-testid="hud-score"
                  className="text-sm font-bold font-mono tabular-nums text-amber-300"
                >
                  {snapshot.score.toLocaleString('en-IN')}
                </div>
              </div>

              <div className="flex items-center gap-1.5 border-l border-slate-800 pl-3">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setMuted((m) => !m);
                  }}
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-800 bg-[#0F2030] text-slate-300 hover:border-slate-700 hover:text-slate-100"
                >
                  {muted ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={
                    snapshot.phase === 'paused' ? 'Resume game' : 'Pause game'
                  }
                  onClick={(e) => {
                    e.currentTarget.blur();
                    togglePause();
                  }}
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-800 bg-[#0F2030] text-slate-300 hover:border-slate-700 hover:text-slate-100"
                >
                  {snapshot.phase === 'paused' ? (
                    <Play className="h-4 w-4" />
                  ) : (
                    <Pause className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Restart run"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleStart();
                  }}
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-800 bg-[#0F2030] text-slate-300 hover:border-slate-700 hover:text-slate-100"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>
            </div>
          </header>

          {/* Center Tactical Playfield */}
          <main className="flex-1 flex flex-col items-center justify-center py-6 gap-5">
            {/* Live Outcome Strip */}
            <div className="h-8 flex items-center justify-center">
              {snapshot.lastOutcome && (
                <div
                  data-testid="game-outcome-banner"
                  className={`text-xs font-medium px-3 py-1 rounded-md border ${
                    snapshot.lastOutcome.kind === 'good'
                      ? 'border-emerald-700/70 bg-emerald-950/60 text-emerald-300'
                      : snapshot.lastOutcome.kind === 'bad'
                      ? 'border-red-700/70 bg-red-950/60 text-red-300'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  <span className="font-semibold">
                    {snapshot.lastOutcome.headline}:
                  </span>{' '}
                  {snapshot.lastOutcome.detail}
                </div>
              )}
            </div>

            {/* Active Decision Card */}
            {snapshot.activeCard && (
              <div
                data-testid="active-game-card"
                className={`w-full max-w-lg rounded-2xl border-2 p-6 transition-transform duration-150 ${
                  ARCHETYPE_STYLES[snapshot.activeCard.archetype].border
                } ${ARCHETYPE_STYLES[snapshot.activeCard.archetype].surface}`}
                style={{
                  transform:
                    feedbackPulse === 'bad'
                      ? 'translateX(6px)'
                      : feedbackPulse === 'good'
                      ? 'scale(1.015)'
                      : 'scale(1)',
                }}
              >
                {/* Countdown Bar */}
                <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden mb-5">
                  <div
                    ref={timerBarRef}
                    className="h-full w-full origin-left bg-emerald-500"
                    style={{ transform: 'scaleX(1)' }}
                  />
                </div>

                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <ArchetypeEmblem archetype={snapshot.activeCard.archetype} />
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-semibold uppercase tracking-wider ${
                          ARCHETYPE_STYLES[snapshot.activeCard.archetype]
                            .accentText
                        }`}
                      >
                        {ARCHETYPE_STYLES[snapshot.activeCard.archetype].label}
                      </div>
                      <div className="text-xs text-slate-400 truncate mt-0.5">
                        {snapshot.activeCard.merchant} ·{' '}
                        {snapshot.activeCard.category}
                      </div>
                    </div>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    {snapshot.cardsLeftInMonth} left in M{snapshot.month}
                  </div>
                </div>

                <h2 className="mt-5 text-xl font-bold text-slate-100">
                  {snapshot.activeCard.title}
                </h2>

                <div className="mt-3 text-4xl font-extrabold font-mono tabular-nums text-white">
                  {formatINR(snapshot.activeCard.amount)}
                </div>

                <p className="mt-3 text-xs text-slate-300 leading-relaxed border-t border-slate-800/80 pt-3">
                  {snapshot.activeCard.hint}
                </p>
              </div>
            )}

            {/* 3 Tactile Action Buttons (>= 48px height) */}
            <div className="w-full max-w-lg grid grid-cols-3 gap-3">
              <button
                type="button"
                data-testid="action-approve"
                disabled={snapshot.phase !== 'playing'}
                onClick={() => handleAction('approve')}
                className="min-h-[54px] flex flex-col items-center justify-center gap-1 rounded-xl border border-sky-500/50 bg-sky-950/60 px-3 py-2.5 text-sky-200 hover:bg-sky-900/70 active:scale-[0.98] disabled:opacity-40 transition-transform cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                  <Check className="h-4 w-4" />
                  Approve
                </span>
                <span className="text-[10px] font-mono text-sky-300/80">
                  [1 / A]
                </span>
              </button>

              <button
                type="button"
                data-testid="action-cut"
                disabled={snapshot.phase !== 'playing'}
                onClick={() => handleAction('cut')}
                className="min-h-[54px] flex flex-col items-center justify-center gap-1 rounded-xl border border-amber-500/50 bg-amber-950/60 px-3 py-2.5 text-amber-200 hover:bg-amber-900/70 active:scale-[0.98] disabled:opacity-40 transition-transform cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                  <Scissors className="h-4 w-4" />
                  Cut
                </span>
                <span className="text-[10px] font-mono text-amber-300/80">
                  [2 / S]
                </span>
              </button>

              <button
                type="button"
                data-testid="action-invest"
                disabled={snapshot.phase !== 'playing'}
                onClick={() => handleAction('invest')}
                className="min-h-[54px] flex flex-col items-center justify-center gap-1 rounded-xl border border-emerald-500/50 bg-emerald-950/60 px-3 py-2.5 text-emerald-200 hover:bg-emerald-900/70 active:scale-[0.98] disabled:opacity-40 transition-transform cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                  <TrendingUp className="h-4 w-4" />
                  Invest
                </span>
                <span className="text-[10px] font-mono text-emerald-300/80">
                  [3 / D]
                </span>
              </button>
            </div>
          </main>

          {/* Compact Footer Key Hint */}
          <footer className="flex items-center justify-between text-[11px] font-mono text-slate-400 border-t border-slate-800/70 pt-3">
            <span>Goal: {formatINR(snapshot.savingsGoal)} Savings or 12 Months</span>
            <span>P/Esc Pause · R Restart · M Mute</span>
          </footer>
        </div>
      )}

      {/* PAUSED / VICTORY / GAMEOVER OVERLAY (Solid Vault Modal — Zero backdrop-filter) */}
      {(snapshot.phase === 'paused' ||
        snapshot.phase === 'victory' ||
        snapshot.phase === 'gameover') && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="game-overlay-modal"
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#040A10]/90 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0B1724] p-6 text-center space-y-5 shadow-2xl">
            <div>
              <div
                className={`text-xs font-mono uppercase tracking-widest ${
                  snapshot.phase === 'victory'
                    ? 'text-emerald-400'
                    : snapshot.phase === 'gameover'
                    ? 'text-red-400'
                    : 'text-sky-400'
                }`}
              >
                {snapshot.phase === 'paused'
                  ? 'Run Paused'
                  : snapshot.phase === 'victory'
                  ? 'Vault Secured'
                  : 'Run Terminated'}
              </div>
              <h2 className="mt-1.5 text-2xl font-bold text-slate-100">
                {snapshot.phase === 'paused'
                  ? 'Budget Blitz Paused'
                  : snapshot.phase === 'victory'
                  ? 'Financial Discipline Mastered'
                  : 'Budget Blitz Over'}
              </h2>
              {snapshot.defeatReason && (
                <p className="mt-2 text-xs text-red-300">
                  {snapshot.defeatReason}
                </p>
              )}
              {snapshot.phase === 'victory' && snapshot.lastOutcome && (
                <p className="mt-2 text-xs text-emerald-300">
                  {snapshot.lastOutcome.detail}
                </p>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-[#07111A] p-4 text-left text-xs">
              <div>
                <dt className="text-slate-400">Final Score</dt>
                <dd className="mt-1 text-base font-bold font-mono tabular-nums text-amber-300">
                  {snapshot.score.toLocaleString('en-IN')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Best Score</dt>
                <dd className="mt-1 text-base font-bold font-mono tabular-nums text-slate-100">
                  {snapshot.bestScore.toLocaleString('en-IN')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Savings Vault</dt>
                <dd className="mt-1 text-sm font-semibold font-mono tabular-nums text-emerald-400">
                  {formatINR(snapshot.savingsVault)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Accuracy · Month</dt>
                <dd className="mt-1 text-sm font-semibold font-mono tabular-nums text-slate-200">
                  {accuracyPct}% · M{snapshot.month}/{TOTAL_MONTHS}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col sm:flex-row gap-2.5">
              {snapshot.phase === 'paused' ? (
                <button
                  type="button"
                  onClick={togglePause}
                  className="flex-1 min-h-[48px] rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                >
                  Resume Run
                </button>
              ) : (
                <button
                  type="button"
                  data-start="true"
                  onClick={handleStart}
                  className="flex-1 min-h-[48px] rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                >
                  Play Again
                </button>
              )}

              <button
                type="button"
                onClick={onExit}
                className="flex-1 min-h-[48px] rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Back to Dashboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
