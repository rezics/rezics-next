import { pageStrip, revealSpread } from './page-position';
import type { RefObject } from 'react';
import {
  findQuotationMatches,
  locateQuotationRange,
  quotationSha256,
  type QuotationSelector,
} from '../../knowledge/quotation-location';
import { checkpointBody, type CheckpointAddress, type CheckpointView } from './checkpoint-api';
import { isVisibleChapterBlock, readChapterFindText } from './chapter-find-text';
import { fitPassagePanel } from './chapter-find-position';
import { offerQuotationDisclosure } from './quotation-disclosure';
import { sameBookBody, type BookPage } from './source';

type DocumentPosition = NonNullable<CheckpointAddress['documentPosition']>;

/** The checkpoint can only inspect the article belonging to this admitted reading. */
export type CheckpointPosition = {
  capture: (controls: HTMLElement | null) => DocumentPosition | null;
  restore: (checkpoint: CheckpointView, controls: HTMLElement | null) => void;
  hasAnchor: (position: DocumentPosition) => boolean;
  reveal: (position: DocumentPosition, controls: HTMLElement | null, options?: { focus: boolean }) => boolean;
};

type QuotationTarget = { offset: number; length: number } & ({ sha256: string } | { text: string });
type QuotationReveal =
  | { state: 'opened'; selector: QuotationSelector }
  | { state: 'offered' | 'retired' | 'unavailable' };

export type ReaderPassagePosition = CheckpointPosition & {
  beforeTools: (controls: HTMLElement) => void;
  bookmark: () => DocumentPosition | null;
  passageText: (position: DocumentPosition) => string | null;
  findQuotation: (exact: string) => ReturnType<typeof findQuotationMatches>;
  revealQuotation: (
    blockId: string,
    target: QuotationTarget,
    controls: HTMLElement | null,
    opening?: boolean,
  ) => Promise<QuotationReveal>;
};

/** Address compatibility alone cannot distinguish translations that share a canonical source. */
export function matchesCheckpointChapter(address: CheckpointAddress, page: BookPage): boolean {
  return (
    page.kind === 'chapter' &&
    address.catalogueId === page.address.publication.id &&
    address.publicationRevisionId === page.address.publication.releaseRevisionId &&
    address.occurrenceId === page.address.selection.occurrenceId &&
    // An omitted key selects the canonical default; the complete body tuple still binds this position.
    (address.bodyLanguage === undefined || address.bodyLanguage === page.address.selection.bodyLanguage) &&
    sameBookBody(checkpointBody(address), page.address.selection.body)
  );
}

/** Position transfers also need the language resolved for this exact saved address. */
export function matchesResolvedCheckpoint(checkpoint: Extract<CheckpointView, { state: 'saved' }>, page: BookPage) {
  return (
    page.kind === 'chapter' &&
    checkpoint.resume.availability === 'available' &&
    (checkpoint.address.bodyLanguage ?? checkpoint.resume.canonicalLanguage) === page.address.selection.bodyLanguage &&
    matchesCheckpointChapter(checkpoint.address, page)
  );
}

function checkpointInsets(viewport: Window, controls: HTMLElement | null) {
  const frame = controls?.closest<HTMLElement>('[data-slot="reading-position"]');
  const header = frame ? Number.parseFloat(viewport.getComputedStyle(frame).scrollMarginTop) || 0 : 0;
  const pinned =
    frame?.dataset.pinned !== 'false' &&
    (!frame || !['static', 'relative'].includes(viewport.getComputedStyle(frame).position));
  return { header, panel: frame ?? controls, pinned };
}

function visibleTop(viewport: Window, controls: HTMLElement | null): number {
  const { header, panel } = checkpointInsets(viewport, controls);
  const rect = panel?.getBoundingClientRect();
  // Do not select text behind the app header or an on-screen checkpoint panel.
  const covered = rect && rect.top < viewport.innerHeight && rect.bottom > header ? rect.bottom : header;
  return covered + 16;
}

