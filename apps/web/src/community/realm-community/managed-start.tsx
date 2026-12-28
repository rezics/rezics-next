import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import type { MouseEvent } from 'react';
import { subjectPublicationHref } from '../../features/pages/subject-community-navigation';
import { m } from '../../paraglide/messages.js';
import { AccountActionDialog } from '../../session/account-action-dialog';
import { DiscussionQuestionEntry } from '../../threads/discussion-question-entry';
import type { useDiscussionReplyRecovery } from '../../threads/discussion-reply-recovery';
import { isPublicationScopeId } from '../../threads/publication-scope';
import { publicationReturnForPlace } from '../../threads/publication-return';
import type { RealmDiscussionAccess } from '../realm-home-actions';
import type { RealmHome } from '../realm-page-model';
import { realmReference } from '../realm-place';
import { openingFilterSubject } from './classification-filter';
import type { ClassificationLabel, ManagedPage } from './classification-labels';
import { initialDiscussionChoices } from './discussion-choices';
import { choiceIds, type ManagedFilters } from './managed-address';

type Props = {
  realm: RealmHome;
  discussion: RealmDiscussionAccess | null;
  page: ManagedPage;
  labels: Map<string, ClassificationLabel>;
  query: ManagedFilters;
  locale: string;
  origin: string;
  current: () => boolean;
  replies: ReturnType<typeof useDiscussionReplyRecovery>;
};

export function ManagedStart(props: Props) {
  const { page, query, replies } = props;
  // Asking about the selected original is independent of how many other questions exist.
  if (page.discussions.length) {
    return query.subjectId && page.coverage === 'current' ? <ContextualStart {...props} /> : null;
  }

  const more = page.nextCursor;
  if (!more && page.coverage !== 'current') return null;
  // A continuation can be empty on either side of a page of readable matches.
  const complete = !more && !query.cursor && page.coverage === 'current';
  const message = more
    ? query.query
      ? m.board_discussion_search_sparse()
      : m.board_threads_page_empty()
    : query.cursor
      ? m.board_discussion_search_end()
      : query.query || query.subjectId || page.fields.length
        ? m.rcm_no_matches()
        : 'canManage' in page
          ? m.rcm_no_fields()
          : m.rcfd_empty();
  return (
    <>
      {query.query && query.replyStatus !== 'no-replies' ? (
        replies.empty(message)
      ) : (
        <p role="status" className="max-w-prose py-4 text-sm text-muted-foreground">
          {message}
        </p>
      )}
      {complete ? <ContextualStart {...props} /> : null}
    </>
  );
}

function ContextualStart({ realm, discussion, page, query, labels, locale, origin, current }: Props) {
  const { realmId: placeId } = page;
  const subject = openingFilterSubject({ page, query, labels });
  const returnTo = publicationReturnForPlace(origin, placeId, locale);
  if (!returnTo || !discussion?.current() || realm.id !== placeId) return null;

  // A Subject option, a search phrase and a section named “Questions” cannot identify an opening Subject.
  if (!subject) {
    if (query.subjectId || !query.filters || query.match || query.descendants || query.emptyFieldId) return null;
    if (!choiceIds(query.filters).every((id) => labels.get(id)?.field.source === 'assignment')) return null;
    if ('policyRevision' in page && !initialDiscussionChoices(page, returnTo, locale).length) return null;
  }
  if (!discussion.start || (subject && !isPublicationScopeId(subject.item.id)))
    return <p className="text-sm text-muted-foreground">{m.board_start_unavailable()}</p>;
  if (!subject && query.questionsOnly) return <DiscussionQuestionEntry placeId={placeId} returnTo={returnTo} />;

  const href = subject
    ? subjectPublicationHref({ locale, placeId, subjectId: subject.item.id, kind: 'question', returnTo })
    : `/${locale}/discussions/new/${placeId}?returnTo=${encodeURIComponent(returnTo)}`;
  const label = subject ? m.rcm_ask_about({ name: subject.name }) : m.rcm_draft_discussion();
  const name = realm.presentation?.state === 'available' ? realm.presentation.value.name : realm.title;
  const target = [name, realmReference(placeId, realm.address)].join(' · ');
  function guard(event: MouseEvent) {
    if (discussion?.current() && current()) return;
    event.preventDefault();
    event.stopPropagation();
  }
  const className = 'ui-control h-auto max-w-full py-1.5 text-start whitespace-normal wrap-anywhere';
  const variant = page.discussions.length || (query.query && query.replyStatus !== 'no-replies') ? 'outline' : 'default';
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 pb-4">
      {discussion.start === 'sign-in' ? (
        <AccountActionDialog
          action={{ label, target }}
          returnTo={href}
          trigger={
            <Button type="button" variant={variant} className={className} onClickCapture={guard}>
              {label}
            </Button>
          }
        />
      ) : (
        <a
          href={href}
          data-history-return-key="compose"
          onClick={guard}
          onAuxClick={guard}
          onContextMenu={guard}
          className={buttonVariants({ className, variant })}
        >
          {label}
        </a>
      )}
      <bdi className="min-w-0 text-sm wrap-anywhere text-muted-foreground">{target}</bdi>
    </div>
  );
}
