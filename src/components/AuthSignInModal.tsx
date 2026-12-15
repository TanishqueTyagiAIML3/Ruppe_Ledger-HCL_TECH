import React, { useEffect } from 'react';
import {
  AlertCircle,
  Database,
  Loader2,
  Lock,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';

interface AuthSignInModalProps {
  isOpen: boolean;
  signingIn: boolean;
  authError: string | null;
  onClose: () => void;
  onContinueWithGoogle: () => Promise<void>;
}

export function GoogleMark({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.21 7.21 0 0 1-10.72-3.79H1.34v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.34 14.3a7.2 7.2 0 0 1 0-4.6V6.61H1.34a12 12 0 0 0 0 10.78l4-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.34 6.61l4 3.09A7.18 7.18 0 0 1 12 4.75Z"
      />
    </svg>
  );
}

export function AuthSignInModal({
  isOpen,
  signingIn,
  authError,
  onClose,
  onContinueWithGoogle,
}: AuthSignInModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !signingIn) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, signingIn, onClose]);

  if (!isOpen) return null;

  return (
    <div
      data-testid="auth-signin-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040914]/85 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !signingIn) {
          onClose();
        }
      }}
    >
      <div className="relative w-full max-w-md rounded-2xl border border-slate-800 bg-[#0F172A] shadow-2xl overflow-hidden">
        {/* Subtle top emerald accent hairline */}
        <div
          className="h-1 w-full bg-gradient-to-r from-cyan-500 via-indigo-400 to-teal-400"
          aria-hidden="true"
        />

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          disabled={signingIn}
          aria-label="Close sign-in dialog"
          className="absolute right-4 top-4 rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-40 transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="p-6 sm:p-7">
          {/* Brand Lockup */}
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-500/35 bg-cyan-500/10 text-cyan-300 font-bold text-xl font-sans shrink-0">
              ₹
            </div>
            <div>
              <h2
                id="auth-modal-title"
                className="text-lg font-bold tracking-tight text-slate-100"
              >
                Sign in to Ruppes_Budget_Tracker
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Sync your personal INR expense ledger with Google
              </p>
            </div>
          </div>

          {/* What syncs with your account */}
          <div className="mt-6 space-y-3 border-y border-slate-800 py-4 text-xs">
            <div className="flex items-start gap-3">
              <Database className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-slate-200">
                  Private Cloud Ledger Persistence
                </div>
                <p className="text-slate-400 mt-0.5 leading-relaxed">
                  Every expense, refund credit, and monthly reconciliation saves directly to your isolated PostgreSQL ledger.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <SlidersHorizontal className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-slate-200">
                  Custom Monthly Category Ceilings
                </div>
                <p className="text-slate-400 mt-0.5 leading-relaxed">
                  Your ₹ budget thresholds, ≥80% alerts, and OLS end-of-month projections stay synced across devices.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Sparkles className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-slate-200">
                  Account Switch Ready
                </div>
                <p className="text-slate-400 mt-0.5 leading-relaxed">
                  Choose any Google account cleanly in the verified Google sign-in window.
                </p>
              </div>
            </div>
          </div>

          {/* Auth Error Recovery Banner */}
          {authError && (
            <div
              role="alert"
              data-testid="auth-modal-error"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-900/80 bg-red-950/40 px-3.5 py-3 text-xs text-red-200 leading-relaxed"
            >
              <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {/* Primary Google Sign-In CTA */}
          <div className="mt-5 space-y-3">
            <button
              type="button"
              data-testid="modal-google-continue-btn"
              onClick={onContinueWithGoogle}
              disabled={signingIn}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-3 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-sm hover:bg-slate-100 active:scale-[0.99] disabled:opacity-75 transition-all cursor-pointer"
            >
              {signingIn ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
                  <span>Waiting for Google Sign-In window...</span>
                </>
              ) : (
                <>
                  <GoogleMark className="h-4 w-4" />
                  <span>Continue with Google</span>
                </>
              )}
            </button>

            {signingIn && (
              <p className="text-center text-[11px] text-slate-400 leading-relaxed">
                A verified Google popup opened to choose your account. If you don’t see it, check behind this browser window or allow popups.
              </p>
            )}

            <button
              type="button"
              onClick={onClose}
              disabled={signingIn}
              className="w-full rounded-xl border border-slate-800 bg-[#0B1120] px-4 py-2.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
            >
              Continue in Local Preview
            </button>
          </div>

          {/* Security Footer */}
          <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <Lock className="h-3 w-3 shrink-0" />
            <span>Secured by Firebase Authentication · Read/write access scoped to your account</span>
          </div>
        </div>
      </div>
    </div>
  );
}
