export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type CardArchetype = 'essential' | 'impulse' | 'invest' | 'shock';

export type TriageAction = 'approve' | 'cut' | 'invest';

export interface BudgetCard {
  id: number;
  title: string;
  merchant: string;
  category: string;
  amount: number; // INR
  archetype: CardArchetype;
  hint: string;
  timeLimitSec: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  month: number; // 1..12
  cardsLeftInMonth: number;
  cashVault: number; // INR
  savingsVault: number; // INR (goal: 250000)
  savingsGoal: number;
  vitality: number; // 0..5 pips
  maxVitality: number;
  score: number;
  bestScore: number;
  streak: number;
  bestStreak: number;
  cardsResolved: number;
  correctDecisions: number;
  activeCard: BudgetCard | null;
  lastOutcome: {
    kind: 'good' | 'bad' | 'neutral';
    headline: string;
    detail: string;
    deltaCash: number;
    deltaSavings: number;
    deltaScore: number;
  } | null;
  defeatReason: string | null;
}

export const INITIAL_CASH = 65000;
export const MONTHLY_SALARY = 78000;
export const SAVINGS_GOAL = 220000;
export const MAX_VITALITY = 5;
export const CARDS_PER_MONTH = 4;
export const TOTAL_MONTHS = 12;

const CARD_TEMPLATES: Array<Omit<BudgetCard, 'id' | 'timeLimitSec'>> = [
  // Essentials — MUST Approve
  {
    title: 'Monthly Flat Lease Transfer',
    merchant: 'MyGate NACH-AutoPay',
    category: 'Home & Rent',
    amount: 27500,
    archetype: 'essential',
    hint: 'Fixed housing obligation — skipping triggers lease default penalty.',
  },
  {
    title: 'Power & Fiber Utility Bill',
    merchant: 'Tata Power + JioFiber',
    category: 'Bills & Recharge',
    amount: 4600,
    archetype: 'essential',
    hint: 'Core household utilities needed for work.',
  },
  {
    title: 'Weekly Pantry & Staples',
    merchant: 'Reliance Fresh Signature',
    category: 'Supermarket & Staples',
    amount: 5100,
    archetype: 'essential',
    hint: 'Baseline household nutrition & staples restock.',
  },
  {
    title: 'Prescription & Lab Panel',
    merchant: 'PharmEasy + Tata 1mg',
    category: 'Medical & Wellness',
    amount: 2800,
    archetype: 'essential',
    hint: 'Required healthcare refill — never defer medical essentials.',
  },
  // Lifestyle Impulses — BEST to Cut / Defer
  {
    title: 'Midnight Gadget Flash Sale',
    merchant: 'Tata Cliq Electronics',
    category: 'Retail & Apparel',
    amount: 12490,
    archetype: 'impulse',
    hint: 'Unplanned gadget upgrade — cutting preserves cash & builds streak.',
  },
  {
    title: 'Late-Night Artisan Delivery',
    merchant: 'EatClub + Barista Surge',
    category: 'Food & Cafes',
    amount: 2350,
    archetype: 'impulse',
    hint: 'High delivery surge fee — home meals protect your Food & Cafes cap.',
  },
  {
    title: 'Festive Wardrobe Drop',
    merchant: 'Nykaa Fashion Exclusive',
    category: 'Retail & Apparel',
    amount: 13800,
    archetype: 'impulse',
    hint: 'Discretionary luxury splurge above monthly ceiling.',
  },
  {
    title: 'Luxury Lounge Upgrade',
    merchant: 'PVR Inox Luxe VIP',
    category: 'Travel & Leisure',
    amount: 8200,
    archetype: 'impulse',
    hint: 'Non-essential entertainment upgrade.',
  },
  // Wealth / Invest Opportunities — BEST to Invest / Save
  {
    title: 'Nifty 50 Index SIP Dip',
    merchant: 'Kuvera Direct SIP',
    category: 'Investments',
    amount: 12000,
    archetype: 'invest',
    hint: 'Allocating cash here compounds directly into your Savings Vault (+15% bonus).',
  },
  {
    title: 'RBI Floating Rate Bond',
    merchant: 'HDFC Treasury Direct',
    category: 'Savings',
    amount: 15000,
    archetype: 'invest',
    hint: 'Locks guaranteed sovereign yield toward your ₹2.2L savings goal.',
  },
  {
    title: 'Tax-Saver ELSS Top-Up',
    merchant: 'Section 80C Index Fund',
    category: 'Investments',
    amount: 10000,
    archetype: 'invest',
    hint: 'Saves tax and accelerates wealth accumulation.',
  },
  {
    title: 'Liquid Reserve Sweep',
    merchant: 'ICICI Liquid Growth',
    category: 'Savings',
    amount: 9000,
    archetype: 'invest',
    hint: 'Converts idle cash into liquid high-yield reserves.',
  },
  // Surprise Shocks — MUST Approve (heavy penalty if ignored/cut)
  {
    title: 'Urgent OPD Consultation',
    merchant: 'Max Healthcare Clinic',
    category: 'Medical & Wellness',
    amount: 7600,
    archetype: 'shock',
    hint: 'Urgent medical shock — approving stabilizes vitality.',
  },
  {
    title: 'EV Commute & Tyre Replacement',
    merchant: 'Authorized Auto Service',
    category: 'Commute & Fuel',
    amount: 6800,
    archetype: 'shock',
    hint: 'Unexpected safety repair — deferring causes heavy burnout.',
  },
];

