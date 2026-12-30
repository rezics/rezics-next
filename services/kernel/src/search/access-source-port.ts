/** Search-owned Access capabilities used by native publication, discovery and scope execution. */

type AccessDiscoveryApi = Pick<
  typeof import('../access/account-discovery-source.ts'),
  | 'accountDiscoverySource'
  | 'readAccountDiscoveryBindings'
  | 'readAccountDiscoveryRepairObservation'
  | 'readAccountDiscoverySummaries'
  | 'readAccountDiscoveryWitness'
>;
type AccessErasureApi = Pick<
  typeof import('../access/erasure.ts'),
  'readErasureStatus' | 'recordLateErasureItem' | 'resolveLateErasureItem'
>;
type AccessAuthenticateApi = Pick<typeof import('../access/authenticate.ts'), 'deadlineClient'>;
type AccessDiscoveryWork = Pick<typeof import('../access/adapters/index.ts'), 'redriveAccountDiscovery'>;

export type SearchAccessSourcePort = Readonly<
  AccessDiscoveryApi & AccessDiscoveryWork & AccessErasureApi & AccessAuthenticateApi
>;
