import type { Pool } from 'pg';
import type { GeoSubjectDisplay } from '@rezics/geo-contract';
import { admitGroup } from '../access/gates/admission.ts';
import { GEO_READ_GATE } from '../access/gates/catalogue.ts';
import { ProblemError } from '../http/problem-error.ts';
import { createGeoReader, type GeoProjection, type SelectedLocation } from '../geo/reader.ts';
import type { Access, Actor } from '../request/access.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import type { KeyRing } from '../tokens/seal.ts';

export type KernelGeoDependencies = {
  projection: GeoProjection;
  /** Reads the native current public selection and its source fence for the exact version. */
  readSelection(actor: Actor, locations: readonly SelectedLocation[], deadline: number): Promise<ReadonlySet<string>>;
};

type GeoAccess = {
  pool: Pool;
  access: () => Access;
  clock: () => Date;
};

export function admitGeoRead(deps: GeoAccess, actor: Actor, deadline: number): Promise<void> {
  return admitGroup({ ...deps, actor, deadline, group: GEO_READ_GATE, clientAction: 'geo:read' });
}

export function composeGeoReader(
  deps: GeoAccess & KernelGeoDependencies & { routeKey: Uint8Array; cursorKeys: KeyRing },
) {
  return createGeoReader({
    projection: deps.projection,
    cursorKeys: deps.cursorKeys,
    clock: deps.clock,
    admit: (actor, deadline) => admitGeoRead(deps, actor, deadline),
    disclose: (actor, locations, deadline) => readCurrentGeoDisclosure(deps, actor, locations, deadline),
  });
}

export async function readCurrentGeoDisclosure(
  deps: GeoAccess & Pick<KernelGeoDependencies, 'readSelection'> & { routeKey: Uint8Array },
  actor: Actor,
  locations: readonly SelectedLocation[],
  deadline: number,
) {
  if (!locations.length) return { admitted: new Map<string, GeoSubjectDisplay>(), verify: async () => {} };

  const ids = locations.map(({ subjectId }) => subjectId);
  const current = await readCurrentSubjectSummaries(
    { pool: deps.pool, access: deps.access(), routeKey: deps.routeKey, actor, deadline },
    ids,
  );
  const readable = locations.filter(({ subjectId }) => current.summaries.get(subjectId)?.id === subjectId);
  const selected = readable.length ? await deps.readSelection(actor, readable, deadline) : new Set<string>();
  const admitted = new Map<string, GeoSubjectDisplay>();
  for (const { subjectId } of readable) {
    if (!selected.has(subjectId)) continue;
    const summary = current.summaries.get(subjectId)!;
    admitted.set(subjectId, { label: summary.label?.value ?? null, type: summary.type });
  }
  return {
    admitted,
    verify: async () => {
      if (readable.length) {
        const latest = await deps.readSelection(actor, readable, deadline);
        if (readable.some(({ subjectId }) => latest.has(subjectId) !== admitted.has(subjectId)))
          throw new ProblemError('dependency_unavailable');
      }
      await current.verify();
    },
  };
}