export function getCardTimeLimit(month: number): number {
  // Smooth difficulty ramp: 14s in Month 1 down to 8.5s in Month 12
  return Math.max(8.5, Number((14.5 - month * 0.5).toFixed(1)));
}

export function drawNextCard(
  month: number,
  cardSequenceId: number,
  rng: () => number = Math.random
): BudgetCard {
  // Quarter-aware archetype weighting so opening months feel approachable and Q3/Q4 include shocks
  const roll = rng();
  let archetype: CardArchetype;
  const shockChance = month >= 3 ? Math.min(0.24, 0.08 + month * 0.015) : 0.05;
  if (roll < shockChance) {
    archetype = 'shock';
  } else if (roll < shockChance + 0.32) {
    archetype = 'essential';
  } else if (roll < shockChance + 0.68) {
    archetype = 'impulse';
  } else {
    archetype = 'invest';
  }

  const pool = CARD_TEMPLATES.filter((c) => c.archetype === archetype);
  const chosen = pool[Math.floor(rng() * pool.length)] ?? CARD_TEMPLATES[0];

  // Subtle inflation / scale ramp across the year
  const scale = 1 + (month - 1) * 0.025;
  const scaledAmount = Math.round((chosen.amount * scale) / 100) * 100;

  return {
    ...chosen,
    id: cardSequenceId,
    amount: scaledAmount,
    timeLimitSec: getCardTimeLimit(month),
  };
}

export function createInitialGameState(bestScore = 0, rng: () => number = Math.random): GameSnapshot {
  return {
    phase: 'title',
    month: 1,
    cardsLeftInMonth: CARDS_PER_MONTH,
    cashVault: INITIAL_CASH,
    savingsVault: 0,
    savingsGoal: SAVINGS_GOAL,
    vitality: MAX_VITALITY,
    maxVitality: MAX_VITALITY,
    score: 0,
    bestScore,
    streak: 0,
    bestStreak: 0,
    cardsResolved: 0,
    correctDecisions: 0,
    activeCard: drawNextCard(1, 1, rng),
    lastOutcome: null,
    defeatReason: null,
  };
}

export function startNewGame(bestScore = 0, rng: () => number = Math.random): GameSnapshot {
  const base = createInitialGameState(bestScore, rng);
  return {
    ...base,
    phase: 'playing',
  };
}