function checkpointAnchor(body: HTMLElement, blockId: string): HTMLElement | undefined {
  const css = body.ownerDocument.defaultView?.CSS;
  if (typeof css?.escape === 'function' && !blockId.includes('\0')) {
    return body.querySelector<HTMLElement>(`[data-block-id="${css.escape(blockId)}"]`) ?? undefined;
  }
  for (const element of body.querySelectorAll<HTMLElement>('[data-block-id]')) {
    if (element.getAttribute('data-block-id') === blockId) return element;
  }
}

function visibleAnchor(body: HTMLElement, anchor: HTMLElement | undefined): anchor is HTMLElement {
  if (!anchor || !isVisibleChapterBlock(body, anchor)) return false;
  const rect = anchor.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function revealReadingTop(viewport: Window, top: number, controls: HTMLElement | null) {
  const { header, panel, pinned } = checkpointInsets(viewport, controls);
  const bar = pinned ? (panel?.getBoundingClientRect().height ?? 0) : 0;
  const inset = header + bar + fitPassagePanel(controls, top, pinned) + 16;
  viewport.scrollBy({ top: top - inset, behavior: 'instant' });
}

/** One bounded, explicit Save scan. Geometry chooses a block, never a character offset. */
export function captureCheckpointBlock(article: HTMLElement, controls: HTMLElement | null): DocumentPosition | null {
  const viewport = article.ownerDocument.defaultView!;
  const top = visibleTop(viewport, controls);
  const sheet = pageStrip(article)?.getBoundingClientRect();
  const footer =
    article.closest('[data-slot="hosted-book-reader"]')?.querySelector<HTMLElement>('[data-slot="chapter-footer"]') ??
    article.parentElement?.querySelector<HTMLElement>(':scope > [data-slot="chapter-footer"]');
  const bottom =
    footer && ['sticky', 'fixed'].includes(viewport.getComputedStyle(footer).position)
      ? Math.min(viewport.innerHeight, footer.getBoundingClientRect().top)
      : viewport.innerHeight;
  if (bottom <= top) return null;
  let chosen: { element: HTMLElement; top: number } | null = null;
  for (const element of article.querySelectorAll<HTMLElement>('[data-block-id]')) {
    const rect = sheet
      ? Array.from(element.getClientRects()).find((r) => r.right > sheet.left && r.left < sheet.right)
      : element.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0 || rect.bottom <= top || rect.top >= bottom) continue;
    if (!isVisibleChapterBlock(article, element)) continue;
    // In a spread, the top of the second column may be higher than the first line of text.
    if (sheet) return { blockId: element.getAttribute('data-block-id')!, offset: 0 };
    if (
      !chosen ||
      (rect.top <= top && (chosen.top > top || rect.top > chosen.top)) ||
      (rect.top > top && chosen.top > top && rect.top < chosen.top) ||
      (rect.top === chosen.top && chosen.element.contains(element))
    )
      chosen = { element, top: rect.top };
  }
  return chosen ? { blockId: chosen.element.getAttribute('data-block-id')!, offset: 0 } : null;
}

/**
 * No stored private position, polling or layout observer. A native read may request one
 * restore; retirement or intervening reader input cancels it, including before the read resolves.
 */
