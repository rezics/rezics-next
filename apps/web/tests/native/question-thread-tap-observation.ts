import type { Locator } from 'playwright';

export type ThreadRowActivationPhase = 'visible' | 'enabled' | 'tap' | 'focus' | 'keyboard';
export type ThreadRowActivate = (control: Locator, phase?: (state: ThreadRowActivationPhase) => void) => Promise<void>;

const reasons = {
  'element is not visible': 'not-visible',
  'element is outside of the viewport': 'outside-viewport',
  'element is not stable': 'unstable',
  'element is not enabled': 'disabled',
  'element is inert': 'inert',
  'element was detached from the DOM, retrying': 'detached',
  'element is inside a hidden frame, retrying': 'hidden-frame',
} as const;

export function describeThreadTapError(error: unknown) {
  const log = error instanceof Error ? (error as Error & { log?: unknown }).log : undefined;
  const lines = Array.isArray(log) ? log : [];
  type Reason = (typeof reasons)[keyof typeof reasons] | 'intercepted';
  const found = new Set<Reason>();
  let last: Reason | undefined;
  let resolved = false;
  let attempted = false;
  let performing = false;
  for (const value of lines) {
    if (typeof value !== 'string') continue;
    const line = value.trim().replace(/^(?:- |\d+ × )/, '');
    if (line.startsWith('locator resolved to ')) resolved = true;
    if (line === 'attempting tap action' || line === 'retrying tap action') attempted = true;
    if (line === 'performing tap action') performing = true;
    const reason = line.endsWith(' intercepts pointer events')
      ? 'intercepted'
      : Object.hasOwn(reasons, line)
        ? reasons[line as keyof typeof reasons]
        : undefined;
    if (reason) {
      found.add(reason);
      last = reason;
    }
  }
  return {
    structuredLog: Array.isArray(log),
    resolved,
    attempted,
    performing,
    reasons: [...found],
    last: last ?? null,
  };
}

type Hit =
  | 'exact-link'
  | 'row-actions'
  | 'row-byline'
  | 'row-control'
  | 'row-surface'
  | 'other-row'
  | 'shell-header'
  | 'phone-navigation'
  | 'shell-navigation'
  | 'overlay'
  | 'other-surface'
  | 'none';
type Clip = 'all' | 'partial' | 'none';

type TapGeometry = {
  originalAttached: boolean;
  rows: number;
  currentLinks: number;
  sameLink: boolean;
  sameDestination: boolean;
  visible: boolean;
  enabled: boolean;
  viewport: Clip;
  ancestorClip: Clip;
  centerHit: Hit;
  titleHit: Hit;
  width: number;
  height: number;
};

export type ThreadTapFailure = {
  phase: ThreadRowActivationPhase | 'observe';
  locatorMatches: number | null;
  playwright: ReturnType<typeof describeThreadTapError>;
  dom: { before: TapGeometry; after: TapGeometry } | null;
};

