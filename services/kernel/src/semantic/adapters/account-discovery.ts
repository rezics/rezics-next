import type { AccountDiscoverySemanticPort } from '../../access/adapters/index.ts';
import { readIdentityMappings } from '../identity-adapters/read.ts';
import {
  maintainPublicFilterCoverageHome,
  nextPublicFilterCoverageHome,
} from '../public-filter-coverage-maintenance.ts';
import { publicFilterCreationConsumer } from '../public-filter-creation-consumer.ts';
import { readSubjectSummaries } from '../summaries.ts';

/** The same Source owns enrollment pins, pending interval seeks and receipt adoption. */
export function createAccountDiscoverySemantic(): AccountDiscoverySemanticPort {
  return Object.freeze({
    readIdentityMappings,
    readSubjectSummaries,
    publicFilterCreationConsumer,
    nextPublicFilterCoverageHome,
    maintainPublicFilterCoverageHome,
  });
}
