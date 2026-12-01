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
    <div className="group/content-preview min-w-0" data-slot="content-preview-disclosure">
      {preview ? <div className="group-has-[>details[open]]/content-preview:hidden">{preview}</div> : null}
      <details className="group/body mt-1">
        <summary className="flex w-fit max-w-full cursor-pointer items-center rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11">
          <span className="group-open/body:hidden">{m.subject_summary_expand({}, options)}</span>
          <span className="hidden group-open/body:inline">{m.subject_summary_collapse({}, options)}</span>
        </summary>
        <div className="mt-2 min-w-0">{children}</div>
      </details>
    </div>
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
