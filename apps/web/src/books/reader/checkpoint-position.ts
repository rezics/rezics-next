import type { RefObject } from 'react';
import type { CheckpointAddress, CheckpointView } from './checkpoint-api';
import { isVisibleChapterBlock } from './chapter-find-text';
import type { BookPage } from './source';

type DocumentPosition = NonNullable<CheckpointAddress['documentPosition']>;

/** The checkpoint can only inspect the article belonging to this admitted reading. */
export type CheckpointPosition = {
  capture: (controls: HTMLElement | null) => DocumentPosition | null;
  restore: (checkpoint: CheckpointView, controls: HTMLElement | null) => void;
  hasAnchor: (position: DocumentPosition) => boolean;
  reveal: (position: DocumentPosition, controls: HTMLElement | null, options?: { focus: boolean }) => boolean;
};

export function matchesCheckpointChapter(address: CheckpointAddress, page: BookPage): boolean {
  return (
    page.kind === 'chapter' &&
    address.catalogueId === page.address.publication.id &&
    address.publicationRevisionId === page.address.publication.releaseRevisionId &&
    address.occurrenceId === page.address.selection.occurrenceId &&
    // An omitted key selects the canonical default; the complete body tuple still binds this position.
    (address.bodyLanguage === undefined || address.bodyLanguage === page.address.selection.bodyLanguage) &&
    address.targetPostId === page.address.selection.body.postId &&
    address.targetRevisionId === page.address.selection.body.revisionId &&
    address.targetSha256 === page.address.selection.body.sha256
  );
}

export function sameCheckpointPosition(
  left: CheckpointAddress['documentPosition'],
  right: CheckpointAddress['documentPosition'],
): boolean {
  return left === right || (left?.blockId === right?.blockId && left?.offset === right?.offset);
}

function checkpointInsets(viewport: Window, controls: HTMLElement | null) {
  const frame = controls?.closest<HTMLElement>('[data-slot="reading-position"]');
  const header = frame ? Number.parseFloat(viewport.getComputedStyle(frame).scrollMarginTop) || 0 : 0;
  return { header, pinned: frame?.dataset.pinned !== 'false' };
}

function visibleTop(viewport: Window, controls: HTMLElement | null): number {
  const { header } = checkpointInsets(viewport, controls);
  const rect = controls?.getBoundingClientRect();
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

function revealAnchor(body: HTMLElement, anchor: HTMLElement, controls: HTMLElement | null) {
  const viewport = body.ownerDocument.defaultView!;
  const { header, pinned } = checkpointInsets(viewport, controls);
  const inset = header + (pinned ? (controls?.getBoundingClientRect().height ?? 0) : 0) + 16;
  viewport.scrollBy({ top: anchor.getBoundingClientRect().top - inset, behavior: 'instant' });
}

/** One bounded, explicit Save scan. Geometry chooses a block, never a character offset. */
export function captureCheckpointBlock(article: HTMLElement, controls: HTMLElement | null): DocumentPosition | null {
  const viewport = article.ownerDocument.defaultView!;
  const top = visibleTop(viewport, controls);
  let chosen: { element: HTMLElement; top: number } | null = null;
  for (const element of article.querySelectorAll<HTMLElement>('[data-block-id]')) {
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= top || rect.top >= viewport.innerHeight) continue;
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
): CheckpointPosition & { connect: () => () => void } {
  let connected = false;
  let attempted = false;
  let moved = false;
  let armed = false;
  let startX = 0;
  let startY = 0;
  let frame: number | null = null;
  const currentArticle = () => (connected && isCurrent() && page?.kind === 'chapter' ? article.current : null);
  const changedViewport = (viewport: Window) => armed && (viewport.scrollX !== startX || viewport.scrollY !== startY);
  return {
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
      };
      const pointer = (event: Event) => {
        const target = event.target;
        if (target instanceof Element) {
          const retry = target.closest('[data-slot="reading-position"] [data-slot="checkpoint-read-retry"]');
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
        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) cancel();
      };
      viewport.addEventListener('wheel', cancel, { passive: true });
      viewport.addEventListener('touchstart', pointer, { passive: true });
      viewport.addEventListener('pointerdown', pointer, { passive: true });
      viewport.addEventListener('keydown', key);
      viewport.addEventListener('scroll', scroll, true);
      return () => {
        connected = false;
        viewport.cancelAnimationFrame(arm);
        if (frame !== null) viewport.cancelAnimationFrame(frame);
        viewport.removeEventListener('wheel', cancel);
        viewport.removeEventListener('touchstart', pointer);
        viewport.removeEventListener('pointerdown', pointer);
        viewport.removeEventListener('keydown', key);
        viewport.removeEventListener('scroll', scroll, true);
      };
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
      const body = currentArticle();
      if (!body) return false;
      const anchor = checkpointAnchor(body, blockId);
      if (!visibleAnchor(body, anchor)) return false;
      attempted = true;
      if (frame !== null) body.ownerDocument.defaultView!.cancelAnimationFrame(frame);
      frame = null;
      revealAnchor(body, anchor, controls);
      if (options?.focus) {
        if (!anchor.hasAttribute('tabindex')) {
          anchor.setAttribute('tabindex', '-1');
          anchor.addEventListener('blur', () => anchor.removeAttribute('tabindex'), { once: true });
        }
        anchor.focus({ preventScroll: true });
      }
      return true;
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
        checkpoint.resume.availability !== 'available' ||
        !checkpoint.address.documentPosition ||
        !matchesCheckpointChapter(checkpoint.address, page)
      )
        return;
      const anchor = checkpointAnchor(body, checkpoint.address.documentPosition.blockId);
      if (!anchor) return;
      const viewport = body.ownerDocument.defaultView!;
      frame = viewport.requestAnimationFrame(() => {
        frame = null;
        if (currentArticle() !== body || moved || changedViewport(viewport) || !visibleAnchor(body, anchor)) return;
        revealAnchor(body, anchor, controls);
      });
    },
  };
}
