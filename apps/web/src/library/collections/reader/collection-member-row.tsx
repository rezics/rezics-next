import { cn } from '@rezics/ui/utils';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import type { ReactNode } from 'react';
import {
  collectionComparisonFacts,
  collectionComparisonHref,
  type CollectionComparisonDefinitions,
} from '../collection-comparison/model';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { CollectionListPresentations } from '../collection-presentation';
import type { CollectionMember } from '../../reads';
import { displayRating } from '../../../ratings/question-contract';
import { PersonalRating, readerStateText } from '../../../shell/reader-facts';
import {
  collectionViewerFactForMember,
  collectionViewerVoteCurrent,
  type CollectionViewerMember,
  type CollectionViewerProjection,
} from './collection-viewer/model';

const wrappingLink = cn(buttonVariants({ variant: 'link' }), 'ui-control min-w-0');

export function CollectionMemberNoteSaved({ memberId }: { memberId: string }) {
  return (
    <span
      role="status"
      data-collection-note-saved={memberId}
      className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]"
    >
      {m.collection_reading_saved()}
    </span>
  );
}

/** Only the supplied FULL facts and the member's actual released Type decide these details. */
export function CollectionMemberDetails({
  member,
  listPresentations,
  comparisonDefinitions,
  currentHref,
  onReferenceNavigate,
  referenceActions,
}: {
  member: Pick<CollectionMember, 'subject' | 'facts'> & { id?: string };
  listPresentations?: CollectionListPresentations | undefined;
  comparisonDefinitions?: CollectionComparisonDefinitions | undefined;
  currentHref?: string | undefined;
  onReferenceNavigate?: ((anchor: HTMLAnchorElement) => void) | undefined;
  referenceActions?: ((reference: { id: string; label: string }) => ReactNode) | undefined;
}) {
  if (!member.subject) return null;
  const locale = getLocale();
  const facts = collectionComparisonFacts(member, listPresentations, comparisonDefinitions, locale);
  if (!member.subject.typeLabel && !facts.length) return null;
  return (
    <>
      {member.subject.typeLabel ? (
        <p className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">{member.subject.typeLabel}</p>
      ) : null}
      {facts.length ? (
        <div
          data-slot="member-list-row-facts"
          data-context-state="supplied"
          className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]"
        >
          <dl className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 [overflow-wrap:anywhere]">
            {facts.map((fact, index) => (
              <div key={`${fact.property}:${index}`} data-property={fact.property} className="min-w-0 max-w-full">
                <dt lang={fact.label.lang ?? undefined} className={fact.label.text ? 'text-xs' : 'sr-only'}>
                  {fact.label.text || m.search_constraint_identity_property_unavailable()}
                </dt>
                <dd lang={fact.lang} className="flex min-w-0 max-w-full flex-wrap items-start gap-x-2">
                  {fact.targetId && (currentHref || referenceActions) ? (
                    <a
                      href={collectionComparisonHref(fact.targetId, fact.text, locale, currentHref, member.id)}
                      data-comparison-reference={fact.targetId}
                      className={`relative z-10 min-w-0 ${wrappingLink}`}
                      onClick={(event) => onReferenceNavigate?.(event.currentTarget)}
                    >
                      {fact.text}
                    </a>
                  ) : (
                    fact.text
                  )}
                  {fact.targetId && referenceActions ? (
                    <div className="min-w-0 max-w-full shrink-0">
                      {referenceActions({ id: fact.targetId, label: fact.text })}
                    </div>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </>
  );
}

/** Stored personal facts apply only to this reader and occurrence. They do not grant writes. */
export function CollectionMemberViewerDetails({
  member,
  projection,
  liked = false,
}: {
  member: CollectionViewerMember;
  projection: CollectionViewerProjection;
  liked?: boolean;
}) {
  if (projection.state !== 'current') return null;
  const row = collectionViewerFactForMember(projection, member);
  if (!row) return null;
  const locale = getLocale();
  const state =
    row.entry.state === 'present'
      ? readerStateText(member.subject?.type ?? '', row.entry.entryState ?? '', locale)
      : null;
  const { question } = projection;
  const score =
    row.vote.state === 'present' && question && collectionViewerVoteCurrent(row, question)
      ? displayRating(row.vote.units, question.scale)
      : null;
  if (!state && score === null) return null;
  return (
    <section
      aria-label={m.collection_viewer_heading()}
      data-slot="collection-viewer-facts"
      data-viewer-state="current"
      className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]"
    >
      {state}
      {state && score !== null ? ' · ' : null}
      {score !== null && question ? (
        <span data-liked-own-score={liked ? '' : undefined} title={question.meaning}>
          <span className="sr-only">{question.meaning}: </span>
          <PersonalRating score={score} locale={locale} />
        </span>
      ) : null}
    </section>
  );
}
