/** A local current-visit bookmark; nothing is written to URLs, browser history or storage. */
type Bookmark = {
  window: Window;
  x: number;
  y: number;
  scrollers: { element: HTMLElement; x: number; y: number }[];
  focus: HTMLElement | null;
  focusWasVisible: boolean;
};

/** Check the focused inline fragments against the viewport and any intervening scrollports. */
function hasVisibleFragment(target: HTMLElement, window: Window) {
  const viewport = window.visualViewport;
  let left = viewport?.offsetLeft ?? 0;
  let top = viewport?.offsetTop ?? 0;
  let right = left + (viewport?.width ?? window.innerWidth);
  let bottom = top + (viewport?.height ?? window.innerHeight);
  const document = target.ownerDocument;
  const clips = /^(auto|scroll|hidden|clip)$/u;
  for (
    let parent = target.parentElement;
    parent && parent !== document.documentElement;
    parent = parent.parentElement
  ) {
    if (parent === document.scrollingElement) continue;
    const style = window.getComputedStyle(parent);
    const clipX = clips.test(style.overflowX);
    const clipY = clips.test(style.overflowY);
    if (!clipX && !clipY) continue;
    const box = parent.getBoundingClientRect();
    if (clipX) {
      const start = box.left + parent.clientLeft;
      left = Math.max(left, start);
      right = Math.min(right, start + parent.clientWidth);
    }
    if (clipY) {
      const start = box.top + parent.clientTop;
      top = Math.max(top, start);
      bottom = Math.min(bottom, start + parent.clientHeight);
    }
  }
  for (const rect of target.getClientRects()) {
    if (
      Math.max(left, rect.left) < Math.min(right, rect.right) &&
      Math.max(top, rect.top) < Math.min(bottom, rect.bottom)
    )
      return true;
  }
  return false;
}

type FootnoteOrigin = {
  summaryId: string;
  reference: HTMLAnchorElement;
  referenceId: string;
  blockId: string | null;
};

type Pending =
  | { kind: 'jump'; target: 'heading' | 'reference'; position: number; bookmark: Bookmark | null }
  | { kind: 'return' };
export type ReadingMove = 'jumped' | 'returned' | 'unavailable' | null;

/** Bounded target lookups and one deferred action, completed only after the responsive modal releases focus. */
export class PostReadingPosition {
  private root: HTMLElement | null = null;
  private controls: HTMLElement | null = null;
  private targets = new Map<number, HTMLHeadingElement>();
  private referenceTargets = new Map<number, HTMLAnchorElement>();
  private previous: Bookmark | null = null;
  private opening: Bookmark | null = null;
  private readingFocus: HTMLElement | null = null;
  private footnoteOrigin: FootnoteOrigin | null = null;
  private pending: Pending | null = null;
  private connected = false;
  private retired = false;
  private guard: () => boolean = () => true;

