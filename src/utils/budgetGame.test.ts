import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_CASH,
  MAX_VITALITY,
  createInitialGameState,
  resolveCardDecision,
  startNewGame,
} from './budgetGame.ts';

test('Budget Blitz initializes in title state and starts cleanly into playing state', () => {
  const initial = createInitialGameState(0, () => 0.2);
  assert.equal(initial.phase, 'title');
  assert.equal(initial.cashVault, INITIAL_CASH);
  assert.equal(initial.vitality, MAX_VITALITY);
  assert.ok(initial.activeCard);

  const started = startNewGame(0, () => 0.2);
  assert.equal(started.phase, 'playing');
});

test('approving essentials scores points while cutting essentials costs vitality', () => {
  const state = {
    ...startNewGame(0, () => 0.2),
    activeCard: {
      id: 1,
      title: 'Monthly Flat Lease Transfer',
      merchant: 'MyGate',
      category: 'Home & Rent',
      amount: 24000,
      archetype: 'essential' as const,
      hint: 'Essential',
      timeLimitSec: 14,
    },
  };

  const approved = resolveCardDecision(state, 'approve', () => 0.5);
  assert.equal(approved.cashVault, INITIAL_CASH - 24000);
  assert.equal(approved.streak, 1);
  assert.ok(approved.score > 0);
  assert.equal(approved.vitality, MAX_VITALITY);

  const cut = resolveCardDecision(state, 'cut', () => 0.5);
  assert.equal(cut.vitality, MAX_VITALITY - 1);
  assert.equal(cut.streak, 0);
});

test('cutting impulse cards builds savings and investing wealth cards adds 15% yield bonus', () => {
  const impulseState = {
    ...startNewGame(0, () => 0.5),
    activeCard: {
      id: 2,
      title: 'Flash Sale Gadget',
      merchant: 'Tata Cliq',
      category: 'Retail & Apparel',
      amount: 10000,
      archetype: 'impulse' as const,
      hint: 'Impulse',
      timeLimitSec: 13,
    },
  };

  const blocked = resolveCardDecision(impulseState, 'cut', () => 0.8);
  assert.equal(blocked.savingsVault, 2500);
  assert.equal(blocked.streak, 1);

  const investState = {
    ...blocked,
    activeCard: {
      id: 3,
      title: 'Nifty 50 SIP',
      merchant: 'Zerodha',
      category: 'Investments',
      amount: 10000,
      archetype: 'invest' as const,
      hint: 'Invest',
      timeLimitSec: 13,
    },
  };

  const invested = resolveCardDecision(investState, 'invest', () => 0.5);
  assert.equal(invested.savingsVault, 2500 + 11500);
  assert.equal(invested.cashVault, INITIAL_CASH - 10000);
  assert.equal(invested.streak, 2);
});

test('reaching 0 vitality or 0 cash triggers gameover with defeat reason', () => {
  const lowVitality = {
    ...startNewGame(0, () => 0.2),
    vitality: 1,
    activeCard: {
      id: 4,
      title: 'Power Utility Bill',
      merchant: 'Tata Power',
      category: 'Bills & Recharge',
      amount: 3000,
      archetype: 'essential' as const,
      hint: 'Essential',
      timeLimitSec: 12,
    },
  };
  const burnout = resolveCardDecision(lowVitality, 'cut', () => 0.2);
  assert.equal(burnout.phase, 'gameover');
  assert.equal(burnout.vitality, 0);
  assert.ok(burnout.defeatReason?.includes('Burnout'));

  const lowCash = {
    ...startNewGame(0, () => 0.2),
    cashVault: 5000,
    activeCard: {
      id: 5,
      title: 'Rent',
      merchant: 'MyGate',
      category: 'Home & Rent',
      amount: 24000,
      archetype: 'essential' as const,
      hint: 'Essential',
      timeLimitSec: 12,
    },
  };
  const bankrupt = resolveCardDecision(lowCash, 'approve', () => 0.2);
  assert.equal(bankrupt.phase, 'gameover');
  assert.equal(bankrupt.cashVault, 0);
  assert.ok(bankrupt.defeatReason?.includes('Liquidity Crunch'));
});
