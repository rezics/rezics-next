import { SyncCapacityError, type SyncAdapter } from '@rezics/account-sync/core';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import {
  accountOwner,
  decode,
  pairKey,
  parseSheet,
  persist,
  sheetLimit,
  storageKey,
  type Sheet,
} from './decision-data';

function recordId(sheet: Sheet) {
  return pairKey(sheet.pair).replace('/', '_');
}

// Only saved judgments cross devices. Selection and the order of other pairs belong to the browser.
function serialize({ pair, rows, title, note }: Sheet) {
  return JSON.stringify({
    pair,
    rows: rows.map(({ id, against, stamp, target }) => ({ id, against, stamp, target })),
    title,
    note,
  });
}

function incoming(id: string, value: string) {
  const sheet = parseSheet(value);
  if (recordId(sheet) !== id || serialize(sheet) !== value) throw new Error();
  return sheet;
}

export function decisionSync(accountId: string | null): SyncAdapter<'benchmarks'> | null {
  const owner = accountOwner(accountId);
  if (!owner) return null;
  const key = storageKey(owner);
  function read() {
    const raw = localStorage.getItem(key);
    return raw === null ? [] : decode(raw);
  }
  return {
    owner,
    area: 'benchmarks',
    async read(signal) {
      signal.throwIfAborted();
      return new Map(read().map((sheet) => [recordId(sheet), serialize(sheet)]));
    },
    async apply(id, expected, next, signal) {
      signal.throwIfAborted();
      return navigator.locks.request(key, { signal }, () => {
        signal.throwIfAborted();
        let sheets: Sheet[];
        let replacement: Sheet | null;
        try {
          sheets = read();
          replacement = next === null ? null : incoming(id, next);
        } catch {
          return false;
        }
        const index = sheets.findIndex((sheet) => recordId(sheet) === id);
        const current = sheets[index];
        if ((current ? serialize(current) : null) !== expected) return false;
        if (!replacement) {
          if (!current) return expected === null;
          sheets.splice(index, 1);
        } else if (current) sheets[index] = replacement;
        else {
          if (sheets.length >= sheetLimit) throw new SyncCapacityError();
          sheets.push(replacement);
        }
        try {
          persist(key, sheets);
        } catch (error) {
          if (error instanceof DOMException && error.name === 'QuotaExceededError') throw new SyncCapacityError();
          throw error;
        }
        return true;
      });
    },
    describe(id, value) {
      try {
        const sheet = incoming(id, value);
        const references = sheet.rows.flatMap(({ id, against }) => (against ? [id, against] : [id]));
        const pair = sheet.pair.map((release) => shortenIdentifier(release, sheet.pair)).join(' / ');
        const rows = sheet.rows.map(({ id, against, stamp, target }) => {
          const reports = (against ? [id, against] : [id]).map((ref) => shortenIdentifier(ref, references));
          return (
            reports.join(' / ') + ' (' + stamp.slice(0, 8) + ') ' + m.benchmark_sheet_target() + ' ' + (target ?? '—')
          );
        });
        return [sheet.title, pair, ...rows, sheet.note].filter(Boolean).join(' · ');
      } catch {
        return id;
      }
    },
  };
}
