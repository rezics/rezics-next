import { memberHref } from '../collection-resource';
import { EXPORT_CURSOR_CHARS, EXPORT_STREAM_BYTES, EXPORT_STREAM_RECORDS } from '../../private-export/contract';
import { LIBRARY_PAGE_LIMIT } from '../../read-query';
import type { CollectionPublicContext } from './collection-public-document';
import { captureCollectionWindow, type CollectionExportCapture } from './collection-export-request';
import type { CollectionPageResult } from './collection-load';

export type BuiltinWindow =
  | { state: 'page'; links: { id: string; url: string }[]; next: string | null }
  | { state: 'changed' | 'unavailable' };

export function projectBuiltinWindow(
  page: CollectionPageResult,
  capture: CollectionExportCapture,
  cursor: string | null,
  context: CollectionPublicContext,
): BuiltinWindow {
  if (
    !('preparing' in page) ||
    !page.builtinKind ||
    page.cursorRestarted ||
    (page.cursor ?? null) !== cursor ||
    page.id !== capture.id ||
    page.revision !== capture.revision ||
    !capture.dynamic ||
    page.provenance?.mode !== 'session' ||
    !page.provenance.viewerId ||
    page.provenance.viewerId !== capture.provenance.viewerId ||
    page.curatorAccountId !== page.provenance.viewerId ||
    JSON.stringify(page.provenance.logicalBuiltin) !== JSON.stringify(capture.provenance.logicalBuiltin) ||
    JSON.stringify(page.filter) !== JSON.stringify(capture.filter)
  )
    return { state: 'changed' };
  if (page.preparing || page.unavailable || page.filterStatus === 'preparing') return { state: 'unavailable' };
  const window = captureCollectionWindow(page);
  if (
    !window ||
    (cursor === null &&
      (page.next === null ||
        window.provenance.request !== capture.provenance.request ||
        JSON.stringify(window.population) !== JSON.stringify(capture.population)))
  )
    return { state: 'changed' };
  const links: { id: string; url: string }[] = [];
  for (const member of page.members) {
    const href = memberHref(member, context.locale, true);
    if (!member.subject || !href) return { state: 'changed' };
    links.push({ id: member.subject.id, url: new URL(href, context.origin).href });
  }
  return { state: 'page', links, next: page.next };
}

type PageResult = 'more' | 'complete' | 'changed' | 'limit';
const maxWindows = 10_000;
const header = (count: number) =>
  `{"@context":"https://schema.org","@type":"ItemList","numberOfItems":${count},"itemListOrder":"https://schema.org/ItemListOrderAscending","itemListElement":[`;

/** One cursor at a time. Never compare opaque cursor spellings between independent scans. */
export class BuiltinPreparation {
  private readonly pages: { ids: string; items: string }[] = [];
  private readonly seen = new Set<string>();
  private readonly cursors = new Set<string>();
  private bytes = 0;
  private checked = 0;
  private phase: 'collect' | 'verify' | 'head' | 'complete' = 'collect';
  private position = 0;
  cursor: string | null = null;

  progress() {
    return {
      records: this.seen.size,
      pages: this.pages.length,
      checking: this.phase !== 'collect',
      checked: this.checked,
    };
  }
  pause() {
    // Verification always restarts from the beginning after interruption.
    if (this.phase !== 'collect') this.startVerification();
  }
  private startVerification() {
    this.phase = 'verify';
    this.cursors.clear();
    this.cursor = null;
    this.position = 0;
    this.checked = 0;
  }
  accept({ links, next }: Extract<BuiltinWindow, { state: 'page' }>): PageResult {
    if (
      this.phase === 'complete' ||
      links.length > LIBRARY_PAGE_LIMIT ||
      (next !== null && (!next || next.length > EXPORT_CURSOR_CHARS || next === this.cursor))
    )
      return 'changed';
    if (next !== null) {
      if (this.cursors.has(next) && this.phase !== 'head') return 'changed';
      this.cursors.add(next);
    }
    const first = this.phase === 'head';
    const start = first ? 0 : this.position;
    const ids = JSON.stringify(links.map((link) => link.id));
    const items = links
      .map(
        ({ url }, index) =>
          (start + index ? ',' : '') + JSON.stringify({ '@type': 'ListItem', position: start + index + 1, url }),
      )
      .join('')
      .replaceAll('<', '\\u003c');
    if (this.phase === 'collect') {
      if (this.pages.length >= maxWindows || this.seen.size + links.length > EXPORT_STREAM_RECORDS) return 'limit';
      this.bytes += new TextEncoder().encode(items).byteLength;
      if (this.bytes + header(EXPORT_STREAM_RECORDS).length + 2 > EXPORT_STREAM_BYTES) return 'limit';
      for (const { id } of links) {
        if (!id || id.length > 128 || this.seen.has(id)) return 'changed';
        this.seen.add(id);
      }
      this.pages.push({ ids, items });
      this.position += links.length;
      this.cursor = next;
      if (next === null) this.startVerification();
      return 'more';
    }
    const index = first ? 0 : this.checked;
    const expected = this.pages[index];
    if (
      !expected ||
      ids !== expected.ids ||
      items !== expected.items ||
      (next === null) !== (index === this.pages.length - 1)
    )
      return 'changed';
    if (first) {
      this.phase = 'complete';
      return 'complete';
    }
    this.position += links.length;
    this.checked++;
    this.cursor = next;
    if (next === null) this.phase = 'head';
    return 'more';
  }
  file() {
    if (this.phase !== 'complete') throw new Error('Incomplete ItemList');
    return new Blob([header(this.seen.size), ...this.pages.map((page) => page.items), ']}'], {
      type: 'application/ld+json',
    });
  }
}
