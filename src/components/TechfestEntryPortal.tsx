import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Gamepad2 } from 'lucide-react';
import { formatINR } from '../utils/analytics';
import { GoogleMark } from './AuthSignInModal';

interface TechfestEntryPortalProps {
  netSpend: number;
  transactionCount: number;
  projectedSpend: number;
  monthsCount: number;
  userDisplayName: string | null;
  authModalOpen: boolean;
  onEnterDashboard: () => void;
  onOpenGame: () => void;
  onOpenSignIn: () => void;
}

interface StarParticle {
  x: number;
  y: number;
  z: number;
  pz: number;
  size: number;
  tint: 'emerald' | 'sky' | 'amber' | 'slate';
}

const STAR_TINTS: Record<StarParticle['tint'], string> = {
  emerald: '16, 185, 129',
  sky: '56, 189, 248',
  amber: '245, 158, 11',
  slate: '226, 232, 240',
};

function createStar(spread: number, initialZ?: number): StarParticle {
  const z = initialZ ?? Math.random() * 1400 + 200;
  const roll = Math.random();
  const tint: StarParticle['tint'] =
    roll < 0.3 ? 'emerald' : roll < 0.62 ? 'sky' : roll < 0.7 ? 'amber' : 'slate';
  return {
    x: (Math.random() - 0.5) * spread,
    y: (Math.random() - 0.5) * spread,
    z,
    pz: z,
    size: Math.random() * 1.6 + 0.6,
    tint,
  };
}

