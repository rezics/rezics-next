import { sha256 } from 'k6/crypto';
import { SharedArray } from 'k6/data';
import { handleSummary } from './checked-mixed.js';

export { options, setup, mixed, indexVisibility, handleSummary } from './checked-mixed.js';

// Validate the values already decoded by the issuing process, before its first setup Create.
new SharedArray('reviewed mixed workload', () => {
  const manifestText = open(__ENV.MIXED_REVIEWED_MANIFEST);
  if (sha256(manifestText, 'hex') !== __ENV.MIXED_REVIEWED_MANIFEST_SHA256)
    throw new Error('Reviewed mixed manifest digest differs');
  const workload = JSON.parse(manifestText).workload;
  const published = JSON.parse(open(__ENV.MIXED_PUBLISHED_INPUT_PINS));
  if (sha256(open(__ENV.MIXED_REVIEWED_CUT, 'b'), 'hex') !== published.cutSha256 ||
      workload.publishedCutSha256 !== published.cutSha256)
    throw new Error('Reviewed mixed publication cut differs');

  for (const key of ['arm', 'commit', 'tree', 'archiveManifestSha256']) {
    if (!published.armSource?.[key] || workload.armSource?.[key] !== published.armSource[key])
      throw new Error('Reviewed mixed serving source differs at ' + key);
  }
  const report = JSON.parse(handleSummary({ metrics: {} }).stdout);
  for (const key of [
    'actorAndSubjectSha256', 'publicCorpusSha256', 'detailReferenceSha256', 'searchOrderSha256',
    'offeredRps', 'targetRps', 'durationSeconds', 'planned', 'preAllocatedVUs',
    'accounts', 'fixtureSubjects', 'successfulP95BudgetMs', 'runIncarnation',
  ]) {
    if (workload[key] !== report[key]) throw new Error('Reviewed mixed workload differs at ' + key);
  }
  for (const key of ['release', 'fixtureSha256']) {
    if (workload.publicTypeLabelCheck?.[key] !== report.publicTypeLabelCheck[key])
      throw new Error('Reviewed mixed type label reference differs');
  }
  if (workload.probeLimitMs !== report.indexVisibility.maxObservationMs)
    throw new Error('Reviewed mixed visibility deadline differs');
  return [published.cutSha256];
});
