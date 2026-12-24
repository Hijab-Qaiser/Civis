/**
 * Budget and transaction ledger. All functions are pure: they return a new GameState or a
 * failure, and never mutate the input. A charge that cannot be afforded fails without changing
 * anything; the balance can never go negative (unlimited sandbox budgets are never reduced).
 */
import { engineError, fail, ok, type Result } from '../core/errors.ts';
import type { BudgetState, GameState, Transaction, TransactionKind } from '../types/game.ts';
import { DEFAULT_ECONOMY_RULES, type EconomyRules } from '../scenarios/types.ts';

const round2 = (n: number) => Math.round(n * 100) / 100;

export function canAfford(state: GameState, amount: number): boolean {
  return state.budget.unlimited || amount <= state.budget.balance + 1e-9;
}

function appendTransaction(state: GameState, kind: TransactionKind, signedAmount: number, description: string, refId: string | null, budget: BudgetState, rules: EconomyRules): GameState {
  const id = state.counters.transaction + 1;
  const tx: Transaction = { id, turn: state.turn, kind, amount: round2(signedAmount), balanceAfter: round2(budget.balance), description, refId };
  const all = [...state.transactions, tx];
  return {
    ...state,
    budget,
    transactions: all.length > rules.maxTransactions ? all.slice(all.length - rules.maxTransactions) : all,
    counters: { ...state.counters, transaction: id },
  };
}

/** Spends `amount` (≥ 0). Fails with INSUFFICIENT_FUNDS without changing state when unaffordable. */
export function charge(state: GameState, amount: number, kind: TransactionKind, description: string, refId: string | null, rules: EconomyRules = DEFAULT_ECONOMY_RULES): Result<GameState> {
  if (!Number.isFinite(amount) || amount < 0) return fail(engineError('INVALID_INPUT', 'Charge amount must be a non-negative number.'));
  if (!canAfford(state, amount)) {
    return fail(engineError('INSUFFICIENT_FUNDS', `Costs ${round2(amount)} PC but only ${round2(state.budget.balance)} PC is available.`, { details: { required: round2(amount), available: round2(state.budget.balance) } }));
  }
  const b = state.budget;
  const budget: BudgetState = {
    ...b,
    balance: b.unlimited ? b.balance : round2(b.balance - amount),
    spentConstruction: kind === 'construction' || kind === 'upgrade' || kind === 'relocation' || kind === 'demolition' ? round2(b.spentConstruction + amount) : b.spentConstruction,
    spentMaintenance: kind === 'maintenance' ? round2(b.spentMaintenance + amount) : b.spentMaintenance,
    eventCosts: kind === 'event' ? round2(b.eventCosts + amount) : b.eventCosts,
  };
  return ok(appendTransaction(state, kind, -amount, description, refId, budget, rules));
}

/** Adds income or a refund (≥ 0). Refunds reduce recorded construction spending. */
export function credit(state: GameState, amount: number, kind: 'income' | 'refund', description: string, refId: string | null, rules: EconomyRules = DEFAULT_ECONOMY_RULES): GameState {
  const a = Math.max(0, Number.isFinite(amount) ? amount : 0);
  const b = state.budget;
  const budget: BudgetState = {
    ...b,
    balance: b.unlimited ? b.balance : round2(b.balance + a),
    income: kind === 'income' ? round2(b.income + a) : b.income,
    refunds: kind === 'refund' ? round2(b.refunds + a) : b.refunds,
    spentConstruction: kind === 'refund' ? round2(Math.max(0, b.spentConstruction - a)) : b.spentConstruction,
  };
  return appendTransaction(state, kind, a, description, refId, budget, rules);
}

/**
 * Charges as much of `amount` as the balance allows (recurring costs and events). Returns the
 * new state and the unpaid remainder.
 */
export function chargeUpTo(state: GameState, amount: number, kind: 'maintenance' | 'event', description: string, refId: string | null, rules: EconomyRules = DEFAULT_ECONOMY_RULES): { state: GameState; unpaid: number } {
  const due = Math.max(0, round2(amount));
  if (due === 0) return { state, unpaid: 0 };
  const payable = state.budget.unlimited ? due : Math.min(due, state.budget.balance);
  const res = charge(state, payable, kind, payable < due ? `${description} (partly unpaid)` : description, refId, rules);
  return { state: res.ok ? res.value : state, unpaid: round2(due - payable) };
}

/** Construction + upgrade + relocation + demolition spending, net of refunds. */
export function netCapitalSpending(state: GameState): number {
  return state.budget.spentConstruction;
}
