import { useRef, useLayoutEffect, useState, type ReactNode } from 'react';
import { cn } from '@rezics/ui/utils';
import { NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { m } from '../../paraglide/messages.js';

type Excerpt = { text: string; complete: boolean };

/** Stop at a grapheme boundary within 420 code units and before the third paragraph. */
function descriptionExcerpt(text: string): Excerpt {
  let end = 0;
  for (const { segment, index } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    if (index + segment.length > 420) break;
    end = index + segment.length;
  }
  const prefix = text.slice(0, end);
  const paragraphs = prefix.matchAll(/(?:\r?\n|\r(?!\n))[\t ]*(?:\r?\n|\r(?!\n))(?:[\t ]*(?:\r?\n|\r(?!\n)))*/g);
  paragraphs.next();
  const third = paragraphs.next().value;
  if (third) end = third.index;
  const complete = end === text.length;
  return { text: complete ? text : text.slice(0, end).trimEnd(), complete };
}

/** Native disclosure hides the excerpt when open and keeps one intact body available without JavaScript. */
export function SubjectPassage({
  excerpt,
  biography = false,
  book = false,
  language,
  locale,
  children,
  open,
  onOpenChange,
}: {
  excerpt: Excerpt;
  biography?: boolean;
  book?: boolean;
  language: string | undefined;
  locale: string;
  children: ReactNode;
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
}) {
  const lines = biography ? 3 : 5;
  const preview = useRef<HTMLParagraphElement>(null);
  const [clipped, setClipped] = useState(false);
  const fits = book && excerpt.complete && !clipped;
  useLayoutEffect(() => {
    const element = preview.current;
    if (!book || !element || !excerpt.complete) return;
    // The server sends short plain text once. Only introduce a disclosure if the actual lines overflow.
    const measure = () => {
      if (!element.clientWidth) return;
      const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
      if (!(lineHeight > 0)) return;
      // Only offer to expand if some words would be missing from the compact preview.
      // Keep the original paragraph breaks when the whole passage fits.
      if (fits) element.style.whiteSpace = 'normal';
      const overflow = element.scrollHeight > lines * lineHeight + 1;
      if (fits) element.style.removeProperty('white-space');
      setClipped(overflow);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    // Changing the disclosure replaces the observed paragraph. Defer that work until
    // the browser has finished delivering the current resize notifications.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [book, lines, excerpt.text, excerpt.complete, fits]);
  if (excerpt.complete && (!book || !excerpt.text)) return children;
  const previewText = excerpt.text ? (
    <p
      ref={preview}
      lang={language}
      dir="auto"
      className={cn(
        'leading-7 wrap-anywhere',
        // A blank paragraph separator must not become the entire last line of a clamped preview.
        (!book || fits) && 'whitespace-pre-wrap',
        !book && 'text-pretty',
        book && !fits && (biography ? 'line-clamp-3' : 'line-clamp-5'),
        book && !fits && '[mask-image:linear-gradient(to_bottom,black_calc(100%-1.6rem),transparent)]',
      )}
    >
      {excerpt.text}
      {!book && '…'}
    </p>
  ) : null;
  if (fits) return previewText;
  const options = { locale: locale as never };
  return (
    <NativeTextDisclosure
      data-slot="summary-disclosure"
      className={cn(
        book && [
          '[&>details[open]]:flex [&>details[open]]:flex-col [&>details[open]>div]:mt-0',
          '[&>details[open]>summary]:order-last [&>details[open]>summary]:mt-2',
        ],
      )}
      open={open}
      onOpenChange={onOpenChange}
      moreLabel={
        biography
          ? m.disclosure_more({}, options)
          : book
            ? m.disclosure_show_more({}, options)
            : m.subject_summary_expand({}, options)
      }
      lessLabel={
        biography
          ? m.disclosure_less({}, options)
          : book
            ? m.disclosure_show_less({}, options)
            : m.subject_summary_collapse({}, options)
      }
      preview={previewText}
    >
      {children}
    </NativeTextDisclosure>
  );
}

export function DescriptionPassage({
  book = false,
  text,
  language,
  locale,
}: {
  book?: boolean;
  text: string;
  language: string | undefined;
  locale: string;
}) {
  return (
    <SubjectPassage book={book} excerpt={descriptionExcerpt(text)} language={language} locale={locale}>
      <p lang={language} dir="auto" className="text-pretty leading-7 whitespace-pre-wrap [overflow-wrap:anywhere]">
        {text}
      </p>
    </SubjectPassage>
  );
}