/** Install input observation without scrolling, changing the target or sending input. */
export function observeThreadRowInput(result: Locator, threadId: string, prefix: string, measure: boolean) {
  return result.evaluateHandle(
    (link, { threadId, prefix, measure }) => {
      const href = link.getAttribute('href');
      const rowSelector = `#subject-question-${CSS.escape(threadId)}`;
      const primary = '[data-content-item-link="subject-question"]';
      const control = 'a,button,summary,input,select,textarea,[role="button"]';

      const isExactLink = (hit: Element | null) => {
        if (link.contains(hit)) return true;
        const anchor = hit?.closest(primary);
        return Boolean(anchor?.closest(rowSelector) && anchor.getAttribute('href') === href);
      };
      const reportHit = (kind: 'touch' | 'click', event: Event) => {
        const hit = event.target instanceof Element ? event.target : null;
        const surface = isExactLink(hit) ? 'exact-link' : hit?.closest(control) ? 'other-control' : 'other-surface';
        console.debug(prefix + kind + '-' + surface);
      };
      const onTouch = (event: Event) => {
        if (!event.isTrusted) return;
        reportHit('touch', event);
        document.removeEventListener('touchstart', onTouch, true);
      };
      const onClick = (event: MouseEvent) => {
        if (!event.isTrusted) return;
        reportHit('click', event);
        document.removeEventListener('click', onClick, true);
      };
      const afterClick = (event: MouseEvent) => {
        if (!event.isTrusted) return;
        if (event.defaultPrevented) console.debug(prefix + 'click-canceled');
        document.removeEventListener('click', afterClick);
      };
      type Edges = { left: number; top: number; right: number; bottom: number };
      const intersect = (inner: Edges, outer: Edges, x = true, y = true): Edges => ({
        left: x ? Math.max(inner.left, outer.left) : inner.left,
        right: x ? Math.min(inner.right, outer.right) : inner.right,
        top: y ? Math.max(inner.top, outer.top) : inner.top,
        bottom: y ? Math.min(inner.bottom, outer.bottom) : inner.bottom,
      });
      const area = ({ left, right, top, bottom }: Edges) => Math.max(0, right - left) * Math.max(0, bottom - top);
      const clipState = (outer: Edges, fitted: Edges): Clip =>
        area(fitted) === 0 ? 'none' : area(outer) === area(fitted) ? 'all' : 'partial';

      const sample = (): TapGeometry => {
        const rows = document.querySelectorAll(rowSelector);
        const row = rows[0];
        const links = row ? [...row.querySelectorAll(primary)] : [];
        const current = links.find((anchor) => anchor.getAttribute('href') === href) ?? links[0] ?? link;
        const rect = current.getBoundingClientRect();
        const viewport = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
        const inViewport = intersect(rect, viewport);
        let clipped = inViewport;
        for (let parent = current.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
          const { overflowX, overflowY } = getComputedStyle(parent);
          if (overflowX === 'visible' && overflowY === 'visible') continue;
          const box = parent.getBoundingClientRect();
          const left = box.left + parent.clientLeft;
          const top = box.top + parent.clientTop;
          clipped = intersect(
            clipped,
            { left, top, right: left + parent.clientWidth, bottom: top + parent.clientHeight },
            overflowX !== 'visible',
            overflowY !== 'visible',
          );
        }
        const hitAt = (bounds: Edges): Hit => {
          if (!area(bounds)) return 'none';
          const hit = document.elementFromPoint((bounds.left + bounds.right) / 2, (bounds.top + bounds.bottom) / 2);
          if (!hit) return 'none';
          if (isExactLink(hit)) return 'exact-link';
          if (hit.closest('[data-shell-header]')) return 'shell-header';
          if (hit.closest('[data-phone-navigation]')) return 'phone-navigation';
          if (hit.closest('[data-shell-secondary-navigation],[data-shell-context-navigation]'))
            return 'shell-navigation';
          if (hit.closest('dialog,[role="dialog"],[role="menu"]')) return 'overlay';
          if (row?.contains(hit)) {
            if (hit.closest('[data-content-item-slot="actions"]')) return 'row-actions';
            if (hit.closest('[data-content-item-slot="metadata"]')) return 'row-byline';
            return hit.closest(control) ? 'row-control' : 'row-surface';
          }
          return hit.closest('[data-feed-kind="question"]') ? 'other-row' : 'other-surface';
        };
        const title = row?.querySelector('[data-content-item-slot="title"]');
        return {
          originalAttached: link.isConnected,
          rows: rows.length,
          currentLinks: links.length,
          sameLink: current === link,
          sameDestination: current.getAttribute('href') === href,
          visible: Boolean(area(rect)) && current.checkVisibility({ visibilityProperty: true }),
          enabled: !current.closest(':disabled,[aria-disabled="true"],[inert]'),
          viewport: clipState(rect, inViewport),
          ancestorClip: clipState(inViewport, clipped),
          centerHit: hitAt(inViewport),
          titleHit: title ? hitAt(intersect(title.getBoundingClientRect(), viewport)) : 'none',
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      };
      const before = measure ? sample() : undefined;
      document.addEventListener('touchstart', onTouch, { capture: true, passive: true });
      document.addEventListener('click', onClick, true);
      document.addEventListener('click', afterClick);
      return {
        finish(capture: boolean) {
          document.removeEventListener('touchstart', onTouch, true);
          document.removeEventListener('click', onClick, true);
          document.removeEventListener('click', afterClick);
          return capture && before ? { before, after: sample() } : undefined;
        },
      };
    },
    { threadId, prefix, measure },
  );
}
