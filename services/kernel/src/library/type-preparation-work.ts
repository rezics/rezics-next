import { Value } from 'typebox/value';
import {
  TypePreparationBindingSchema,
  TypePreparationOriginSchema,
  TypePreparationIdentitySchema,
} from './type-preparation-schema.ts';
import { routeOf } from '../route/route.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { WorkContext } from '../work/registry.ts';
import { workStepDeadline } from './collection-command-work.ts';
import { nativeIntentPages } from './native-intent-pages.ts';
import { createShelfTypeKeys, shelfTypeDigestFromEnvironment } from './shelf-type-dictionary.ts';
import { createTypePreparationContinuation } from './shelf-type-keys.ts';
import { observePreparationIdentity } from './preparation-source.ts';
import type { TypePreparationIntent, TypePreparationPorts } from './type-preparation-contract.ts';
import recover from './type-preparation-recover.sql';

const NIL = '00000000-0000-0000-0000-000000000000';
type PendingRow = Awaited<ReturnType<typeof recover.run>>[number];

function decodeIntent(row: PendingRow): TypePreparationIntent {
  const binding = Value.Decode(TypePreparationBindingSchema, row.binding);
  if (row.accountId !== binding.accountId || routeOf(binding.accountId) !== row.route)
    throw new TypeError('Invalid preparation recovery owner');
  const chunk = Number(row.chunk);
  const offset = Number(row.offset);
  if (!Number.isSafeInteger(chunk) || !Number.isSafeInteger(offset))
    throw new Error('Invalid preparation recovery checkpoint');
  return {
    evidence: {
      preparationId: row.preparationId,
      binding,
      origin: Value.Decode(TypePreparationOriginSchema, row.origin),
      sourceIdentity: Value.Decode(TypePreparationIdentitySchema, row.sourceIdentity),
      originIdentity: Value.Decode(TypePreparationIdentitySchema, row.originIdentity),
      reservationId: row.reservationId,
    },
    chunk,
    offset,
  };
}

export function typePreparationRecovery(pool: WorkContext['pool'], ports: Pick<TypePreparationPorts, 'continue'>) {
  return nativeIntentPages<PendingRow | TypePreparationIntent>(
    async (after) => {
      const rows = await withBoundedReadConnection(pool, workStepDeadline(), (connection) =>
        recover.run(connection, {
          after_route: after?.[0] ?? -1,
          after_account: after?.[1] ?? NIL,
          after_preparation: after?.[2] ?? NIL,
        }),
      );
      const last = rows.at(-1);
      return {
        intents: [...rows],
        next: rows.length === 100 && last ? ([last.route, last.accountId, last.preparationId] as const) : null,
      };
    },
    async (row) => {
      // Decode one owner at a time so an invalid row cannot block its peers.
      const intent = 'evidence' in row ? row : decodeIntent(row);
      const result = await ports.continue(intent);
      if (result.status !== 'advanced') return null;
      if (result.next.chunk <= intent.chunk) throw new Error('Preparation checkpoint did not advance');
      return result.next;
    },
  );
}

export async function registerTypePreparationWork(context: WorkContext) {
  const { registerLibrarySweep } = await import('./native-maintenance.ts');
  const { pool, clock } = context;
  const shelfTypeDigest = shelfTypeDigestFromEnvironment(context.env);
  const ports = createTypePreparationContinuation({
    pool,
    clock,
    keys: createShelfTypeKeys(shelfTypeDigest === undefined ? undefined : { digest: shelfTypeDigest }),
    observeIdentity: (id) => observePreparationIdentity({ pool }, id),
  });
  await registerLibrarySweep(context, {
    schedule: 'library.typePreparation.every-minute',
    workflow: 'library.typePreparationRecovery',
    intervalMinutes: 1,
    ...typePreparationRecovery(pool, ports),
  });
}
