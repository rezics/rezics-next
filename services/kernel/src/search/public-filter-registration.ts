import { createHash } from 'node:crypto';
import type { PublicFilterConsumer } from '../semantic/index.ts';
import { canonicalDiscoveryCatalogue } from './discovery-catalogue.ts';
import { encode } from './public-filter-codec.ts';
import type { CustodyDefinition, PublicFilterCustody } from './public-filter-custody-contract.ts';

export const digest = (value: unknown) => createHash('sha256').update(encode(value)).digest('hex');
export function publicFilterRegistrationIdentity(
  input: Omit<Parameters<PublicFilterCustody['register']>[0], 'definition'> & {
    definition: Pick<CustodyDefinition, 'source' | 'meaning' | 'readDefinition'>;
  },
  incarnation: string,
) {
  const definition = input.definition;
  const consumer: PublicFilterConsumer = {
    physicalTarget: input.physicalTarget,
    incarnation,
    consumerGeneration: input.consumerGeneration,
    projectionGeneration: input.projectionGeneration,
    meaningDigest: definition.meaning.digest,
    readDefinition: definition.readDefinition,
    catalogue: canonicalDiscoveryCatalogue(input.catalogue ?? null),
  };
  const identity = {
    partition: definition.source.partition,
    id: digest({ consumer, source: definition.source.id }),
  };
  return { consumer, identity };
}
