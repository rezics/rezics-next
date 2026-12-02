import { NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

/** Shows an admitted excerpt or rich body with one native disclosure and a stable keyboard target. */
export function ContentPreviewDisclosure({
  preview,
  children,
  locale,
}: {
  preview?: ReactNode;
  children: ReactNode;
  locale: string;
}) {
  const options = { locale: locale as Locale };
  return (
    <NativeTextDisclosure
      data-slot="content-preview-disclosure"
      preview={preview}
      moreLabel={m.subject_summary_expand({}, options)}
      lessLabel={m.subject_summary_collapse({}, options)}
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

/** Expands only the supplied text. A row's title remains the destination for the full post. */
export function TextContentPreview({ text, locale, className }: { text: string; locale: string; className: string }) {
  const end = teaserEnd(text);
  const paragraph = (value: string) => (
    <p className={className} data-feed-card-preview>
      <bdi>{value}</bdi>
    </p>
  );
  if (end === text.length) return paragraph(text);
  return (
    <ContentPreviewDisclosure locale={locale} preview={end > 0 ? paragraph(`${text.slice(0, end).trimEnd()}…`) : null}>
      {paragraph(text)}
    </ContentPreviewDisclosure>
  );
}
