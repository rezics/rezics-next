import { useEffect, useRef, useState } from 'react';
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
    return (await position.revealQuotation(address.documentPosition.blockId, address.quotation, controls)).state;
  return position.reveal(address.documentPosition, controls, { focus: true }) ? 'opened' : 'unavailable';
}

/** Consume one admitted return, independent of whether either bookmark list is open or available. */
export function PassageDestination({
  position,
  locale,
  isCurrent,
  take,
}: {
  position: ReaderPassagePosition;
  locale: Locale;
  isCurrent: () => boolean;
  take: () => DevicePassageAddress | undefined;
}) {
  const status = useRef<HTMLSpanElement>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!isCurrent()) return;
      const address = take();
      if (!address) return;
      void revealPassage(position, address, status.current).then((state) => {
        if (state !== 'retired' && isCurrent()) setMissing(state === 'unavailable');
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [isCurrent, position, take]);

  return (
    <span ref={status} role="status" className="text-sm text-muted-foreground empty:hidden">
      {missing ? m.book_reader_bookmarks_position_unavailable({}, { locale }) : null}
    </span>
  );
}
