import type { identifierPreview } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { ArrowUpRightIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageContent } from '../../shell/page-content';
import { subjectHref } from '../../subject/subject-href';
import { PreviewScope, usePreviews } from '../../threads/subject-boards/preview-scope';
import { SubjectCover, rowRatio } from '../subject-row';
import type { LibrarySubject } from '../reads';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';

export function ImportPageContent({
  upload,
  ...props
}: ComponentProps<typeof PageContent> & { upload?: string | null | undefined }) {
  return (
    <PreviewScope identity={upload}>
      <PageContent {...props} />
    </PreviewScope>
  );
}

/** Only catalogue IDs cross the preview boundary. A preview never selects or rewrites the command target. */
export function useCatalogueTarget(target: string | null | undefined) {
  const root = useRef<HTMLDivElement>(null);
  const [nearby, setNearby] = useState(false);
  useEffect(() => {
    if (!root.current || nearby) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNearby(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNearby(true);
          observer.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [nearby]);
  const id = target?.toLowerCase();
  const previews = usePreviews(nearby && id ? [id] : []);
  const record = previews.get(id);
  const subject: LibrarySubject | null = record
    ? {
        id: record.id,
        label: record.title,
        types: [...record.types],
        type: record.types[0] ?? '',
        cover: record.cover,
      }
    : null;
  return { root, id, record, previews, subject };
}

export function ImportTarget({
  target,
  candidate = false,
  href,
  context,
  titleFallback,
  edition,
  editionPreview,
}: {
  target: string | null | undefined;
  candidate?: boolean;
  href?: string;
  context?: string;
  titleFallback?: { loading: string; unavailable: string; peers: readonly string[] };
  edition?: string;
  editionPreview?: ReturnType<typeof identifierPreview> | undefined;
}) {
  const { root, id, record, previews, subject } = useCatalogueTarget(target);
  const preview = edition && editionPreview?.value === target ? editionPreview : undefined;
  const label = candidate ? m.library_anilist_match_matched() : m.library_import_target();
  const showReference =
    !!id && !edition && (titleFallback ? !record || record.unlabelled : record === null || previews.error(id));
  const title =
    edition ??
    record?.title ??
    (record === null
      ? (titleFallback?.unavailable ?? m.library_archive_present_title_unavailable())
      : (titleFallback?.loading ?? m.library_copy_lookup_loading()));
  return (
    <div ref={root} className="min-w-0 [overflow-wrap:anywhere]" data-import-chosen-target>
      {!target || !id ? (
        <p className="text-sm text-muted-foreground">{m.library_import_unmatched()}</p>
      ) : (
        <>
          <div
            className={cn('flex min-w-0 items-center gap-3 py-1', titleFallback && showReference && 'w-fit max-w-full')}
          >
            {record ? <SubjectCover subject={subject} ratio={rowRatio([subject])} size="xs" /> : null}
            <a
              className="flex min-w-0 flex-1 items-center gap-3 rounded-md py-1 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
              href={href ?? subjectHref({ id: target, label: edition ?? record?.title ?? '' }, getLocale()).href}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="grid min-w-0 gap-1 text-start">
                <span className="text-xs text-muted-foreground">
                  {label}
                  {record?.typeLabel ? ' · ' + record.typeLabel : null}
                </span>
                <bdi className="font-semibold">{title}</bdi>
                <span className="sr-only">
                  {context && context + ' · '}
                  {preview && preview.text + ' · '}
                  {m.books_catalogue_new_tab()}
                </span>
              </span>
              <ArrowUpRightIcon aria-hidden className="ms-auto size-4 shrink-0 text-muted-foreground" />
            </a>
            {preview && <ResourceIdentifier value={target} label={m.content_edition_id()} preview={preview} />}
            {showReference && <ResourceIdentifier value={target} label={context} peers={titleFallback?.peers} />}
          </div>
          {!edition && previews.error(id) ? (
            <Button type="button" variant="link" className="ui-control px-0" onClick={previews.retry}>
              {m.library_progress_retry()}
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
