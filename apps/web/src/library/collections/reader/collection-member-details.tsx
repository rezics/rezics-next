import { EditReadingStep } from '../plan/reading';
import { PlacementReferences } from '../plan/references';
import { notePreview, readingTarget } from '../reading-schedule';
import { ReadingAssignment } from './reading-schedule';
import { ActivityTime, fullDateTime } from '@rezics/ui/relative-time';
import { cn } from '@rezics/ui/utils';
import { useEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { browserPublicOrigin } from '../../../shell/origin';
import { memberHref, memberTitle, memberType } from '../collection-resource';
import { collectionSharedMemberAddress } from '../../../subject/collection-return';
import { subjectHref } from '../../../subject/subject-href';
import { CollectionMemberDetails as CollectionSubjectDetails } from './collection-member-row';
import {
  collectionComparisonFacts,
  collectionComparisonHref,
  type CollectionComparisonDefinitions,
} from '../collection-comparison/model';
import type { CollectionListPresentations } from '../collection-presentation';
import type { CollectionPositionScope } from './collection-public-reading/position';
import type { CollectionMember } from '../../reads';

export type CollectionReadMember = {
  destination?: NonNullable<CollectionMember['destination']>;
  readingChoice?: NonNullable<CollectionMember['readingChoice']>;
  id?: string;
  subjectId?: string;
  viewerRowKey?: string;
  subject: CollectionMember['subject'];
  resource?: NonNullable<CollectionMember['resource']>;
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
  showPostTime = true,
  listPresentations,
  comparisonDefinitions,
  showNote = true,
}: {
  member: CollectionReadMember;
  showType?: boolean;
  showPostTime?: boolean;
  listPresentations?: CollectionListPresentations | undefined;
  comparisonDefinitions?: CollectionComparisonDefinitions | undefined;
  showNote?: boolean;
}) {
  if (!member.subject && !member.resource) return null;
  const facts = collectionComparisonFacts(member, listPresentations, comparisonDefinitions, getLocale());
  const note = showNote && member.note?.trim() ? member.note : null;
  const type = showType && memberType(member)?.label;
  const posted = showPostTime && member.resource?.post?.createdAt;
  if (!type && !facts.length && !note && !posted) return null;
  return (
    <div className="min-w-0 space-y-1.5 text-sm leading-relaxed text-muted-foreground">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        {type ? (
          <p
            data-collection-type-state="available"
            className={posted ? 'font-medium' : 'font-medium not-last:border-e not-last:pe-2'}
          >
            {type}
          </p>
        ) : null}
        {posted && <ActivityTime value={posted} locale={getLocale()} inspect />}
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
          {notePreview(note)}
        </p>
      ) : null}
    </div>
  );
}

export function CollectionMemberNote({ note, heading: Heading = 'h4' }: { note: string; heading?: 'h3' | 'h4' }) {
  const target = readingTarget(note);
  if (target) return <ReadingAssignment target={target} />;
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

/** Resolve permanent links on Main only when copying. Browsing stays on the current site. */
export function copyCollectionLink(href: string) {
  return navigator.clipboard.writeText(new URL(href, browserPublicOrigin()).href);
}

/** Only navigation carries the reader's Collection address, filters and occurrence. */
function copyCollectionReference(id: string, label: string, locale: string) {
  const target = subjectHref({ id, label }, locale);
  return copyCollectionLink(target.href);
}

export function copyCollectionMemberReference(member: CollectionReadMember) {
  const href = memberHref(member, getLocale(), true);
  if (!href) throw new Error('Collection member is unavailable');
  return copyCollectionLink(href);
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

export function CollectionLinkCopy({
  label,
  ariaLabel,
  referenceId,
  copiedLabel,
  unavailableLabel,
  write,
}: {
  label: string;
  ariaLabel?: string;
  referenceId?: string;
  copiedLabel?: string;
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
            ? (copiedLabel ?? m.collection_reading_copy_done())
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
  const available = subject || member.resource;
  const posted = member.resource?.post?.createdAt;
  const shareHref =
    share && available && member.id ? collectionSharedMemberAddress(share.pageHref, member.id) : undefined;
  const title = memberTitle(member);
  return (
    <div data-collection-member-id={member.id} className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      {showNote && available && member.note?.trim() ? <CollectionMemberNote note={member.note} /> : null}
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
      {available ? (
        <section className="space-y-3">
          <h4 className="font-medium">
            {member.resource ? memberType(member)?.label : m.collection_reading_metadata()}
          </h4>
          {posted && Number.isFinite(Date.parse(posted)) && (
            <time dateTime={posted} className="block text-sm text-muted-foreground">
              {fullDateTime(posted, getLocale())}
            </time>
          )}
          <EditReadingStep member={member} />
          {subject && member.destination?.state === 'available' && (
            <PlacementReferences destination={member.destination} chapterId={subject.id} />
          )}
          {subject && (
            <CollectionSubjectDetails
              member={member}
              listPresentations={listPresentations}
              comparisonDefinitions={comparisonDefinitions}
              currentHref={currentHref}
              onReferenceNavigate={onReferenceNavigate}
              referenceActions={(reference) => <CollectionReferenceCopy key={reference.id} {...reference} />}
            />
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 border-t border-border pt-2">
            <a
              href={
                subject
                  ? collectionComparisonHref(subject.id, title, getLocale(), currentHref, member.id)
                  : memberHref(member, getLocale())!
              }
              className={cn(buttonVariants({ variant: 'link' }), 'ui-control')}
              onClick={(event) => {
                if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && event.button === 0)
                  onReferenceNavigate?.(event.currentTarget);
              }}
            >
              {title}
            </a>
            <CollectionReferenceCopy id={available.id} label={title} write={() => onCopy(member)} />
          </div>
        </section>
      ) : (
        <p>{m.library_subject_unavailable()}</p>
      )}
    </div>
  );
}
