/**
 * The queue ledger (<state>/queue.json): task id → { status, attempts, … }. A hand-edited or half-written file can
 * hold entries that are not objects; they mean "no entry" and are dropped, so every reader can rely on `e.status`.
 */
import { join } from 'node:path';
import { readJson } from './fsx.ts';

export type LedgerEntry = { status: 'landed' | 'failed' | 'running'; attempts: number; reason?: string; landed?: string; minutes?: number; run?: string };

export function readLedger(state: string): Record<string, LedgerEntry> {
  const raw = readJson(join(state, 'queue.json'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([, e]) => e && typeof e === 'object' && typeof (e as LedgerEntry).status === 'string')) as Record<string, LedgerEntry>;
}