function useAnimatedValue(target: number, durationMs: number, reducedMotion: boolean): number {
  const [value, setValue] = useState(reducedMotion ? target : 0);

  useEffect(() => {
    if (reducedMotion) {
      setValue(target);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(target * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs, reducedMotion]);

  return value;
}

export const TechfestEntryPortal: React.FC<TechfestEntryPortalProps> = ({
  netSpend,
  transactionCount,
  projectedSpend,
  monthsCount,
  userDisplayName,
  authModalOpen,
  onEnterDashboard,
  onOpenGame,
  onOpenSignIn,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ targetX: 0, targetY: 0, x: 0, y: 0 });
  const warpRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);

  const [entered, setEntered] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (reducedMotion) {
      setEntered(true);
      return;
    }
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, [reducedMotion]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const triggerExit = useCallback(
    (destination: 'dashboard' | 'game') => {
      if (warpRef.current) return;
      warpRef.current = true;
      setExiting(true);

      const delay = reducedMotion ? 160 : 540;
      exitTimerRef.current = window.setTimeout(() => {
        if (destination === 'game') {
          onOpenGame();
        } else {
          onEnterDashboard();
        }
      }, delay);
    },
    [onEnterDashboard, onOpenGame, reducedMotion]
  );

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  // Enter key shortcut to launch dashboard when auth modal is not open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (authModalOpen || warpRef.current) return;
      if (
        e.key === 'Enter' &&
        (e.target === document.body || (e.target as HTMLElement)?.tagName === 'DIV')
      ) {
        e.preventDefault();
        triggerExit('dashboard');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, triggerExit]);

  // 60fps Cosmic Warp Starfield & Perspective Horizon Grid Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let cachedHorizonGlow: CanvasGradient | null = null;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const hg = ctx.createLinearGradient(0, 0, width, 0);
      hg.addColorStop(0, 'rgba(16, 185, 129, 0)');
      hg.addColorStop(0.5, 'rgba(56, 189, 248, 0.38)');
      hg.addColorStop(1, 'rgba(16, 185, 129, 0)');
      cachedHorizonGlow = hg;
    };

    resize();
    window.addEventListener('resize', resize);

    const starCount = width < 768 ? 100 : 150;
    const spread = Math.max(width, height) * 1.45;
    const stars: StarParticle[] = Array.from({ length: starCount }, () =>
      createStar(spread, Math.random() * 1400 + 80)
    );

    const tintOrder: StarParticle['tint'][] = ['emerald', 'sky', 'amber', 'slate'];

    let gridOffset = 0;
    let speed = 5.5;
    let rafId = 0;
    let timerId: number | null = null;
    let lastTime = performance.now();
    let cancelled = false;

    const renderFrame = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(48, Math.max(8, now - lastTime)) / 16.6667;
      lastTime = now;

      pointerRef.current.x += (pointerRef.current.targetX - pointerRef.current.x) * 0.06 * dt;
      pointerRef.current.y += (pointerRef.current.targetY - pointerRef.current.y) * 0.06 * dt;

      const targetSpeed = warpRef.current ? 66 : reducedMotion ? 0 : 5.4;
      speed += (targetSpeed - speed) * (warpRef.current ? 0.14 : 0.08) * dt;

      ctx.fillStyle = warpRef.current ? 'rgba(4, 8, 18, 0.42)' : '#040812';
      ctx.fillRect(0, 0, width, height);

      const cx = width * 0.5 + pointerRef.current.x * 46;
      const cy = height * 0.42 + pointerRef.current.y * 28;
      const horizonY = height * 0.7 + pointerRef.current.y * 14;

      // Receding futuristic 3D perspective horizon grid (batched single paths)
      const gridAlpha = warpRef.current ? 0.34 : 0.2;
      ctx.strokeStyle = `rgba(56, 189, 248, ${gridAlpha})`;
      ctx.lineWidth = 1;

      const numSpokes = 12;
      ctx.beginPath();
      for (let i = -numSpokes; i <= numSpokes; i++) {
        const bottomX = cx + i * (width / 8.5);
        ctx.moveTo(cx, horizonY);
        ctx.lineTo(bottomX, height + 20);
      }

      if (!reducedMotion) {
        gridOffset = (gridOffset + (warpRef.current ? 0.055 : 0.0085) * dt) % 1;
      }
      const numRows = 10;
      for (let i = 0; i < numRows; i++) {
        const t = (i + gridOffset) / numRows;
        const perspectiveY = horizonY + Math.pow(t, 2.3) * (height - horizonY);
        ctx.moveTo(0, perspectiveY);
        ctx.lineTo(width, perspectiveY);
      }
      ctx.stroke();

      if (cachedHorizonGlow) {
        ctx.strokeStyle = cachedHorizonGlow;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, horizonY);
        ctx.lineTo(width, horizonY);
        ctx.stroke();
      }

      // 3D Starfield & Hyperspace Warp Streaks (batched into 4 tint passes)
      const focalLength = Math.min(width, height) * 0.72;
      const isWarp = warpRef.current || speed > 8;

      for (let i = 0; i < stars.length; i++) {
        const star = stars[i];
        star.pz = star.z;
        star.z -= speed * dt;
        if (star.z <= 12) {
          const reset = createStar(spread, 1450);
          star.x = reset.x;
          star.y = reset.y;
          star.z = reset.z;
          star.pz = reset.z;
          star.tint = reset.tint;
        }
      }

      for (let tIdx = 0; tIdx < tintOrder.length; tIdx++) {
        const tint = tintOrder[tIdx];
        const rgb = STAR_TINTS[tint];

        ctx.beginPath();
        ctx.strokeStyle = `rgba(${rgb}, ${isWarp ? 0.72 : 0.45})`;
        ctx.lineWidth = isWarp ? 1.8 : 1.1;

        for (let i = 0; i < stars.length; i++) {
          const star = stars[i];
          if (star.tint !== tint) continue;
          const sx = cx + (star.x / star.z) * focalLength;
          const sy = cy + (star.y / star.z) * focalLength;
          if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;

          const tailZ = isWarp ? star.pz + speed * 2.3 : star.z + 30;
          const px = cx + (star.x / tailZ) * focalLength;
          const py = cy + (star.y / tailZ) * focalLength;
          ctx.moveTo(px, py);
          ctx.lineTo(sx, sy);
        }
        ctx.stroke();

        if (!isWarp) {
          ctx.fillStyle = `rgba(${rgb}, 0.85)`;
          for (let i = 0; i < stars.length; i++) {
            const star = stars[i];
            if (star.tint !== tint) continue;
            const sx = cx + (star.x / star.z) * focalLength;
            const sy = cy + (star.y / star.z) * focalLength;
            if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;
            const depthFactor = Math.max(0.2, 1 - star.z / 1450);
            const r = Math.max(1, star.size * depthFactor * 1.45);
            ctx.fillRect(sx - r * 0.5, sy - r * 0.5, r, r);
          }
        }
      }

      if (!reducedMotion || warpRef.current) {
        // Yield briefly on macrotask queue so compositor captures/events never starve
        timerId = window.setTimeout(() => {
          rafId = requestAnimationFrame(renderFrame);
        }, 20);
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
      window.removeEventListener('resize', resize);
    };
  }, [reducedMotion]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || warpRef.current) return;
    const nx = (e.clientX / window.innerWidth - 0.5) * 2;
    const ny = (e.clientY / window.innerHeight - 0.5) * 2;
    pointerRef.current.targetX = nx;
    pointerRef.current.targetY = ny;
    setParallax({ x: nx * 12, y: ny * 8 });
  };

  const animatedNetSpend = useAnimatedValue(netSpend, 900, reducedMotion);
  const animatedTxCount = useAnimatedValue(transactionCount, 800, reducedMotion);
  const animatedProjected = useAnimatedValue(projectedSpend, 950, reducedMotion);
  const animatedMonths = useAnimatedValue(monthsCount, 650, reducedMotion);

  const isVisible = entered && !exiting;

  return (
    <div
      data-testid="techfest-entry-portal"
      onPointerMove={handlePointerMove}
      className={`fixed inset-0 z-40 flex flex-col justify-between overflow-y-auto bg-[#040812] text-slate-100 select-none transition-all ease-[cubic-bezier(0.16,1,0.3,1)] ${
        exiting
          ? reducedMotion
            ? 'opacity-0 duration-150'
            : 'opacity-0 scale-105 duration-500'
          : 'opacity-100 scale-100 duration-500'
      }`}
    >
      {/* Interactive 60fps Starfield & Perspective Horizon Grid */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full"
      />

      {/* Subtle Vignette Frame for Contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_center,transparent_28%,rgba(4,8,18,0.82)_100%)]"
      />

      {/* Minimal Top Bar */}
      <header className="relative z-10 flex items-center justify-between px-6 sm:px-10 py-5">
        <span className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap">
          Ruppes_Budget_Tracker
        </span>

        <div className="flex items-center gap-5">
          {userDisplayName ? (
            <span className="text-xs font-medium text-slate-300 hidden sm:inline whitespace-nowrap">
              {userDisplayName}
            </span>
          ) : (
            <button
              type="button"
              data-testid="entry-signin-btn"
              onClick={onOpenSignIn}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <GoogleMark className="h-3.5 w-3.5 shrink-0" />
              Sign in with Google
            </button>
          )}
          <button
            type="button"
            data-testid="entry-skip-btn"
            onClick={() => triggerExit('dashboard')}
            className="text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            Skip Intro
          </button>
        </div>
      </header>

      {/* Center Focal Anchor: Orbital Portal Core + Kinetic Typography + Launch Action */}
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 py-4 text-center">
        {/* Interactive Orbital Portal Emblem */}
        <div
          style={
            reducedMotion
              ? undefined
              : {
                  transform: exiting
                    ? 'scale(1.5)'
                    : entered
                      ? `translate3d(${parallax.x}px, ${parallax.y}px, 0) scale(1)`
                      : 'scale(0.8)',
                }
          }
          className={`relative mb-6 flex h-44 w-44 sm:h-52 sm:w-52 items-center justify-center transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            isVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {/* Ambient Core Halo (pure radial gradient, no heavy filter blur) */}
          <div
            aria-hidden="true"
            className="animate-portal-breathe absolute -inset-4 rounded-full bg-[radial-gradient(circle,rgba(6,182,212,0.28)_0%,rgba(99,102,241,0.14)_42%,transparent_70%)]"
          />

          {/* Precision Multi-Ring SVG Orbital Reticle */}
          <svg
            viewBox="0 0 240 240"
            className="relative h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="portal-emerald-sky" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#06B6D4" />
                <stop offset="50%" stopColor="#6366F1" />
                <stop offset="100%" stopColor="#14B8A6" stopOpacity="0.25" />
              </linearGradient>
              <linearGradient id="portal-sky-amber" x1="100%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#22D3EE" />
                <stop offset="65%" stopColor="#F59E0B" stopOpacity="0.7" />
                <stop offset="100%" stopColor="#6366F1" stopOpacity="0.12" />
              </linearGradient>
            </defs>

            {/* Outer Calibration Ring (Clockwise) */}
            <g className="animate-portal-cw">
              <circle
                cx="120"
                cy="120"
                r="108"
                fill="none"
                stroke="rgba(148, 163, 184, 0.24)"
                strokeWidth="1"
                strokeDasharray="3 9"
              />
              <path
                d="M 120 12 A 108 108 0 0 1 228 120"
                fill="none"
                stroke="url(#portal-emerald-sky)"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M 120 228 A 108 108 0 0 1 12 120"
                fill="none"
                stroke="url(#portal-emerald-sky)"
                strokeWidth="1.5"
                strokeLinecap="round"
                opacity="0.7"
              />
              <circle cx="120" cy="12" r="3" fill="#34D399" />
              <circle cx="120" cy="228" r="2.5" fill="#38BDF8" />
            </g>

            {/* Middle Segmented Arc Ring (Counter-Clockwise) */}
            <g className="animate-portal-ccw">
              <circle
                cx="120"
                cy="120"
                r="86"
                fill="none"
                stroke="rgba(56, 189, 248, 0.22)"
                strokeWidth="1"
                strokeDasharray="18 14 4 14"
              />
              <path
                d="M 59 59 A 86 86 0 0 1 181 59"
                fill="none"
                stroke="url(#portal-sky-amber)"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <path
                d="M 181 181 A 86 86 0 0 1 59 181"
                fill="none"
                stroke="url(#portal-emerald-sky)"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.8"
              />
            </g>

            {/* Inner Harmonic Core Ring */}
            <g className="animate-portal-cw-fast">
              <circle
                cx="120"
                cy="120"
                r="62"
                fill="rgba(15, 23, 42, 0.65)"
                stroke="rgba(16, 185, 129, 0.45)"
                strokeWidth="1.25"
                strokeDasharray="28 10"
              />
              <line x1="120" y1="48" x2="120" y2="56" stroke="#38BDF8" strokeWidth="1.5" />
              <line x1="120" y1="184" x2="120" y2="192" stroke="#38BDF8" strokeWidth="1.5" />
              <line x1="48" y1="120" x2="56" y2="120" stroke="#10B981" strokeWidth="1.5" />
              <line x1="184" y1="120" x2="192" y2="120" stroke="#10B981" strokeWidth="1.5" />
            </g>

            {/* Innermost Solid Core Disc */}
            <circle
              cx="120"
              cy="120"
              r="42"
              fill="#091121"
              stroke="rgba(148, 163, 184, 0.28)"
              strokeWidth="1"
            />
          </svg>

          {/* Center Rupee Glyph */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute font-display text-4xl sm:text-5xl font-bold tracking-tight bg-gradient-to-b from-white via-cyan-200 to-indigo-400 bg-clip-text text-transparent"
          >
            ₹
          </span>
        </div>

        {/* Quiet Editorial Kicker */}
        <p
          className={`text-xs font-medium tracking-[0.22em] uppercase text-cyan-400/90 transition-all duration-700 delay-100 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
          }`}
        >
          Project No. 9 · INR Personal Expense & Budget Intelligence (2025–2026)
        </p>

        {/* Hero Wordmark */}
        <h1
          className={`mt-3 font-display text-[clamp(2rem,5vw,3.9rem)] font-bold leading-[1.08] tracking-tight bg-gradient-to-b from-white via-slate-100 to-cyan-200 bg-clip-text text-transparent transition-all duration-700 delay-150 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
          }`}
        >
          Ruppes_Budget_Tracker
        </h1>

        {/* Crisp Concrete Subtitle */}
        <p
          className={`mt-4 max-w-xl text-sm sm:text-base text-slate-300/90 leading-relaxed transition-all duration-700 delay-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
          }`}
        >
          Reconcile every rupee across 12 monthly cycles (2025-07 to 2026-06), audit refunds and month-end cutoffs to ₹0.00 variance, and forecast end-of-month spend with OLS regression.
        </p>

        {/* Primary Launch Action + Secondary Navigation */}
        <div
          className={`mt-8 flex flex-wrap items-center justify-center gap-4 transition-all duration-700 delay-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
          }`}
        >
          <button
            type="button"
            data-testid="entry-enter-btn"
            onClick={() => triggerExit('dashboard')}
            className="group relative inline-flex items-center gap-2.5 rounded-xl bg-cyan-500 px-7 py-3.5 text-sm font-semibold text-slate-950 shadow-[0_0_32px_rgba(6,182,212,0.34)] hover:bg-cyan-400 hover:shadow-[0_0_44px_rgba(6,182,212,0.52)] focus:outline-none focus:ring-2 focus:ring-cyan-300 focus:ring-offset-2 focus:ring-offset-[#040812] transition-all whitespace-nowrap cursor-pointer"
          >
            <span>Enter Dashboard</span>
            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
          </button>

          <button
            type="button"
            data-testid="entry-game-btn"
            onClick={() => triggerExit('game')}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700/90 bg-slate-900/60 px-5 py-3.5 text-sm font-medium text-slate-200 hover:border-sky-400/60 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Gamepad2 className="h-4 w-4 text-sky-400" />
            Play Budget Blitz
          </button>
        </div>

        <p
          className={`mt-4 text-xs text-slate-400 transition-opacity duration-700 delay-500 ${
            isVisible ? 'opacity-80' : 'opacity-0'
          }`}
        >
          Press Enter or click Enter Dashboard to launch your live workspace
        </p>
      </main>

      {/* Bottom Hairline Live Metrics Strip (No Cards, Real Dataset Numbers) */}
      <footer
        className={`relative z-10 border-t border-slate-800/80 bg-[#040812]/88 transition-all duration-700 delay-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
        }`}
      >
        <div className="mx-auto max-w-5xl px-6 py-4 grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6">
          <div className="text-center sm:text-left">
            <div className="text-[11px] font-medium text-slate-400">Net Spend Audited</div>
            <div className="mt-0.5 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-100">
              {formatINR(Math.round(animatedNetSpend))}
            </div>
          </div>

          <div className="text-center sm:text-left">
            <div className="text-[11px] font-medium text-slate-400">EOM Linear Forecast</div>
            <div className="mt-0.5 text-base sm:text-lg font-bold font-mono tabular-nums text-sky-400">
              {formatINR(Math.round(animatedProjected))}
            </div>
          </div>

          <div className="text-center sm:text-left">
            <div className="text-[11px] font-medium text-slate-400">Cleaned Transactions</div>
            <div className="mt-0.5 text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-400">
              {Math.round(animatedTxCount)}
            </div>
          </div>

          <div className="text-center sm:text-left">
            <div className="text-[11px] font-medium text-slate-400">Monthly Cycles</div>
            <div className="mt-0.5 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-100">
              {Math.round(animatedMonths)} Months
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
