import {
  defaultPresencePreferences,
  PresencePreferencesSchema,
  type PresencePreferences,
} from '@rezics/operations/presence';
import { Value } from 'typebox/value';
import type { Pool } from 'pg';
import { readPresenceAccounts, savePresencePreferences } from '../access/presence.ts';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import type { PreferenceState, PresenceReader } from './ports.ts';

export function requireReader({ actor, signal }: PresenceReader) {
  signal.throwIfAborted();
  if (
    actor.kind !== 'account' ||
    actor.requestedBy !== null ||
    routeOf(actor.accountId) === null ||
    !Number.isSafeInteger(actor.authnEpoch) ||
    actor.authnEpoch < 1
  )
    throw new ProblemError('forbidden');
}

function validPreferences(accountId: string, value: unknown): value is PresencePreferences {
  return (
    Value.Check(PresencePreferencesSchema, value) &&
    value.hiddenAccountIds.every((id) => id !== accountId && routeOf(id) !== null)
  );
}

export function preferenceState(row: {
  accountId: string;
  version: string | null;
  presence: unknown;
}): PreferenceState {
  const version = Number(row.version ?? NaN);
  if (version === 0 && row.presence === null) return { version, value: defaultPresencePreferences() };
  if (!Number.isSafeInteger(version) || version <= 0 || !validPreferences(row.accountId, row.presence))
    throw new ProblemError('dependency_unavailable');
  return { version, value: row.presence };
}

export function presencePreferences(pool: Pool) {
  return {
    preferences(reader: PresenceReader) {
      requireReader(reader);
      return withBoundedReadConnection(
        pool,
        reader.deadline,
        async (client) => {
          const accounts = await readPresenceAccounts(client, reader.actor, []);
          return preferenceState(accounts.get(reader.actor.accountId)!);
        },
        { signal: reader.signal },
      );
    },
    save(reader: PresenceReader, expected: number, value: PresencePreferences) {
      requireReader(reader);
      if (
        !Number.isSafeInteger(expected) ||
        expected < 0 ||
        expected >= Number.MAX_SAFE_INTEGER ||
        !validPreferences(reader.actor.accountId, value)
      )
        throw new ProblemError('invalid_request');
      return withBoundedCommandConnection(
        pool,
        reader.deadline,
        async (client) => {
          reader.signal.throwIfAborted();
          const version = await savePresencePreferences(client, reader.actor, expected, value);
          return { version, value };
        },
        { signal: reader.signal },
      );
    },
  };
}
