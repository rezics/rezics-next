import { saveReadingEntry } from '../../shell/reading-history';

const historyKey = 'rezicsBookReviewReturn';
const ownReviews = '[data-own-reviews]';
// A truncated passage may link to the same thread inside a collapsed disclosure.
const reviewLink = 'a[data-book-review-return=""][href], a[data-slot="community-activity"][href]';

function entryState(window: Window): Record<string, unknown> {
  const state: unknown = window.history.state;
  return state && typeof state === 'object' && !Array.isArray(state) ? (state as Record<string, unknown>) : {};
}

function replaceEntry(window: Window, state: Record<string, unknown>) {
  try {
    saveReadingEntry(window, 'replace', state);
  } catch {
    // History state can be unavailable in an embed. The title still navigates normally.
  }
}

/** Keep the opener on its current history entry so a document Back can restore it after a fresh read. */
export function rememberBookReviewReturn(address: string, link: HTMLAnchorElement, event: MouseEvent) {
  const window = link.ownerDocument.defaultView;
  const href = link.getAttribute('href');
  if (
    !window ||
    !href ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    (link.target && link.target !== '_self') ||
    link.hasAttribute('download')
  )
    return;
  const region = link.closest('section[data-slot="review-list"]')?.id;
  // The summary is admitted asynchronously. Return to Reviews even if that pin was withdrawn.
  // Never persist a cited document's address in the page entry.
  const opener = link.closest('[data-slot="review-summary-post"]')
    ? { address, region, summary: true }
    : { address, href, region };
  replaceEntry(window, { ...entryState(window), [historyKey]: opener });
}

/** Save the toolbar opener only. The personal destination never belongs in the public page entry. */
export function rememberOwnReviewReturn(address: string, section: HTMLElement) {
  const window = section.ownerDocument.defaultView;
  if (!window || !section.id) return;
  replaceEntry(window, { ...entryState(window), [historyKey]: { address, region: section.id, own: true } });
}

/** A composer returns to the named section. A review detail returns to its exact opener in the same window. */
export function restoreBookReviewReturn(
  address: string,
  section: HTMLElement,
  heading: HTMLElement,
  summary?: 'pending' | 'settled',
) {
  const { ownerDocument: document } = section;
  const window = document.defaultView;
  if (!window) return;
  const { [historyKey]: saved, ...state } = entryState(window);
  const opener = saved && typeof saved === 'object' && 'address' in saved && saved.address === address ? saved : null;
  if (opener && 'region' in opener && opener.region && opener.region !== section.id) return;
  const fromSummary = opener && 'summary' in opener && opener.summary === true;
  // Late reader preferences can replace the overview panels before the Post has loaded.
  if (summary === 'pending' && fromSummary) return;
  if (summary === 'settled' && !fromSummary) return;
  if (opener) replaceEntry(window, state);
  else if (!section.id || !address.endsWith('#' + section.id)) return;

  const active = document.activeElement;
  if (
    active !== document.body &&
    active !== document.documentElement &&
    active !== heading &&
    active !== document.getElementById('main-content')
  )
    return;
  const matches =
    opener && 'href' in opener && typeof opener.href === 'string'
      ? [...section.querySelectorAll<HTMLAnchorElement>(reviewLink)].filter(
          (link) => link.getAttribute('href') === opener.href,
        )
      : [];
  // A withdrawn or ambiguous occurrence returns to the region without revealing the previous title.
  const personal = opener && 'own' in opener && opener.own === true;
  const target =
    (personal ? section.querySelector<HTMLElement>(ownReviews) : matches.length === 1 ? matches[0] : null) ?? heading;
  target.focus();
  if (target !== heading && document.activeElement === target)
    followReplacedControl(target, section.id, personal ? ownReviews : reviewLink);
  return target;
}

const sortTrigger = '[data-slot="sort-selector"]';

export function focusFirstReview(section: HTMLElement) {
  const first = section.querySelector<HTMLAnchorElement>(reviewLink);
  if (!first) return;
  first.focus({ preventScroll: true });
  first.scrollIntoView({ block: 'center', behavior: 'instant' });
  if (first.ownerDocument.activeElement === first) followReplacedControl(first, section.id, reviewLink);
}

export function focusReviewOrder(region: string) {
  const trigger = document.getElementById(region)?.querySelector<HTMLElement>(sortTrigger);
  if (!trigger || document.activeElement !== document.body) return;
  trigger.focus();
  if (document.activeElement === trigger) followReplacedControl(trigger, region, sortTrigger);
}

// Late reader preferences can replace the focused control during the same commit.
// Transfer focus only to its exact replacement, and only if the reader did not move it.
function followReplacedControl(
  target: HTMLElement,
  region: string,
  selector: typeof reviewLink | typeof sortTrigger | typeof ownReviews,
) {
  const document = target.ownerDocument;
  const attribute = selector === reviewLink ? 'href' : 'aria-label';
  const identity = target.getAttribute(attribute);
  if (!region || !identity) return;
  target.addEventListener(
    'blur',
    (event) => {
      if (event.relatedTarget) return;
      queueMicrotask(() => {
        if (target.isConnected || document.activeElement !== document.body) return;
        const section = document.getElementById(region);
        if (!section) return;
        const matches = [...section.querySelectorAll<HTMLElement>(selector)].filter(
          (control) => control.getAttribute(attribute) === identity,
        );
        if (matches.length !== 1) return;
        const replacement = matches[0]!;
        replacement.focus();
        revealBookReviewReturn(replacement);
      });
    },
    { once: true },
  );
}

/** Keep the restored target visible after the router applies its own scroll. */
export function revealBookReviewReturn(target: HTMLElement) {
  const { ownerDocument: document } = target;
  const window = document.defaultView;
  if (!window || !target.isConnected || document.activeElement !== target) return;

  const header = document.querySelector('[data-shell-header]')?.getBoundingClientRect();
  const navigation = document.querySelector('[data-phone-navigation]')?.getBoundingClientRect();
  const top = Math.max(0, header?.bottom ?? 0);
  const bottom = navigation?.height ? Math.min(window.innerHeight, navigation.top) : window.innerHeight;
  const bounds = target.getBoundingClientRect();
  if (bounds.height > 0 && bottom > top && (bounds.top < top || bounds.bottom > bottom))
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
}