export function resolveCardDecision(
  state: GameSnapshot,
  action: TriageAction | 'timeout',
  rng: () => number = Math.random
): GameSnapshot {
  if (state.phase !== 'playing' || !state.activeCard) {
    return state;
  }

  const card = state.activeCard;
  let cashVault = state.cashVault;
  let savingsVault = state.savingsVault;
  let vitality = state.vitality;
  let score = state.score;
  let streak = state.streak;
  let correctDecisions = state.correctDecisions;
  let outcomeKind: 'good' | 'bad' | 'neutral' = 'neutral';
  let headline = '';
  let detail = '';
  let deltaCash = 0;
  let deltaSavings = 0;
  let deltaScore = 0;

  if (action === 'timeout') {
    vitality -= 1;
    streak = 0;
    deltaCash = -Math.round(card.amount * 0.5);
    cashVault += deltaCash;
    outcomeKind = 'bad';
    headline = 'Late Fee Incurred';
    detail = `Missed deadline on ${card.title} (-1 Vitality, late penalty).`;
  } else if (card.archetype === 'essential' || card.archetype === 'shock') {
    if (action === 'approve') {
      deltaCash = -card.amount;
      cashVault += deltaCash;
      streak += 1;
      correctDecisions += 1;
      deltaScore = 120 + streak * 25;
      score += deltaScore;
      outcomeKind = 'good';
      headline = card.archetype === 'shock' ? 'Emergency Handled' : 'Essential Paid On Time';
      detail = `${card.title} cleared cleanly (+${deltaScore} pts, ${streak}x streak).`;
    } else {
      vitality -= card.archetype === 'shock' ? 2 : 1;
      streak = 0;
      outcomeKind = 'bad';
      headline = card.archetype === 'shock' ? 'Critical Emergency Ignored' : 'Essential Deferred';
      detail = `Skipping ${card.title} cost ${card.archetype === 'shock' ? 2 : 1} Vitality.`;
    }
  } else if (card.archetype === 'impulse') {
    if (action === 'cut') {
      streak += 1;
      correctDecisions += 1;
      deltaSavings = Math.round(card.amount * 0.25);
      savingsVault += deltaSavings;
      deltaScore = 150 + streak * 30;
      score += deltaScore;
      outcomeKind = 'good';
      headline = 'Impulse Blocked';
      detail = `Avoided ${card.title}; swept 25% into Savings (+${deltaScore} pts).`;
    } else if (action === 'approve') {
      deltaCash = -card.amount;
      cashVault += deltaCash;
      streak = 0;
      outcomeKind = 'bad';
      headline = 'Budget Leakage';
      detail = `Approved impulse splurge on ${card.title}. Streak reset.`;
    } else {
      // Trying to invest an impulse bill
      deltaCash = -Math.round(card.amount * 0.5);
      cashVault += deltaCash;
      streak = 0;
      outcomeKind = 'bad';
      headline = 'Misclassified Expense';
      detail = `${card.title} is an impulse spend, not an investment.`;
    }
  } else if (card.archetype === 'invest') {
    if (action === 'invest') {
      if (cashVault >= card.amount) {
        deltaCash = -card.amount;
        cashVault += deltaCash;
        // 15% compounding yield bonus
        deltaSavings = Math.round(card.amount * 1.15);
        savingsVault += deltaSavings;
        streak += 1;
        correctDecisions += 1;
        deltaScore = 200 + streak * 35;
        score += deltaScore;
        outcomeKind = 'good';
        headline = 'Wealth Compounded (+15%)';
        detail = `Invested in ${card.title} (+${deltaScore} pts).`;
      } else {
        streak = 0;
        outcomeKind = 'neutral';
        headline = 'Insufficient Cash Vault';
        detail = `Not enough liquid cash to fund ${card.title}.`;
      }
    } else if (action === 'cut') {
      streak = 0;
      outcomeKind = 'neutral';
      headline = 'Opportunity Passed';
      detail = `Held cash instead of investing in ${card.title}.`;
    } else {
      deltaCash = -card.amount;
      cashVault += deltaCash;
      deltaSavings = card.amount;
      savingsVault += deltaSavings;
      deltaScore = 80;
      score += deltaScore;
      outcomeKind = 'neutral';
      headline = 'Funded Without SIP Bonus';
      detail = `Use Invest [3/D] on wealth cards for the +15% yield multiplier.`;
    }
  }

  const bestStreak = Math.max(state.bestStreak, streak);
  const cardsResolved = state.cardsResolved + 1;

  // Check defeat conditions (reachable, no hidden HP floors!)
  if (vitality <= 0) {
    const finalBest = Math.max(state.bestScore, score);
    return {
      ...state,
      phase: 'gameover',
      cashVault,
      savingsVault,
      vitality: 0,
      score,
      bestScore: finalBest,
      streak,
      bestStreak,
      cardsResolved,
      correctDecisions,
      activeCard: null,
      lastOutcome: { kind: outcomeKind, headline, detail, deltaCash, deltaSavings, deltaScore },
      defeatReason: 'Burnout — Vitality reached 0 after skipping critical obligations.',
    };
  }

  if (cashVault <= 0) {
    const finalBest = Math.max(state.bestScore, score);
    return {
      ...state,
      phase: 'gameover',
      cashVault: 0,
      savingsVault,
      vitality,
      score,
      bestScore: finalBest,
      streak,
      bestStreak,
      cardsResolved,
      correctDecisions,
      activeCard: null,
      lastOutcome: { kind: outcomeKind, headline, detail, deltaCash, deltaSavings, deltaScore },
      defeatReason: 'Liquidity Crunch — Cash Vault hit ₹0 before payday.',
    };
  }

  // Advance month cycle & salary injection
  let nextMonth = state.month;
  let cardsLeftInMonth = state.cardsLeftInMonth - 1;
  if (cardsLeftInMonth <= 0) {
    if (nextMonth >= TOTAL_MONTHS) {
      // Completed Fiscal Year!
      const finalScore = score + Math.round(savingsVault / 100);
      const finalBest = Math.max(state.bestScore, finalScore);
      return {
        ...state,
        phase: 'victory',
        month: TOTAL_MONTHS,
        cardsLeftInMonth: 0,
        cashVault,
        savingsVault,
        vitality,
        score: finalScore,
        bestScore: finalBest,
        streak,
        bestStreak,
        cardsResolved,
        correctDecisions,
        activeCard: null,
        lastOutcome: {
          kind: 'good',
          headline: 'Fiscal Year Cleared!',
          detail: `Completed all 12 months with ₹${savingsVault.toLocaleString('en-IN')} saved.`,
          deltaCash,
          deltaSavings,
          deltaScore,
        },
        defeatReason: null,
      };
    }
    nextMonth += 1;
    cardsLeftInMonth = CARDS_PER_MONTH;
    cashVault += MONTHLY_SALARY;
  }

  // Also grant early victory if savings goal reached AND at least Month 8 cleared
  if (savingsVault >= state.savingsGoal && nextMonth >= 8) {
    const finalScore = score + 1000;
    const finalBest = Math.max(state.bestScore, finalScore);
    return {
      ...state,
      phase: 'victory',
      month: nextMonth,
      cardsLeftInMonth,
      cashVault,
      savingsVault,
      vitality,
      score: finalScore,
      bestScore: finalBest,
      streak,
      bestStreak,
      cardsResolved,
      correctDecisions,
      activeCard: null,
      lastOutcome: {
        kind: 'good',
        headline: 'Savings Goal Crushed!',
        detail: `Reached ₹${savingsVault.toLocaleString('en-IN')} ahead of year-end.`,
        deltaCash,
        deltaSavings,
        deltaScore,
      },
      defeatReason: null,
    };
  }

  const nextCard = drawNextCard(nextMonth, cardsResolved + 1, rng);
  return {
    ...state,
    month: nextMonth,
    cardsLeftInMonth,
    cashVault,
    savingsVault,
    vitality,
    score,
    bestScore: Math.max(state.bestScore, score),
    streak,
    bestStreak,
    cardsResolved,
    correctDecisions,
    activeCard: nextCard,
    lastOutcome: { kind: outcomeKind, headline, detail, deltaCash, deltaSavings, deltaScore },
    defeatReason: null,
  };
}
