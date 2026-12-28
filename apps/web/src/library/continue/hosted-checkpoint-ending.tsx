import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ShellPathLink } from '../../shell/path-link';
import { csrfHeaders } from '../../session/browser-state';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { HostedCheckpointComparison, type CheckChapter } from './hosted-checkpoint-comparison';
import { checkLibraryHostedChapter } from './hosted-checkpoint-read';

type Props = {
  subjectId: string;
  revision: string;
  language: string | undefined;
  viewer: string;
  locale: Locale;
  isCurrent: () => boolean;
  refresh: () => void;
  returnToList: (() => void) | undefined;
  navigate: ((href: string, keyboard?: boolean) => void) | undefined;
};

/** The checkpoint owner supplies a revision only for this exact, admitted chapter. */
export function SavedChapterEnding({
  subjectId,
  revision,
  language,
  viewer,
  locale,
  isCurrent,
  refresh,
  returnToList,
  navigate,
}: Props) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const item = useMemo(
    () => ({ subjectId, revision, ...(language && { bodyLanguage: language }) }),
    [subjectId, revision, language],
  );
  const check = useCallback<CheckChapter>(
    async ({ subjectId, revision }, signal) => {
      if (!isCurrent()) return { state: 'stale' };
      const result = await checkLibraryHostedChapter({
        data: { subjectId, revision, viewer, locale },
        headers: csrfHeaders(),
        signal,
      });
      return isCurrent() ? result : { state: 'stale' };
    },
    [viewer, locale, isCurrent],
  );
  useLayoutEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('pagehide', close);
    const element = panel.current!;
    const observer = new ResizeObserver(() => {
      if (isCurrent() && document.activeElement === trigger.current)
        element.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.removeEventListener('pagehide', close);
    };
  }, [open, isCurrent]);
  return (
    <div
      ref={panel}
      onKeyDown={(event) => {
        if (
          open &&
          event.key === 'Escape' &&
          !event.defaultPrevented &&
          event.currentTarget.contains(event.target as Node)
        ) {
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
      className="grid min-w-0 justify-items-start gap-1 scroll-mb-[calc(3rem+env(safe-area-inset-bottom))] text-sm wrap-anywhere"
    >
      <div className="flex flex-wrap items-center gap-x-4">
        <Button
          ref={trigger}
          variant="outline"
          size="sm"
          className="ui-control-sm whitespace-normal"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            if (isCurrent()) setOpen(!open);
          }}
        >
          {m.library_serial_check({}, { locale })}
          <ChevronDown aria-hidden className={open ? 'rotate-180' : ''} />
        </Button>
        <ShellPathLink
          path="/library/continue"
          hash="library-hosted-books"
          onClick={(event) => {
            if (!isCurrent()) return event.preventDefault();
            if (
              returnToList &&
              !event.defaultPrevented &&
              event.button === 0 &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.shiftKey &&
              !event.altKey
            ) {
              event.preventDefault();
              returnToList();
            }
          }}
          className="ui-control-sm inline-flex items-center rounded-sm text-destination underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          href={`/${locale}/library/continue#library-hosted-books`}
        >
          {m.library_hosted_title({}, { locale })}
        </ShellPathLink>
      </div>
      <div id={id} aria-live="polite" className="grid min-w-0 w-full justify-items-start gap-1 empty:hidden">
        {open && (
          <HostedCheckpointComparison
            item={item}
            check={check}
            locale={locale}
            focusTrigger={() => trigger.current?.focus()}
            refresh={() => {
              if (isCurrent()) refresh();
            }}
            openChapter={(event) => {
              if (!isCurrent()) return event.preventDefault();
              if (
                !navigate ||
                event.defaultPrevented ||
                event.button !== 0 ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              const href = event.currentTarget.getAttribute('href');
              if (!href?.startsWith(`/${locale}/books/`)) return;
              event.preventDefault();
              navigate(href, event.detail === 0);
            }}
          />
        )}
      </div>
    </div>
  );
}