  setGuard(guard?: () => boolean) {
    this.guard = guard ?? (() => true);
  }
  setRoot(element: HTMLElement | null) {
    this.root = element;
  }
  setControls(element: HTMLElement | null) {
    this.controls = element;
  }
  connect() {
    this.connected = true;
    return () => {
      this.connected = false;
      this.clear();
    };
  }
  retire() {
    this.retired = true;
    this.connected = false;
    this.clear();
    this.root = null;
  }
  private clear() {
    this.targets.clear();
    this.referenceTargets.clear();
    this.controls = null;
    this.previous = null;
    this.opening = null;
    this.readingFocus = null;
    this.footnoteOrigin = null;
    this.pending = null;
  }
  isCurrent() {
    if (!this.connected || this.retired) return false;
    if (!this.guard()) {
      this.retire();
      return false;
    }
    return !!this.root?.isConnected;
  }
  bind(position: number, element: HTMLHeadingElement | null) {
    if (this.retired) return;
    if (element) this.targets.set(position, element);
    else this.targets.delete(position);
  }
  bindReference(position: number, element: HTMLAnchorElement | null) {
    if (this.retired) return;
    if (element) this.referenceTargets.set(position, element);
    else this.referenceTargets.delete(position);
  }
  fallbackFocus() {
    return this.root?.isConnected ? this.root : null;
  }
  get targetCount() {
    return this.targets.size;
  }
  get canReturn() {
    return this.isCurrent() && this.previous !== null;
  }
  rememberFocus(element: HTMLElement) {
    if (this.isCurrent() && this.root?.contains(element) && element.closest('[data-slot="document-body"]'))
      this.readingFocus = element;
  }
  private live(element: HTMLElement | null): element is HTMLElement {
    if (!this.isCurrent() || !element?.isConnected || !this.root?.contains(element)) return false;
    // Check only this target's ancestor chain. Never scan the document or reconstruct concealed text.
    for (let parent: HTMLElement | null = element; parent; parent = parent.parentElement) {
      if (
        parent.hidden ||
        parent.inert ||
        parent.getAttribute('aria-hidden') === 'true' ||
        parent.classList.contains('document-spoiler')
      )
        return false;
      const style = parent.ownerDocument.defaultView?.getComputedStyle(parent);
      if (style?.display === 'none' || style?.visibility === 'hidden') return false;
    }
    return true;
  }
  followFootnote(reference: HTMLAnchorElement, summary: HTMLElement) {
    if (!this.live(reference) || !this.live(summary)) return false;
    this.footnoteOrigin = {
      summaryId: summary.id,
      reference,
      referenceId: reference.id,
      blockId: reference.closest('[data-block-id]')?.getAttribute('data-block-id') ?? null,
    };
    this.scrollAndFocus(summary);
    return this.isCurrent();
  }
  returnFromFootnote(summary: HTMLElement) {
    const origin = this.footnoteOrigin;
    if (!this.live(summary) || !origin || origin.summaryId !== summary.id) return;
    this.footnoteOrigin = null;
    const documentBody = summary.closest('[data-slot="document-body"]');
    const reference = origin.reference.isConnected
      ? origin.reference
      : origin.referenceId
        ? summary.ownerDocument.getElementById(origin.referenceId)
        : null;
    if (
      this.live(reference) &&
      reference.closest('[data-slot="document-body"]') === documentBody &&
      reference.getAttribute('href') === `#${summary.id}`
    ) {
      this.scrollAndFocus(reference);
      return;
    }
    if (origin.blockId && documentBody) {
      for (const element of documentBody.querySelectorAll<HTMLElement>('[data-block-id]')) {
        if (
          element.getAttribute('data-block-id') === origin.blockId &&
          element.closest('[data-slot="document-body"]') === documentBody &&
          this.live(element)
        ) {
          this.scrollAndFocus(element, true);
          return;
        }
      }
    }
    this.focusReader();
  }
  open() {
    if (!this.isCurrent() || !this.root) return false;
    const window = this.root.ownerDocument.defaultView;
    if (!window) return false;
    const scrollers: Bookmark['scrollers'] = [];
    for (let parent = this.root.parentElement; parent; parent = parent.parentElement) {
      const overflow = window.getComputedStyle(parent).overflowY;
      if (/auto|scroll/u.test(overflow)) scrollers.push({ element: parent, x: parent.scrollLeft, y: parent.scrollTop });
    }
    const focus = this.readingFocus;
    this.opening = {
      window,
      x: window.scrollX,
      y: window.scrollY,
      scrollers,
      focus,
      focusWasVisible: this.live(focus) && hasVisibleFragment(focus, window),
    };
    this.pending = null;
    return true;
  }
  choose(position: number) {
    if (!this.isCurrent()) return false;
    this.pending = { kind: 'jump', target: 'heading', position, bookmark: this.opening };
    return true;
  }
  chooseReference(position: number) {
    if (!this.isCurrent()) return false;
    this.pending = { kind: 'jump', target: 'reference', position, bookmark: this.opening };
    return true;
  }
  requestReturn() {
    if (!this.canReturn) return false;
    this.pending = { kind: 'return' };
    return true;
  }
  cancel() {
    this.pending = null;
    this.opening = null;
  }
  private focusReader() {
    if (!this.isCurrent()) return;
    this.root?.focus({ preventScroll: true });
  }
  private scrollAndFocus(target: HTMLElement, focusBlock = false) {
    // Reserve the existing shell offset plus the local sticky launcher and a wrapping Return row.
    const margin = target.style.scrollMarginBlockStart;
    const height = this.controls?.getBoundingClientRect().height ?? 0;
    target.style.scrollMarginBlockStart = `calc(6rem + ${Math.ceil(height)}px + 4rem)`;
    try {
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
    } finally {
      target.style.scrollMarginBlockStart = margin;
    }
    if (!this.live(target)) return;
    const temporaryTabIndex = focusBlock && !target.hasAttribute('tabindex');
    if (temporaryTabIndex) target.tabIndex = -1;
    target.focus({ preventScroll: true });
    if (temporaryTabIndex) {
      const removeTabIndex = () => target.removeAttribute('tabindex');
      if (target.ownerDocument.activeElement === target)
        target.addEventListener('blur', removeTabIndex, { once: true });
      else removeTabIndex();
    }
  }
  complete(): ReadingMove {
    const pending = this.pending;
    this.pending = null;
    this.opening = null;
    if (!pending || !this.isCurrent()) return null;
    if (pending.kind === 'jump') {
      const target =
        pending.target === 'reference'
          ? (this.referenceTargets.get(pending.position) ?? null)
          : (this.targets.get(pending.position) ?? null);
      if (!this.live(target)) {
        this.focusReader();
        return 'unavailable';
      }
      this.previous = pending.bookmark;
      this.scrollAndFocus(target);
      return this.isCurrent() ? 'jumped' : null;
    }
    const bookmark = this.previous;
    this.previous = null;
    if (!bookmark) {
      this.focusReader();
      return 'unavailable';
    }
    for (const { element, x, y } of bookmark.scrollers) {
      if (!this.isCurrent()) return null;
      if (element.isConnected) element.scrollTo({ left: x, top: y, behavior: 'instant' });
    }
    if (!this.isCurrent()) return null;
    bookmark.window.scrollTo({ left: bookmark.x, top: bookmark.y, behavior: 'instant' });
    if (this.live(bookmark.focus)) {
      if (bookmark.focusWasVisible && !hasVisibleFragment(bookmark.focus, bookmark.window))
        this.scrollAndFocus(bookmark.focus);
      else bookmark.focus.focus({ preventScroll: true });
    } else this.focusReader();
    return this.isCurrent() ? 'returned' : null;
  }
}
