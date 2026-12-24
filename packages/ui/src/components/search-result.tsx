import type { ReactNode } from 'react';
import type { ResourcePreviewData } from './resource-preview.tsx';
import { ContentItemHeading, ContentItemTitleLink } from './content-item.tsx';
import { ListRow, ListRowControl } from './list-row.tsx';

export type SearchResultRowProps = {
  as?: 'li' | 'div';
  title: ReactNode;
  href: string;
  titleLang?: string | undefined;
  linkPreview?: ResourcePreviewData | undefined;
  titleLabel?: string | undefined;
  visual?: ReactNode;
  titleContext?: ReactNode;
  matchEvidence?: ReactNode;
  metadata?: ReactNode;
  preview?: ReactNode;
  trailing?: ReactNode;
  forceOverlay?: boolean;
};

/** A search result with one primary destination and independent metadata and trailing controls. */
export function SearchResultRow({
  as = 'li',
  title,
  href,
  titleLang,
  linkPreview,
  titleLabel,
  visual,
  titleContext,
  matchEvidence,
  metadata,
  preview,
  trailing,
  forceOverlay = false,
}: SearchResultRowProps) {
  // Keep short prefixes on the first line of titles containing a long, unbroken identifier.
  const readableTitle =
    typeof title === 'string' && /\S{24}/u.test(title)
      ? title.split(/(\S{24,})/u).map((part, index) =>
          index % 2 ? (
            <span key={index} className="break-all">
              {part}
            </span>
          ) : (
            part
          ),
        )
      : title;
  return (
    <ListRow as={as} forceOverlay={forceOverlay} className="flex min-w-0 items-start gap-3 py-3 sm:gap-4 sm:py-4">
      {visual == null ? null : (
        <div data-content-item-slot="visual" className="shrink-0 [&_button]:relative [&_button]:z-10">
          {visual}
        </div>
      )}
      <div
        data-slot="item-content"
        className="min-w-0 flex-1 sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-x-4"
      >
        <div className="min-w-0 wrap-anywhere">
          {titleContext}
          <ContentItemHeading
            lang={titleLang}
            dir="auto"
            data-slot="member-list-row-title"
            className="text-[17px] leading-snug font-semibold sm:text-lg md:text-xl"
          >
            <ContentItemTitleLink
              href={href}
              linkPreview={linkPreview}
              aria-label={titleLabel}
              lang={titleLang}
              data-slot="list-row-link"
              className="block after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
            >
              <span className="block text-balance wrap-anywhere">{readableTitle}</span>
            </ContentItemTitleLink>
          </ContentItemHeading>
          {matchEvidence}
          {metadata == null ? null : (
            <ListRowControl
              data-content-item-slot="metadata"
              className="mt-1 flex min-w-0 flex-col gap-1 text-sm text-muted-foreground"
            >
              {metadata}
            </ListRowControl>
          )}
          {preview == null ? null : (
            <div data-content-item-slot="preview" className="mt-1.5 min-w-0 text-sm leading-relaxed">
              {preview}
            </div>
          )}
        </div>
        {trailing == null ? null : (
          <ListRowControl
            data-content-item-slot="trailing"
            className="mt-3 min-w-0 max-w-48 sm:col-start-2 sm:row-start-1 sm:mt-0 sm:text-right"
          >
            {trailing}
          </ListRowControl>
        )}
      </div>
    </ListRow>
  );
}
