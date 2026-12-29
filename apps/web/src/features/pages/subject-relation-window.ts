import { useState, useSyncExternalStore } from 'react';
import { loadSubjectConnections } from './subject-connections-query';
import {
  createConnectionWindow,
  type ConnectionRead,
  type ConnectionVisit,
  type ConnectionWindowResume,
} from './subject-connections-window';
import type { ConnectionAddress, ConnectionSelection } from './subject-connections';

type RelationAddress = Omit<ConnectionAddress, 'graph' | 'only' | 'selection'> & {
  only: 'relations';
  graph?: never;
};
type Selection = { relations: ConnectionSelection };
export type RelationReview = (
  address: RelationAddress & { selection: Selection },
  signal: AbortSignal,
) => Promise<ConnectionVisit>;

// The shared window can also request a graph or switch groups. This reader serves one relation stream only.
const production: ConnectionRead = (data, signal) => {
  if (data.only !== 'relations' || data.graph !== undefined)
    return Promise.resolve<ConnectionVisit>({ ok: false, status: 400 });
  return loadSubjectConnections({ data, signal });
};

/** Start and retire in the owning view. Cue review selects its own holder and cursor. */
export function useSubjectRelationWindow(
  open: () => {
    address: RelationAddress & { selection?: Selection };
    read?: ConnectionRead | undefined;
    resume?: ConnectionWindowResume | undefined;
  },
) {
  const [visit] = useState(() => {
    const { address, read, resume } = open();
    return createConnectionWindow(address, read ?? production, resume);
  });
  const snapshot = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const current = snapshot.visit?.sections.relations;
  const page = snapshot.pages?.relations;
  const failure = snapshot.failure ?? (current && !current.section.ok ? current.section.status : undefined);
  const recheck: RelationReview = production;
  return { visit, snapshot, current, page, failure, recheck };
}
