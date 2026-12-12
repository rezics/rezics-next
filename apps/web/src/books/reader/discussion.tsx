import { useLayoutEffect, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { BookCatalogueReturn } from './catalogue-navigation';
import { resolveNativeHostedBookDiscussion } from './native-discussion';
import type { HostedBookViewer } from './native-read';
import type { BookChapterAddress } from './source';

export function HostedBookDiscussion({
  address,
  origin,
  locale,
  viewer,
  isCurrent,
  navigate,
}: {
  address: BookChapterAddress;
  origin: BookCatalogueReturn;
  locale: Locale;
  viewer: HostedBookViewer;
  isCurrent: () => boolean;
  navigate: (href: string) => void;
}) {
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'unavailable'>('idle');
  useLayoutEffect(() => {
    setState('idle');
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [isCurrent, origin.subjectId, origin.cursor, locale, viewer]);

  async function open() {
    if (!isCurrent() || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState('loading');
    try {
      const result = await resolveNativeHostedBookDiscussion({
        data: { address, subjectId: origin.subjectId, cursor: origin.cursor, locale, viewer },
        signal: controller.signal,
      });
      if (controller.signal.aborted || !isCurrent()) return;
      if (result.state === 'ready') {
        setState('idle');
        navigate(result.href);
      } else setState('unavailable');
    } catch {
      if (!controller.signal.aborted && isCurrent()) setState('unavailable');
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        className="h-auto min-h-11 min-w-11 max-w-full px-2 text-start whitespace-normal wrap-anywhere sm:min-h-8 sm:min-w-8"
        title={m.subject_discussion({}, { locale })}
        disabled={state === 'loading'}
        aria-busy={state === 'loading'}
        onClick={open}
      >
        <MessageCircle aria-hidden="true" className="size-4 shrink-0" />
        <span className="book-tool-label">{m.subject_discussion({}, { locale })}</span>
      </Button>
      {state === 'unavailable' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.book_reader_navigation_unavailable({}, { locale })}
        </p>
      ) : null}
    </div>
  );
}
