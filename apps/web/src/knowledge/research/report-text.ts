import { fromPlainText } from '@rezics/document';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { prepareVisitorMemoExport } from '../memo-visitor-export';
import { locator, type Citation } from './citations';
import { researchHref, sourceHref, type Source, type VersionCheck } from './evidence';

export type EvidenceSelection = {
  checkedAt: string;
  rows: (Citation & { version: VersionCheck['state']; observation: string })[];
  excluded: { number: number; failure: NonNullable<Source['failure']> }[];
  claim: string;
  conclusion: string;
};

export function versionLabel(version: VersionCheck['state']) {
  if (version === 'current') return m.knowledge_live_kind();
  return version === 'different' ? m.research_version_changed() : m.research_version_unknown();
}

export function exclusions({ excluded }: EvidenceSelection) {
  return excluded.map(
    ({ number, failure }) =>
      '[' + number + '] ' + (failure === 'missing' ? m.research_missing() : m.research_report_unchecked()),
  );
}

// Keep public labels on one line and private prose visually separate from the citation.
function label(value: string) {
  return value.replace(/[\r\n\u2028\u2029]/g, ' ');
}

// The host supplies only reviewed public projections and explicitly approved writing.
export async function prepareEvidenceReport(selection: EvidenceSelection, origin: string, signal: AbortSignal) {
  const { rows, claim, conclusion, checkedAt } = selection;
  const lines = [m.research_report_title(), m.research_report_checked({ date: checkedAt })];
  if (claim) lines.push('', m.research_claim(), claim);
  for (const row of rows) {
    lines.push(
      '',
      '[' + row.number + '] ' + label(row.title) + ' · ' + label(locator(row)),
      [row.publishedAt.slice(0, 10), label(row.licence), versionLabel(row.version)].join(' · '),
      origin + sourceHref(row.request),
    );
    if (row.observation) lines.push(m.research_report_observation(), row.observation);
  }
  if (conclusion) lines.push('', m.research_conclusion(), conclusion);
  if (selection.excluded.length) lines.push('', m.research_report_excluded(), ...exclusions(selection));
  const href = researchHref(
    getLocale(),
    rows.map((row) => row.request),
  );
  if (href) lines.push('', m.research_list_reopen(), origin + href);
  const result = await prepareVisitorMemoExport(
    () => ({ draft: fromPlainText(lines.join('\n')), current: () => !signal.aborted, revealSpoilers: false }),
    signal,
  );
  return result.state === 'ready' ? { ...result, filename: result.filename.replace('note-', 'evidence-') } : result;
}
