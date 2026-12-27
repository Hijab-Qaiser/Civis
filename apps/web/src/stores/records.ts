/**
 * Scenario progression: the best finished result per scenario and difficulty, kept in this
 * browser only. Every number is copied from the engine's own city report when a challenge ends;
 * nothing personal is stored and nothing is sent anywhere.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { CityReport, Difficulty } from '@civis/engine';
import { safeStorage } from './settings.ts';

export interface ScenarioRecord {
  readonly scenarioId: string;
  readonly difficulty: Difficulty;
  /** Best final score (0–100) from `generateCityReport().score.total`. */
  readonly bestScore: number;
  /** True once the challenge was completed (not failed) at least once. */
  readonly completed: boolean;
  readonly plays: number;
  readonly achievements: readonly string[];
}

export const recordKey = (scenarioId: string, difficulty: Difficulty) => `${scenarioId}:${difficulty}`;

interface RecordsStore {
  records: Record<string, ScenarioRecord>;
  /** Games already counted, so revisiting a report does not count a play twice. */
  counted: readonly string[];
  recordReport(report: CityReport, gameKey: string): void;
  clear(): void;
}

export const useRecords = create<RecordsStore>()(
  persist(
    (set, get) => ({
      records: {},
      counted: [],
      recordReport: (report, gameKey) => {
        if (report.mode !== 'scenario' || !report.scenario || report.status === 'active') return;
        const { records, counted } = get();
        const key = recordKey(report.scenario.id, report.difficulty);
        const prev = records[key];
        const first = !counted.includes(gameKey);
        const next: ScenarioRecord = {
          scenarioId: report.scenario.id,
          difficulty: report.difficulty,
          bestScore: Math.max(prev?.bestScore ?? 0, report.score.total),
          completed: (prev?.completed ?? false) || report.status === 'completed',
          plays: (prev?.plays ?? 0) + (first ? 1 : 0),
          achievements: [...new Set([...(prev?.achievements ?? []), ...report.achievements.map((a) => a.name)])],
        };
        set({ records: { ...records, [key]: next }, counted: first ? [...counted.slice(-49), gameKey] : counted });
      },
      clear: () => set({ records: {}, counted: [] }),
    }),
    { name: 'civis.records', version: 1, storage: createJSONStorage(() => safeStorage), partialize: ({ records, counted }) => ({ records, counted }) },
  ),
);

/** A stable identity for one playthrough (seed + scenario + difficulty). */
export const gameKey = (s: { seed: number; scenarioId: string | null; difficulty: Difficulty; regionId: string }) => `${s.scenarioId ?? s.regionId}:${s.difficulty}:${s.seed}`;
