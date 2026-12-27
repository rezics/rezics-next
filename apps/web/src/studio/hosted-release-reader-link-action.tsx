import { ShareOpening } from './manuscript-opening-share';
import { useSyncExternalStore } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { identityPeers } from '@rezics/ui/short-identifier';
import { bodySearch, hostedBookHref } from '../books/reader/address';
import { sameBookDocument, type BookDocument, type PublicationRecord } from './contract';
import { hostedBookDocument, hostedChapterFor, sameHostedSource, sameHostedTarget } from './hosted-contract';
import type { PublicationPointState } from './hosted-publication-point';
import { HostedBookReaderLink } from '../books/reader/link';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import {
  publishedChapterEntries,
  type HostedReleaseReaderAddress,
  type HostedReleaseReaderBinding,
} from './hosted-release-reader-link';
import { PublicationIndexStatus } from './publication-index-status';

type Point = Extract<PublicationPointState, { kind: 'active' }>;
type Chapter = PublicationRecord['entries'][number];

/** A point receipt pins the reviewed occurrence even when it is beyond the current outline page. */
function pointChapter(address: HostedReleaseReaderAddress, point: Point): Chapter | undefined {
  const { receipt, intent, chapter, replacement, observation } = point;
  if (
    point.phase !== 'acknowledged' ||
    point.readbackError ||
    receipt?.catalogueId !== address.catalogueId ||
    receipt.revisionId !== address.releaseRevisionId ||
    intent?.request.catalogueId !== address.catalogueId ||
    chapter?.item.kind !== 'chapter'
  )
    return;
  const { kind, body } = intent.request;
  if (
    chapter.observation !== observation ||
    chapter.revisionId !== body.expectedRevisionId ||
    chapter.item.occurrenceId !== body.occurrenceId ||
    !hostedChapterFor(address.catalogueId, body.target) ||
    !sameHostedTarget(chapter.item.target, body.target)
  )
    return;
  // A correction keeps the public title but commits the reviewed draft target and its language namespace.
  let title = chapter.item.title;
  if (kind === 'replace') {
    if (
      replacement?.item.kind !== 'chapter' ||
      replacement.observation !== observation ||
      replacement.revisionId !== body.expectedPublicationId ||
      replacement.item.occurrenceId !== body.occurrenceId ||
      !sameHostedSource(replacement.item.target, body.target)
    )
      return;
    title = replacement.item.title;
  }
  return {
    occurrenceId: body.occurrenceId,
    title,
    document: hostedBookDocument(body.target),
    ...(chapter.item.selectedLanguage ? { bodyLanguage: chapter.item.selectedLanguage } : {}),
  };
}

function manifestChapter(
  entries: PublicationRecord['entries'],
  selected: BookDocument | undefined,
  occurrenceId: string | undefined,
): Chapter | undefined {
  const matches = entries.filter(
    (entry) =>
      (occurrenceId === undefined || entry.occurrenceId === occurrenceId) &&
      (!selected || sameBookDocument(entry.document, selected)),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/** The destination always performs ordinary reader admission; this action conveys only exact coordinates. */
export function HostedReleaseReaderLink({
  binding,
  publication,
  selected,
  selectedOccurrenceId,
  receipt,
  openingInWorkspace,
  point,
  locale = getLocale(),
}: {
  binding: HostedReleaseReaderBinding;
  publication?: PublicationRecord | null;
  selected?: BookDocument | undefined;
  selectedOccurrenceId?: string | undefined;
  receipt?: boolean;
  /** The full Book keeps this command beside Book opening, including while the receipt is visible. */
  openingInWorkspace?: boolean;
  point?: Point;
  locale?: Locale;
}) {
  const address = useSyncExternalStore(binding.subscribe, binding.snapshot, binding.snapshot);
  const entries = address ? publishedChapterEntries(address.catalogueId, address.releaseRevisionId, publication) : [];
  if (!address || (receipt && !entries.length))
    return receipt && publication?.entries.length ? (
      <ol className="max-w-prose list-decimal ps-5 wrap-anywhere">
        {publication.entries.map((entry) => (
          <li key={entry.occurrenceId}>{entry.title}</li>
        ))}
      </ol>
    ) : null;
  const namesakes = receipt
    ? identityPeers(
        entries,
        (entry) => entry.occurrenceId ?? '',
        (entry) => [entry.title],
      )
    : undefined;
  const chapter = receipt
    ? null
    : point
      ? pointChapter(address, point)
      : manifestChapter(entries, selected, selectedOccurrenceId);
  const readChapter = chapter ? <ReaderChapter chapter={chapter} address={address} locale={locale} /> : null;
  return (
    <div className="studio-stack">
      <div className="studio-action-row">
        {point ? readChapter : null}
        {address.openingRevisionId && !openingInWorkspace ? (
          <ShareOpening
            catalogueId={address.catalogueId}
            openingRevisionId={address.openingRevisionId}
            hasRelease
            current={() => binding.snapshot() === address}
            locale={locale}
          />
        ) : null}
        <HostedBookReaderLink {...address} locale={locale} target="_blank">
          {m.studio_hosted_view_published_book({}, { locale })}
          <span className="sr-only"> — {m.books_catalogue_new_tab({}, { locale })}</span>
        </HostedBookReaderLink>
        {point ? null : readChapter}
      </div>
      {receipt && entries.length > 0 ? (
        <ol className="max-w-prose list-decimal ps-5 wrap-anywhere">
          {entries.map((entry, index) => (
            <li key={entry.occurrenceId}>
              <ReaderChapter
                chapter={entry}
                address={address}
                locale={locale}
                row
                position={entry.occurrenceId && namesakes?.has(entry.occurrenceId) ? index + 1 : undefined}
              />
            </li>
          ))}
        </ol>
      ) : null}
      {!address.openingRevisionId && <PublicationIndexStatus locale={locale} />}
    </div>
  );
}

export function ReaderChapter({
  chapter,
  address,
  locale,
  row,
  position,
}: {
  chapter: Chapter;
  row?: boolean;
  position?: number | undefined;
  address: HostedReleaseReaderAddress;
  locale: Locale;
}) {
  if (!chapter.occurrenceId) return null;
  return (
    <a
      className={
        row
          ? 'inline-flex min-h-11 items-center text-start font-medium underline underline-offset-4'
          : buttonVariants({
              variant: 'outline',
              className: 'ui-control h-auto max-w-full py-2 text-start whitespace-normal wrap-anywhere',
            })
      }
      href={hostedBookHref(address.catalogueId, locale, {
        release: address.releaseRevisionId,
        occurrence: chapter.occurrenceId,
        view: 'chapter',
        ...(chapter.bodyLanguage ? { bodyLanguage: chapter.bodyLanguage } : {}),
        ...bodySearch(chapter.document),
      })}
      target="_blank"
      rel="noopener"
    >
      {position && <span className="sr-only">{position.toLocaleString(locale)}. </span>}
      {m.rw_studio_read_chapter({ title: chapter.title }, { locale })}
      <span className="sr-only"> — {m.books_catalogue_new_tab({}, { locale })}</span>
    </a>
  );
}
