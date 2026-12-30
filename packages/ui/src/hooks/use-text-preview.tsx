import { useLayoutEffect, useState, type RefObject } from 'react';
import { readingBoundary } from '../utils';

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function overflowMark(prefix: string) {
  return prefix.endsWith('…') || prefix.endsWith('...') ? '' : '…';
}

type Preview = {
  text: string;
  language?: string | undefined;
  more: string;
  labelClass: string;
  lines: number | ((width: number) => number);
  continued: boolean;
};

/** Measure the text and its inline action together in the actual typeface and writing direction. */
function fitOpening(host: HTMLElement, { text, language, more, labelClass, lines, continued }: Preview) {
  const sample = host.ownerDocument.createElement('div');
  sample.className = 'pointer-events-none invisible absolute inset-x-0 top-0 max-w-(--excerpt-width)';
  sample.setAttribute('aria-hidden', 'true');
  const copy = sample.appendChild(host.ownerDocument.createElement('bdi'));
  if (language) copy.lang = language;
  copy.textContent = text;
  host.append(sample);
  try {
    const count = typeof lines === 'number' ? lines : lines(host.clientWidth);
    const limit = count * parseFloat(getComputedStyle(host).lineHeight) + 1;
    const fits = () => sample.offsetHeight <= limit;
    if (!continued && fits()) return text.length;
    const suffix = sample.appendChild(host.ownerDocument.createElement('span'));
    suffix.className = labelClass;
    suffix.textContent = more;
    // Probe whole graphemes without building an array of every boundary in a long passage.
    const segments = graphemes.segment(text);
    let start = 0;
    let end = text.length;
    while (start < end) {
      const { index, segment } = segments.containing(Math.floor((start + end) / 2))!;
      const next = index + segment.length;
      const prefix = text.slice(0, next).trimEnd();
      copy.textContent = prefix + overflowMark(prefix);
      if (fits()) start = next;
      else end = index;
    }
    return readingBoundary(text, start);
  } finally {
    sample.remove();
  }
}

/** Return the last visible text offset. Opening and closing only change height. */
export function useTextPreview(
  host: RefObject<HTMLElement | null>,
  { text, language, more, labelClass, lines, continued }: Preview,
) {
  const [end, setEnd] = useState<number>();
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    let width = 0;
    let frame = 0;
    const measure = () => {
      width = element.clientWidth;
      if (width) setEnd(fitOpening(element, { text, language, more, labelClass, lines, continued }));
    };
    measure();
    const fonts = element.ownerDocument.fonts;
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            if (width !== element.clientWidth) frame = requestAnimationFrame(measure);
          });
    observer?.observe(element);
    fonts?.addEventListener('loadingdone', measure);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      fonts?.removeEventListener('loadingdone', measure);
    };
  }, [host, text, language, more, labelClass, lines, continued]);
  return end;
}
