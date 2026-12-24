/**
 * Bounded undo/redo of whole game-state snapshots. Game states are immutable and share
 * unchanged structure, so a snapshot costs little; budget, metrics history, objectives and the
 * RNG state are all part of the snapshot, so undo restores them exactly.
 */
import type { GameState } from '../types/game.ts';

export const DEFAULT_HISTORY_LIMIT = 100;

export interface HistoryEntry {
  readonly state: GameState;
  /** Description of the action that led away from this state (for UI tooltips). */
  readonly label: string;
}

export class ActionHistory {
  private past: HistoryEntry[] = [];
  private future: HistoryEntry[] = [];

  constructor(readonly limit: number = DEFAULT_HISTORY_LIMIT) {
    if (!Number.isInteger(limit) || limit < 1) throw new RangeError('history limit must be a positive integer');
  }

  /** Records the state before a successful action. Clears the redo stack. */
  record(previous: GameState, label: string): void {
    this.past.push({ state: previous, label });
    if (this.past.length > this.limit) this.past.splice(0, this.past.length - this.limit);
    this.future = [];
  }

  /** Returns the state to restore, or null when there is nothing to undo. */
  undo(current: GameState): HistoryEntry | null {
    const entry = this.past.pop();
    if (!entry) return null;
    this.future.push({ state: current, label: entry.label });
    return entry;
  }

  redo(current: GameState): HistoryEntry | null {
    const entry = this.future.pop();
    if (!entry) return null;
    this.past.push({ state: current, label: entry.label });
    return entry;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get undoLabel(): string | null {
    return this.past.at(-1)?.label ?? null;
  }

  get redoLabel(): string | null {
    return this.future.at(-1)?.label ?? null;
  }

  get sizes(): { undo: number; redo: number } {
    return { undo: this.past.length, redo: this.future.length };
  }
}
