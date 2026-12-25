import { cn } from '@rezics/ui/utils';
import { useEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { pageText } from '../features/pages/shared';
import { collectionSharedMemberAddress } from '../subject/collection-return';
import { subjectHref } from '../subject/subject-href';
import { libraryTitleValue } from './title';
import { CollectionMemberDetails as CollectionSubjectDetails } from './collection-member-row';
import {
  collectionComparisonFacts,
  collectionComparisonHref,
  type CollectionComparisonDefinitions,
} from './collection-comparison/model';
import type { CollectionListPresentations } from './collection-presentation';
import type { CollectionPositionScope } from './collection-public-reading/position';
import type { CollectionMember } from './reads';

export type CollectionReadMember = {
  id?: string;
  subjectId?: string;
  viewerRowKey?: string;
  subject: CollectionMember['subject'];
  facts?: CollectionMember['facts'];
  note?: string | null;
};

export type CollectionMemberShare = {
  pageHref: string;
  copy: (href: string) => Promise<void>;
};

export function collectionPositionScopeMessage(scope: CollectionPositionScope): string {
  switch (scope) {
    case 'first':
      return m.library_collection_position_first();
    case 'continued':
      return m.library_collection_position_continued();
    case 'filtered-first':
      return m.library_collection_position_filtered_first();
    case 'filtered-continued':
      return m.library_collection_position_filtered_continued();
  }
}

/** A short, supplied summary. Reference destinations and complete evidence live in the opened detail. */
export function CollectionMemberSummary({
  member,
  showType = true,
  listPresentations,
  comparisonDefinitions,
  showNote = true,
}: {
  member: CollectionReadMember;
  showType?: boolean;
  listPresentations?: CollectionListPresentations | undefined;
  comparisonDefinitions?: CollectionComparisonDefinitions | undefined;
  showNote?: boolean;
}) {
  if (!member.subject) return null;
  const facts = collectionComparisonFacts(member, listPresentations, comparisonDefinitions, getLocale());
  const note = showNote && member.note?.trim() ? member.note : null;
  const type = showType && member.subject.typeLabel;
  if (!type && !facts.length && !note) return null;
  return (
    <div className="min-w-0 space-y-1.5 text-sm leading-relaxed text-muted-foreground">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        {type ? (
          <p data-collection-type-state="available" className="font-medium not-last:border-e not-last:pe-2">
            {type}
          </p>
        ) : null}
        {facts.length ? (
          <div data-slot="member-list-row-facts" data-context-state="supplied">
            <p className="line-clamp-2 [overflow-wrap:anywhere]">
              {facts.slice(0, 2).map((fact, index) => (
                <span key={`${fact.property}:${index}`} lang={fact.lang}>
                  {index ? ' · ' : ''}
                  {fact.text}
                </span>
              ))}
            </p>
          </div>
        ) : null}
      </div>
      {note ? (
        <p
          data-collection-note-available
          className="line-clamp-3 sm:line-clamp-2 border-s-2 ps-2 whitespace-normal text-foreground wrap-anywhere"
        >
          <span className="sr-only">{m.collection_reading_note()} </span>
          {note}
        </p>
      ) : null}
    </div>
  );
}

export function CollectionMemberNote({ note, heading: Heading = 'h4' }: { note: string; heading?: 'h3' | 'h4' }) {
  return (
    <section className="min-w-0 max-w-prose space-y-1 border-s-2 ps-3">
      <Heading className="text-sm font-medium text-muted-foreground">{m.collection_reading_note()}</Heading>
      <p
        data-slot="collection-member-note"
        className="min-w-0 max-w-full whitespace-pre-wrap text-base leading-relaxed text-foreground [overflow-wrap:anywhere]"
      >
        {note}
      </p>
    </section>
  );
}

/** Only navigation carries the reader's Collection address, filters and occurrence. */
function copyCollectionReference(id: string, label: string, locale: string) {
  const target = subjectHref({ id, label }, locale);
  return navigator.clipboard.writeText(new URL(target.href, window.location.origin).href);
}

export function copyCollectionMemberReference({ subject }: CollectionReadMember) {
  if (!subject) return;
  const locale = getLocale();
  return copyCollectionReference(subject.id, pageText(libraryTitleValue(subject.label), locale).text, locale);
}

/** Clipboard is an external boundary: denied/unavailable writes keep an explicit outcome by their exact action. */
export function CollectionReferenceCopy({
  id,
  label,
  write,
}: {
  id: string;
  label: string;
  write?: (() => void | Promise<void>) | undefined;
}) {
  const copyLabel = m.collection_reading_copy_reference();
  const locale = getLocale();
  return (
    <div data-collection-reference-id={id} className="min-w-0" title={id}>
      <CollectionLinkCopy
        label={copyLabel}
        ariaLabel={`${copyLabel}: ${label} (${id})`}
        referenceId={id}
        unavailableLabel={m.collection_reading_copy_unavailable()}
        write={write ?? (() => copyCollectionReference(id, label, locale))}
      />
    </div>
  );
}

function CollectionLinkCopy({
  label,
  ariaLabel,
  referenceId,
  unavailableLabel,
  write,
}: {
  label: string;
  ariaLabel?: string;
  referenceId?: string;
  unavailableLabel: string;
  write: () => void | Promise<void>;
}) {
  const [state, setState] = useState<'idle' | 'pending' | 'copied' | 'unavailable'>('idle');
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function copy() {
    setState('pending');
    try {
      await write();
      if (active.current) setState('copied');
    } catch {
      if (active.current) setState('unavailable');
    }
  }
  return (
    <>
      <Button
        type="button"
        variant="link"
        disabled={state === 'pending'}
        focusableWhenDisabled
        data-copy-reference={referenceId}
        aria-label={ariaLabel}
        className="ui-control justify-start px-0 text-start text-sm"
        onClick={() => void copy()}
      >
        {label}
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {state === 'pending'
          ? m.collection_reading_copy_pending()
          : state === 'copied'
            ? m.collection_reading_copy_done()
            : state === 'unavailable'
              ? unavailableLabel
              : null}
      </p>
    </>
  );
}

/** Full evidence for exactly one opened occurrence; no additional reads or reconstructed identities. */
export function CollectionMemberOccurrenceDetails<Member extends CollectionReadMember>({
  member,
  currentHref,
  listPresentations,
  comparisonDefinitions,
  onReferenceNavigate,
  share,
  onCopy,
  showNote = true,
}: {
  member: Member;
  currentHref?: string | undefined;
  listPresentations?: CollectionListPresentations | undefined;
  comparisonDefinitions?: CollectionComparisonDefinitions | undefined;
  onReferenceNavigate?: ((anchor: HTMLAnchorElement) => void) | undefined;
  share?: CollectionMemberShare | undefined;
  onCopy: (member: Member) => void | Promise<void>;
  showNote?: boolean;
}) {
  const subject = member.subject;
  const shareHref =
    share && subject && member.id ? collectionSharedMemberAddress(share.pageHref, member.id) : undefined;
  const title = subject?.label
    ? pageText(libraryTitleValue(subject.label), getLocale()).text
    : m.subject_value_unlabelled();
  return (
    <div data-collection-member-id={member.id} className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      {showNote && subject && member.note?.trim() ? <CollectionMemberNote note={member.note} /> : null}
      {share && shareHref ? (
        <div className="min-w-0 space-y-1">
          <CollectionLinkCopy
            key={shareHref}
            label={m.collection_reading_share_from_here()}
            unavailableLabel={m.collection_reading_share_from_here_failed()}
            write={() => share.copy(shareHref)}
          />
        </div>
      ) : null}
      {subject ? (
        <section className="space-y-3">
          <h4 className="font-medium">{m.collection_reading_metadata()}</h4>
          <CollectionSubjectDetails
            member={member}
            listPresentations={listPresentations}
            comparisonDefinitions={comparisonDefinitions}
            currentHref={currentHref}
            onReferenceNavigate={onReferenceNavigate}
            referenceActions={(reference) => <CollectionReferenceCopy key={reference.id} {...reference} />}
          />
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 border-t border-border pt-2">
            <a
              href={collectionComparisonHref(subject.id, title, getLocale(), currentHref, member.id)}
              className={cn(buttonVariants({ variant: 'link' }), 'ui-control')}
              onClick={(event) => onReferenceNavigate?.(event.currentTarget)}
            >
              {title}
            </a>
            <CollectionReferenceCopy id={subject.id} label={title} write={() => onCopy(member)} />
          </div>
        </section>
      ) : (
        <p>{m.library_subject_unavailable()}</p>
      )}
    </div>
  );
}
