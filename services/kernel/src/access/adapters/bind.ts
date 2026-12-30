import type { Pool } from 'pg';
import type { AccessApplication } from '../contract/index.ts';
import type { AgentIdentityMaintenancePort } from './identity-maintenance.ts';

/** Native Account reads and delivery share Semantic's current identity and Source authorities. */
export type AccountDiscoverySemanticPort = Readonly<{
  readIdentityMappings: typeof import('../../semantic/identity-adapters/read.ts').readIdentityMappings;
  readSubjectSummaries: typeof import('../../semantic/summaries.ts').readSubjectSummaries;
  publicFilterCreationConsumer(bootstrap: string): string;
  nextPublicFilterCoverageHome(pool: Pool, from: number, deadline: number): Promise<number | null>;
  maintainPublicFilterCoverageHome(
    pool: Pool,
    partition: number,
    context: Readonly<{ deadline: number; subjectWithdrawal?: boolean }>,
  ): Promise<Readonly<{ applied: number; more: boolean }>>;
}>;

let bound: AccessApplication | undefined;
let identityMaintenance: AgentIdentityMaintenancePort | undefined;
let discovery: AccountDiscoverySemanticPort | undefined;

export function bindAccessApplication(
  application: AccessApplication,
  native?: Readonly<{ maintenance: AgentIdentityMaintenancePort; discovery: AccountDiscoverySemanticPort }>,
): AccessApplication {
  identityMaintenance = native?.maintenance;
  discovery = native?.discovery;
  bound = application;
  return application;
}

export function accessApplication(): AccessApplication {
  if (!bound) throw new Error('Access application is not bound');
  return bound;
}

export function tryAccessApplication(): AccessApplication | undefined {
  return bound;
}

/** Tests restore the process binding; createKernel rebinds native ports. */
export function unbindAccessApplication(): void {
  bound = undefined;
  identityMaintenance = undefined;
  discovery = undefined;
}

export function accountDiscoverySemantic(): AccountDiscoverySemanticPort {
  if (!discovery) throw new Error('Access account discovery is not bound');
  return discovery;
}

/** Native identity callers share the Access composition lifetime. */
export function agentIdentityMaintenance(): AgentIdentityMaintenancePort {
  if (!identityMaintenance) throw new Error('Access agent identity maintenance is not bound');
  return identityMaintenance;
}

/** Restore the previous capability when a focused test or isolated composition ends. */
export function bindAgentIdentityMaintenance(port: AgentIdentityMaintenancePort): () => void {
  const previous = identityMaintenance;
  identityMaintenance = port;
  return () => {
    identityMaintenance = previous;
  };
}