export function createCheckpointPosition(
  page: BookPage | null,
  article: RefObject<HTMLElement | null>,
  isCurrent: () => boolean,
  resumeHeading?: RefObject<HTMLHeadingElement | null>,
  scrolledIntoChapter = false,
): ReaderPassagePosition & { connect: () => () => void; cancelRestore(): void } {
  let opening: DocumentPosition | null = null;
  let connected = false;
  let attempted = scrolledIntoChapter;
  let moved = false;
  let armed = false;
  let startX = 0;
  let startY = 0;
  let frame: number | null = null;
  let quotationIntent: object | null = null;
  let passage: HTMLElement | undefined;
  function clearPassage() {
    passage?.removeEventListener('blur', clearPassage);
    passage?.removeAttribute('data-passage-target');
    passage = undefined;
  }
  const currentArticle = () => (connected && isCurrent() && page?.kind === 'chapter' ? article.current : null);
  const changedViewport = (viewport: Window) => armed && (viewport.scrollX !== startX || viewport.scrollY !== startY);
  const revealExplicit = (
    anchor: HTMLElement,
    top: number,
    controls: HTMLElement | null,
    focus?: boolean,
    closeTools = true,
    target?: DOMRect,
  ) => {
    const viewport = anchor.ownerDocument.defaultView!;
    const tools = controls?.closest<HTMLDetailsElement>('details[data-slot="checkpoint-panel"]');
    if (tools && focus && closeTools) {
      const offset = top - anchor.getBoundingClientRect().top;
      tools.open = false;
      top = anchor.getBoundingClientRect().top + offset;
    }
    quotationIntent = null;
    attempted = true;
    if (frame !== null) viewport.cancelAnimationFrame(frame);
    frame = null;
    if (!revealSpread(anchor, target)) revealReadingTop(viewport, top, controls);
    if (!focus) return;
    if (!anchor.hasAttribute('tabindex')) {
      anchor.setAttribute('tabindex', '-1');
      anchor.addEventListener('blur', () => anchor.removeAttribute('tabindex'), { once: true });
    }
    anchor.focus({ preventScroll: true });
  };
  return {
    cancelRestore() {
      moved = true;
    },
    connect() {
      const body = article.current;
      connected = true;
      if (!body)
        return () => {
          connected = false;
        };
      const viewport = body.ownerDocument.defaultView!;
      armed = false;
      // The ordinary reader heading focus runs first. It is navigation, not user scrolling.
      const arm = viewport.requestAnimationFrame(() => {
        startX = viewport.scrollX;
        startY = viewport.scrollY;
        armed = true;
      });
      const cancel = () => {
        moved = true;
        quotationIntent = null;
      };
      const pointer = (event: Event) => {
        const target = event.target;
        if (target instanceof Element) {
          const retry = target.closest(
            '[data-slot="reading-position"] [data-slot="checkpoint-read-retry"], [data-slot="checkpoint-panel"] > summary',
          );
          // A tap on this reader's explicit read Retry is not an attempt to move the viewport.
          const workspace = body.closest('[data-slot="hosted-book-reader"]');
          if (workspace && retry?.closest('[data-slot="hosted-book-reader"]') === workspace) return;
        }
        cancel();
      };
      const scroll = () => {
        if (changedViewport(viewport)) cancel();
      };
      const key = (event: KeyboardEvent) => {
        quotationIntent = null;
        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab'].includes(event.key)) cancel();
      };
      viewport.addEventListener('wheel', cancel, { passive: true });
      viewport.addEventListener('touchstart', pointer, { passive: true });
      viewport.addEventListener('pointerdown', pointer, { passive: true });
      viewport.addEventListener('keydown', key);
      viewport.addEventListener('scroll', scroll, true);
      return () => {
        connected = false;
        quotationIntent = null;
        clearPassage();
        viewport.cancelAnimationFrame(arm);
        if (frame !== null) viewport.cancelAnimationFrame(frame);
        viewport.removeEventListener('wheel', cancel);
        viewport.removeEventListener('touchstart', pointer);
        viewport.removeEventListener('pointerdown', pointer);
        viewport.removeEventListener('keydown', key);
        viewport.removeEventListener('scroll', scroll, true);
      };
    },
    // The sticky panel changes which paragraph is visible. Bind the location before expanding it.
    beforeTools(controls) {
      const body = currentArticle();
      opening = body ? captureCheckpointBlock(body, controls) : null;
    },
    bookmark() {
      const body = currentArticle();
      return body && opening && visibleAnchor(body, checkpointAnchor(body, opening.blockId)) ? opening : null;
    },
    passageText({ blockId }) {
      const body = currentArticle();
      if (!body) return null;
      const anchor = checkpointAnchor(body, blockId);
      if (!visibleAnchor(body, anchor)) return null;
      // Only the visible opening of this paragraph. Never include spoiler or hidden descendants.
      const text = readChapterFindText(anchor, true).find((run) => run.block === anchor)?.text ?? '';
      if (text.length <= 72) return text;
      const preview = text.slice(0, 72).replace(/[\uD800-\uDBFF]$/, '');
      const boundary = preview.lastIndexOf(' ');
      return (boundary > 42 ? preview.slice(0, boundary) : preview).trimEnd() + '…';
    },
    capture(controls) {
      const body = currentArticle();
      return body ? captureCheckpointBlock(body, controls) : null;
    },
    hasAnchor({ blockId }) {
      const body = currentArticle();
      return body !== null && visibleAnchor(body, checkpointAnchor(body, blockId));
    },
    reveal({ blockId }, controls, options) {
      clearPassage();
      const body = currentArticle();
      if (!body) return false;
      const anchor = checkpointAnchor(body, blockId);
      if (!visibleAnchor(body, anchor)) return false;
      revealExplicit(anchor, anchor.getBoundingClientRect().top, controls, options?.focus);
      // A short chapter may not scroll, and pointer focus alone need not draw a ring.
      if (options?.focus && anchor.ownerDocument.activeElement === anchor) {
        passage = anchor;
        passage.setAttribute('data-passage-target', '');
        passage.addEventListener('blur', clearPassage);
      }
      return true;
    },
    findQuotation(exact) {
      const body = currentArticle();
      return body
        ? findQuotationMatches(body, exact, (element) => isVisibleChapterBlock(body, element))
        : { state: 'matches', matches: [] };
    },
    revealQuotation: async function revealQuotation(
      blockId,
      target,
      controls,
      opening = false,
    ): Promise<QuotationReveal> {
      clearPassage();
      const intent = {};
      quotationIntent = intent;
      const body = currentArticle();
      if (!body) return { state: 'retired' };
      const anchor = checkpointAnchor(body, blockId);
      if (!visibleAnchor(body, anchor)) return { state: 'unavailable' };
      const visible = (element: HTMLElement) => isVisibleChapterBlock(body, element);
      const candidate = locateQuotationRange(anchor, target, visible);
      if (!candidate && opening && 'sha256' in target) {
        const control = offerQuotationDisclosure(anchor, target, async () => {
          if (currentArticle() !== body || !body.contains(anchor)) return 'retired';
          const result = await revealQuotation(blockId, target, controls);
          return result.state === 'offered' ? 'unavailable' : result.state;
        });
        if (control) {
          revealExplicit(control, control.getBoundingClientRect().top, controls, true);
          return { state: 'offered' };
        }
      }
      if (!candidate || ('text' in target && candidate.text !== target.text)) return { state: 'unavailable' };
      const stillCurrent = () => quotationIntent === intent && currentArticle() === body;
      let sha256: string;
      try {
        sha256 = await quotationSha256(candidate.text);
      } catch {
        return { state: stillCurrent() ? 'unavailable' : 'retired' };
      }
      if (!stillCurrent()) return { state: 'retired' };
      if (('sha256' in target && sha256 !== target.sha256) || !visibleAnchor(body, anchor))
        return { state: 'unavailable' };
      const confirmed = locateQuotationRange(anchor, target, visible);
      if (confirmed?.text !== candidate.text) return { state: 'unavailable' };
      const rect = confirmed.range.getClientRects()[0];
      if (!rect || rect.width <= 0 || rect.height <= 0) return { state: 'unavailable' };
      revealExplicit(anchor, rect.top, controls, true, opening, rect);
      const selection = anchor.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(confirmed.range);
      return { state: 'opened', selector: { offset: target.offset, length: target.length, sha256 } };
    },
    restore(checkpoint, controls) {
      if (attempted) return;
      attempted = true;
      const body = currentArticle();
      if (
        !body ||
        !page ||
        moved ||
        checkpoint.state !== 'saved' ||
        !checkpoint.address.documentPosition ||
        !matchesResolvedCheckpoint(checkpoint, page)
      )
        return;
      const anchor = checkpointAnchor(body, checkpoint.address.documentPosition.blockId);
      if (!anchor) return;
      const viewport = body.ownerDocument.defaultView!;
      frame = viewport.requestAnimationFrame(() => {
        frame = null;
        if (currentArticle() !== body || moved || changedViewport(viewport) || !visibleAnchor(body, anchor)) return;
        // A keyboard Resume may arrive from another chapter. Transfer only the focus we still own.
        const top = anchor.getBoundingClientRect().top;
        if (resumeHeading?.current && resumeHeading.current === body.ownerDocument.activeElement)
          revealExplicit(anchor, top, controls, true);
        else if (!revealSpread(anchor)) revealReadingTop(viewport, top, controls);
      });
    },
  };
}
