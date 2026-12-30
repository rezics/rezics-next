import { CheckpointGroup } from './checkpoint-group';
import { useContext, useEffect, useRef, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { createPortal, flushSync } from 'react-dom';
import { Button } from '@rezics/ui/shadcn/button';
import type { PassageOrigin } from './passage-reopen';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { ReaderPassagePosition } from './checkpoint-position';
import type { DevicePassageAddress } from './device-passage-bookmarks';

export async function revealPassage(
  position: ReaderPassagePosition,
  address: DevicePassageAddress,
  controls: HTMLElement | null,
) {
  if (address.quotation)
    return (await position.revealQuotation(address.documentPosition.blockId, address.quotation, controls, true)).state;
  return position.reveal(address.documentPosition, controls, { focus: true }) ? 'opened' : 'unavailable';
}

/** Consume one admitted return, independent of whether either bookmark list is open or available. */
export function PassageDestination({
  position,
  locale,
  isCurrent,
  take,
  returnTo,
  title,
}: {
  position: ReaderPassagePosition;
  locale: Locale;
  isCurrent: () => boolean;
  take: (back: (origin: PassageOrigin) => void) => DevicePassageAddress | 'unavailable' | undefined;
  title: string;
  returnTo: (origin: PassageOrigin) => void;
}) {
  const destination = useContext(CheckpointGroup)?.destination;
  const status = useRef<HTMLSpanElement>(null);
  const [origin, setOrigin] = useState<PassageOrigin>();
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!isCurrent()) return;
      // Measure only after the return control has taken its place in the sticky reading bar.
      const address = take((from) => flushSync(() => setOrigin(from)));
      if (!address) return;
      if (address === 'unavailable') return setMissing(true);
      void revealPassage(position, address, status.current).then((state) => {
        if (state !== 'retired' && isCurrent()) setMissing(state === 'unavailable');
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [isCurrent, position, take]);

  const notice = (
    <>
      {origin && (
        <div
          data-slot="passage-return"
          className="order-last flex min-w-0 basis-full items-center justify-between gap-2 border-t border-border/60 px-2 text-sm"
        >
          <bdi className="min-w-0 truncate font-medium text-foreground" title={title}>
            {title}
          </bdi>
          <Button
            size="sm"
            variant="link"
            className="ui-control-sm gap-1 px-1"
            onClick={() => {
              if (isCurrent()) returnTo(origin);
            }}
          >
            <Undo2 aria-hidden="true" className="size-4" />
            {m.post_sections_return({}, { locale })}
          </Button>
        </div>
      )}
      <span ref={status} role="status" className="text-sm text-muted-foreground empty:hidden">
        {missing ? m.book_reader_bookmarks_position_unavailable({}, { locale }) : null}
      </span>
    </>
  );
  // A passage opens with the bookmarks panel closed. Keep Return on the reading bar.
  return destination ? createPortal(notice, destination) : notice;
}
