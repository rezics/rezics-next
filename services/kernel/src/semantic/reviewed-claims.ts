import { reviewedVocabularyByScheme } from '@rezics/definitions/reviewed-vocabulary';
import type { CommandTransaction } from '../command/command.ts';
import { readNativePartitionCoverage } from '../partition/partition.ts';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { importedTupleRouteOf } from './adapters/imported-route.ts';
import { jsonArrayParameter } from '../database/json.ts';
import readClaims from './reviewed-claims.sql';

/** Same reversible tuple as the reviewed catalogue producer. Labels never supply an identity. */
export async function reviewedClaims(client: CommandTransaction, routeKey: Uint8Array, schemeURI: string) {
  if (!(await readNativePartitionCoverage(client))) throw new AccessUnavailableError('contention');
  const source = 'rezics_reviewed_vocabulary';
  const members = new Map<string, string>();
  const routeOf = importedTupleRouteOf();
  const requests = reviewedVocabularyByScheme(schemeURI).map(({ literalMember }) => {
    const external_id = 'v1:' + Buffer.from(JSON.stringify([schemeURI, literalMember])).toString('base64url');
    members.set(external_id, literalMember);
    return { route: routeOf(routeKey, source, external_id), external_id };
  });
  const claims = new Map<string, string>();
  const rows = await readClaims.run(client, { source, requests: jsonArrayParameter(requests) });
  for (const { external_id, subject_id } of rows) {
    const member = members.get(external_id);
    if (subject_id && member !== undefined) claims.set(member, subject_id);
  }
  return claims;
}
