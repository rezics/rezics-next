import { SharedArray } from 'k6/data';
import { handleSummary } from './mixed-api.js';
export { options, setup, mixed, indexVisibility, handleSummary } from './mixed-api.js';

// Read the frozen issuer's own representation once, before the arrival schedule starts.
new SharedArray('published actor and catalogue inputs', () => {
  const report = JSON.parse(handleSummary({ metrics: {} }).stdout);
  const pins = JSON.parse(open(__ENV.MIXED_PUBLISHED_INPUT_PINS));
  if (
    !/^[0-9a-f]{64}$/.test(pins.cutSha256) ||
    report.actorAndSubjectSha256 !== pins.actorAndSubjectSha256 ||
    report.publicCorpusSha256 !== pins.publicCorpusSha256
  ) {
    throw new Error('Published actor or catalogue input mismatch');
  }
  if (
    !report.detailBodyChecked || !report.searchOrderChecked || !report.publicTypeLabelCheck ||
    !report.runIncarnation || !report.createAckCapture || report.accounts !== 220 || report.fixtureSubjects !== 72
  ) {
    throw new Error('Missing mixed release inputs');
  }
  return [pins.cutSha256];
});
