import { bodySearch, hostedBookHref } from '../../books/reader/address';
import { checkpointBody } from '../../books/reader/checkpoint-api';
import { samePassageChapter, type PassageBookmarkAddress } from '../../books/reader/passage-bookmarks';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { browserPublicOrigin } from '../../shell/origin';
import type { ComparisonKey } from '../continue/comparison-key';
import type { PassageRead, PassageResult } from '../continue/passage-directory-read';

export const reportLimit = 10;
export type Place = { target: ComparisonKey; address?: PassageBookmarkAddress };
export type ReportEntry = {
  key: string;
  label?: string;
  places: Place[];
  comment: string;
  include: boolean;
};
export type ReportRead = (action: PassageRead['action'], signal: AbortSignal) => Promise<PassageResult | undefined>;

type Checked = { place: Place; text: string };
type Result = Checked | 'denied' | 'interrupted';

// A public chapter locator never takes a bookmark, a private position or the return trail.
function chapter(address: PassageBookmarkAddress, locale: Locale) {
  const path = hostedBookHref(address.catalogueId, locale, {
    view: 'chapter',
    release: address.publicationRevisionId,
    occurrence: address.occurrenceId,
    ...bodySearch(checkpointBody(address)),
    ...(address.bodyLanguage && { bodyLanguage: address.bodyLanguage }),
  });
  return new URL(path, browserPublicOrigin()).href;
}

function gap(place: Place, reason: string): Checked {
  const { target, address } = place;
  const block = target.blockId ?? address?.documentPosition.blockId;
  const lines = [reason, m.library_passage_release({ ref: target.publicationRevisionId })];
  if (address) lines.push(address.occurrenceId + ' · ' + address.targetRevisionId);
  else lines.push(m.library_comparison_bookmark({ ref: target.id }));
  if (block) lines.push('§ ' + JSON.stringify(block));
  return { place, text: lines.join('\n') };
}

async function check(place: Place, locale: Locale, request: ReportRead, signal: AbortSignal): Promise<Result> {
  const { target, address } = place;
  const blocked = (result?: PassageResult): Result => {
    if (result?.state === 'denied') return 'denied';
    if (result?.state === 'withheld') return gap(place, m.library_passage_notebook_target_unavailable());
    if (result?.state === 'missing') return gap(place, m.library_report_missing());
    return 'interrupted';
  };
  // For a pair from local storage, first resolve the original bookmark without requesting prose.
  let pin = address;
  if (!pin) {
    const { id, catalogueId, publicationRevisionId } = target;
    const initial = await request({ kind: 'open', target: { id, catalogueId, publicationRevisionId } }, signal);
    if (initial?.state !== 'open') return blocked(initial);
    pin = initial.address;
    place = { target, address: pin };
  }
  if (signal.aborted) return 'interrupted';
  const blockId = target.blockId ?? pin.documentPosition.blockId;
  const result = await request({ kind: 'open', target: { ...target, blockId } }, signal);
  if (result?.state !== 'open') return blocked(result);
  const { position } = result;
  if (
    !position ||
    !samePassageChapter(pin, result.address) ||
    result.address.documentPosition.blockId !== blockId ||
    position.bookmark !== pin.documentPosition.blockId
  )
    return gap(place, m.library_report_changed());
  const lines = [
    [position.title, pin.bodyLanguage].filter(Boolean).join(' · '),
    m.library_pair_position() + ' ' + position.index + ' / ' + position.total + ' · § ' + JSON.stringify(blockId),
    chapter(pin, locale),
  ];
  return { place, text: lines.join('\n') };
}

/** Reuse a check only within one review. Equal places still get their own order and comment. */
export async function reviewReport(rows: ReportEntry[], locale: Locale, request: ReportRead, signal: AbortSignal) {
  const checked = new Map<string, Checked>();
  const entries: ReportEntry[] = [];
  const sections = [m.library_report_title(), m.library_report_access()];
  for (const row of rows) {
    const places: Place[] = [];
    const lines: string[] = [];
    for (const place of row.places) {
      if (signal.aborted) return 'interrupted';
      const key = JSON.stringify(place);
      const result = checked.get(key) ?? (await check(place, locale, request, signal));
      if (typeof result === 'string') return result;
      checked.set(key, result);
      places.push(result.place);
      const side = row.places.length > 1 ? (places.length === 1 ? 'A · ' : 'B · ') : '';
      lines.push(side + result.text);
    }
    if (row.include && row.comment.trim()) lines.push(row.comment);
    entries.push({ ...row, places });
    sections.push(entries.length + '. ' + lines.join('\n'));
  }
  return { entries, text: sections.join('\n\n') };
}
