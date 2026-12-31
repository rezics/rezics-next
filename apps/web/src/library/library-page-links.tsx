import { useLayoutEffect, useRef } from 'react';
import { VisitedPageNavigation, type PageActivation } from '../search/visited-page-navigation';
import type { PageMove, PageTrail } from '../search/visited-pages';

/** Only an actual keyboard activation of the current address may transfer focus to a new heading. */
export function LibraryPageLinks({
  current,
  offered,
  section,
  trail,
  busy,
  locale,
  href,
  onMove,
}: {
  current: string | undefined;
  offered: string | null | undefined;
  section: string;
  trail?: PageTrail | undefined;
  busy: boolean;
  locale: string;
  href: (target: string | undefined) => string;
  onMove?: ((activation: PageActivation, target: string | undefined, move: PageMove) => void | false) | undefined;
}) {
  const intent = useRef<{ element: HTMLAnchorElement; href: string | null } | null>(null);
  const signature = JSON.stringify([current, offered, trail]);
  useLayoutEffect(() => {
    intent.current = null;
  }, [busy, signature]);
  if (!current && !offered) return null;
  return (
    <div
      onKeyDownCapture={(event) => {
        const link = (event.target as HTMLElement).closest('a');
        intent.current =
          link &&
          event.key === 'Enter' &&
          !event.repeat &&
          !event.defaultPrevented &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          !busy
            ? { element: link, href: link.getAttribute('href') }
            : null;
      }}
      onPointerDownCapture={() => {
        intent.current = null;
      }}
      onBlurCapture={() => {
        intent.current = null;
      }}
      onAuxClickCapture={(event) => {
        intent.current = null;
        if (busy) event.preventDefault();
      }}
      onClickCapture={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      <VisitedPageNavigation
        section={section}
        current={current}
        offered={offered}
        trail={trail}
        busy={busy}
        locale={locale}
        href={href}
        onMove={(activation, target, move) => {
          const enter = intent.current;
          intent.current = null;
          if (!onMove) return false;
          const { trigger, keyboard } = activation;
          const restore =
            keyboard &&
            (trigger.tagName === 'BUTTON' ||
              (enter?.element === trigger &&
                enter.href === activation.href &&
                trigger.ownerDocument.activeElement === trigger));
          return onMove({ ...activation, keyboard: restore }, target, move);
        }}
      />
    </div>
  );
}
