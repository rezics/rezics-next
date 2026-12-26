import { NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { Suspense, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

/** Shows an admitted excerpt or rich body with one native disclosure and a stable keyboard target. */
export function ContentPreviewDisclosure({
  preview,
  children,
  locale,
  onOpenChange,
}: {
  preview?: ReactNode;
  children: ReactNode;
  locale: string;
  onOpenChange?: ((open: boolean) => void) | undefined;
}) {
  const options = { locale: locale as Locale };
  return (
    <NativeTextDisclosure
      data-slot="content-preview-disclosure"
      preview={preview}
      onOpenChange={onOpenChange}
      moreLabel={m.disclosure_show_more({}, options)}
      lessLabel={m.disclosure_show_less({}, options)}
    >
      {children}
    </NativeTextDisclosure>
  );
}

const teaserLimit = 140;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function teaserEnd(text: string) {
  let end = 0;
  let lineBreaks = 0;
  for (const { index, segment } of graphemes.segment(text)) {
    const next = index + segment.length;
    if (next > teaserLimit || (segment.includes('\n') && ++lineBreaks === 3)) break;
    end = next;
  }
  return end;
}

/** A selected rich body is opened only on demand and retired when the reader closes it. */
export function TextContentPreview({
  text,
  locale,
  className,
  language,
  expanded,
}: {
  text: string;
  locale: string;
  className: string;
  language?: string | undefined;
  expanded?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const end = teaserEnd(text);
  const paragraph = (value: string) => (
    <p className={className} data-feed-card-preview lang={language}>
      <bdi>{value}</bdi>
    </p>
  );
  if (!expanded && end === text.length) return paragraph(text);
  const preview = end > 0 ? paragraph(`${text.slice(0, end).trimEnd()}${end < text.length ? '…' : ''}`) : null;
  return (
    <ContentPreviewDisclosure locale={locale} preview={preview} onOpenChange={expanded ? setOpen : undefined}>
      {expanded ? open && <Suspense fallback={preview}>{expanded}</Suspense> : paragraph(text)}
    </ContentPreviewDisclosure>
  );
}
