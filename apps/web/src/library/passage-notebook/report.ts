import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { bodySearch, hostedBookHref } from '../../books/reader/address';
import type { ReportPosition } from '../../books/reader/report-passage';
import { checkpointBody } from '../../books/reader/checkpoint-api';
import type { ReadingSection, SavedReadingMemo } from '../../knowledge/report-memo';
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
  removed?: boolean;
};
export type ReportDraft = { rows: ReportEntry[]; name: string | undefined; saved: SavedReadingMemo | undefined };
export type ReportRead = (action: PassageRead['action'], signal: AbortSignal) => Promise<PassageResult | undefined>;

type Checked = {
  place: Place;
  description: string;
  reference: string;
  position?: ReportPosition;
  href?: string;
  title?: string;
};
export type ReportPreview = {
  references: string;
  text: string;
  notes: ReadingSection[];
  firstTitle: string | undefined;
};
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
  const lines = [m.library_passage_release({ ref: target.publicationRevisionId })];
  if (address)
    lines.push(
      m.studio_book_history_occurrence() + ' ' + address.occurrenceId,
      m.library_copy_compare_revision() + ' ' + address.targetRevisionId,
    );
  else lines.push(m.library_comparison_bookmark({ ref: target.id }));
  if (block) lines.push('§ ' + JSON.stringify(block));
  return { place, description: reason, reference: lines.join('\n') };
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
  const description = [
    position.book !== position.title && position.book,
    position.title,
    pin.bodyLanguage,
    m.library_pair_position() + ' ' + position.index + ' / ' + position.total,
  ]
    .filter(Boolean)
    .join(' · ');
  const href = chapter(pin, locale);
  return {
    place,
    description,
    href,
    position: { index: position.index, total: position.total },
    title: position.book ?? position.title,
    reference: '§ ' + JSON.stringify(blockId) + '\n' + href,
  };
}

/** Reuse a check only within one review. Equal places still get their own order and comment. */
export async function reviewReport(
  rows: ReportEntry[],
  locale: Locale,
  request: ReportRead,
  signal: AbortSignal,
): Promise<'denied' | 'interrupted' | { entries: ReportEntry[]; preview: ReportPreview }> {
  const checked = new Map<string, Checked>();
  const entries: ReportEntry[] = [];
  const reviewed: { places: Checked[]; comment: string }[] = [];
  for (const row of rows) {
    // Keep recovery slots in the draft, outside both the reads and the approved text.
    if (row.removed) {
      entries.push(row);
      continue;
    }
    const places: Checked[] = [];
    for (const place of row.places) {
      if (signal.aborted) return 'interrupted';
      const key = JSON.stringify(place);
      const result = checked.get(key) ?? (await check(place, locale, request, signal));
      if (typeof result === 'string') return result;
      checked.set(key, result);
      places.push(result);
    }
    entries.push({ ...row, places: places.map((item) => item.place) });
    reviewed.push({ places, comment: row.include && row.comment.trim() ? row.comment : '' });
  }
  const sources: string[] = [];
  const peers = [...checked.values()];
  const notes = reviewed.map(({ places, comment }, index) => ({
    comment,
    links: places.map((item, i) => {
      const side = places.length === 1 ? '' : i === 0 ? 'A' : 'B';
      const label = String(index + 1) + side + '. ';
      sources.push(label + item.reference);
      return { label: label + distinguish(item, peers), href: item.href, position: item.position };
    }),
  }));
  const sections = notes.map(({ links, comment }) =>
    [...links.map((link) => link.label), ...(comment ? comment.split('\n').map((line) => '  │ ' + line) : [])].join(
      '\n',
    ),
  );
  const summary = [m.library_report_title(), ...sections].join('\n\n');
  const firstTitle = reviewed[0]?.places[0]?.title;
  const references = [m.library_report_access(), ...sources].join('\n\n');
  return {
    entries,
    preview: { references, notes, firstTitle, text: [summary, m.sources_references(), references].join('\n\n') },
  };
}

// Do not use a private bookmark or block identifier to distinguish two editions.
function distinguish(item: Checked, peers: Checked[]) {
  const { description, href, place } = item;
  const pin = place.address;
  if (!pin || !href) return description;
  const matches = peers.flatMap((peer) =>
    peer.description === description && peer.href && peer.place.address ? [peer.place.address] : [],
  );
  const releases = matches.map((other) => other.publicationRevisionId);
  const occurrences = matches
    .filter((other) => other.publicationRevisionId === pin.publicationRevisionId)
    .map((other) => other.occurrenceId);
  const parts = [description];
  if (new Set(releases).size > 1)
    parts.push(m.library_passage_release({ ref: shortenIdentifier(pin.publicationRevisionId, releases) }));
  if (new Set(occurrences).size > 1)
    parts.push(m.studio_book_history_occurrence() + ' ' + shortenIdentifier(pin.occurrenceId, occurrences));
  return parts.join(' · ');
}
