import { useLayoutEffect, useRef, useState } from 'react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';

/** A long seller title can fit in full after a panel closes or the row widens. */
export function FullOfferTitle({ title, locale = getLocale() }: { title: string; locale?: Locale }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [clipped, setClipped] = useState(true);
  useLayoutEffect(() => {
    const disclosure = ref.current;
    const heading = disclosure?.closest('li')?.querySelector<HTMLElement>('[data-content-item-slot="title"]');
    if (!disclosure || !heading || typeof ResizeObserver !== 'function') return;
    const measure = () => {
      if (!heading.clientWidth || disclosure.open) return;
      setClipped(heading.scrollHeight - heading.clientHeight > parseFloat(getComputedStyle(heading).lineHeight) / 2);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(heading);
    disclosure.addEventListener('toggle', measure);
    measure();
    return () => {
      observer.disconnect();
      disclosure.removeEventListener('toggle', measure);
    };
  }, [title]);
  return (
    <details ref={ref} hidden={!clipped} className="min-w-0 w-full">
      <NativeDisclosureSummary className="ui-control cursor-pointer content-center text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
        {m.commerce_full_title({}, { locale })}
      </NativeDisclosureSummary>
      <p className="break-words py-2 text-sm [overflow-wrap:anywhere]">{title}</p>
    </details>
  );
}
