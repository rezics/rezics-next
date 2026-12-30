import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { SortOption, SortSelector } from '@rezics/ui/sort-selector';
import type { ManagedPage } from './classification-labels';
import { ContentItem } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useLocation } from '@tanstack/react-router';
import { ArrowLeft, X } from 'lucide-react';
import { useContext, useId } from 'react';
import { FeedRows } from '../../features/feed/feed-results';
import { useOperationAdmission } from '../../kernel/exposure';
import { DiscussionActivity, replyLabel } from '../../threads/discussion-activity';
import { useDiscussionOpening } from '../../threads/discussion-trail';
import { DiscussionUnread } from '../../threads/discussion-unread';
import { DiscussionToolbar } from '../../threads/discussion-sort';
import { m } from '../../paraglide/messages.js';
import { browserSessionOwner } from '../../reader/lifetime';
import { websiteSignInHref } from '../../session/return-target';
import { ReadingUpdateContext } from '../../shell/reading-continuity';
import { Byline } from '../../threads/byline';
import { ConversationKind } from '../../threads/conversation-presentation';
import { useDiscussionReplyRecovery } from '../../threads/discussion-reply-recovery';
import { SelectionSearch } from '../../threads/selection-search';
import { searchManagedDiscussions } from './managed-reply-search';
import { ClassificationWatchEntry } from '../../threads/discussion-watch-entry';
import { threadLocation } from '../../threads/thread-href';
import type { CommunityVisitApplication } from '../contract/visit';
import type { RealmHome } from '../realm-page-model';
import { ClassificationFilter, openingFilterSubject, optionPath } from './classification-filter';
import {
  classificationLabels,
  fieldDirectory,
  chooseInField,
  withChoices,
  fullLabel,
  type ClassificationLabel,
} from './classification-labels';
import { ClassificationName } from './classification-name';
import { useClassificationVisit, type PrivateSelection } from './classification-visit';
import { useDiscussionRowReturn } from './discussion-row-return';
import { useDiscoveryNavigation } from './discovery-navigation';
import { CopyRealmLink } from './discovery-reference';
import type { DiscussionStarters } from './discussion-starters';
import { RealmDiscussionSubjects } from './discussion-subjects';
import { directoryPaging } from './linked-subject-directory';
import { useSubjectTrail } from './linked-subject-trail';
import { BrowseFieldsLink, FieldDirectory } from './field-directory';
import {
  classificationHref,
  fieldsAddress,
  fieldsHref,
  managedAddress,
  managedHref,
  sharedManagedHref,
  choiceIds,
  type ManagedFilters,
} from './managed-address';
import { DiscussionViews } from './discussion-views';
import type { RealmDiscussionAccess } from '../realm-home-actions';
import { QuestionStages } from './question-queue';
import { ManagedStart } from './managed-start';
import { ManagedSearch } from './managed-search';
import { readPublicDiscussionClassifications } from './public-discussion-transport';
import { readManagedClassifications } from './managed-transport';

type Props = PrivateSelection & {
  realm: RealmHome;
  discussion: RealmDiscussionAccess | null;
  coverSrc: CommunityVisitApplication['coverSrc'];
};

export function RealmClassification(props: Props) {
  const params = new URL(useLocation().publicHref, 'https://rezics.invalid').searchParams;
  if (!params.has('source')) return <RealmDiscussionSubjects realm={props.realm} onPrivateRead={props.onPrivateRead} />;
  return <ManagedDiscussions {...props} params={params} />;
}

const textLink =
  'inline-flex ui-control max-w-full items-center gap-2 rounded-sm text-sm font-medium wrap-anywhere underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

function sortLabels() {
  return {
    newest: m.library_sort_newest(),
    oldest: m.library_sort_oldest(),
    active: m.discussion_sort_active(),
  };
}

function Conditions({
  summary,
  path,
  query,
  labels,
  page,
}: {
  path: string;
  query: ManagedFilters;
  labels: Map<string, ClassificationLabel>;
  page: ManagedPage;
  summary?: boolean;
}) {
  const { cursor, filters, subjectId, emptyFieldId, ...rest } = query;
  const selected = choiceIds(filters);
  const description = selected.length === 1 ? labels.get(selected[0]!)?.description : undefined;
  const subject = openingFilterSubject({ page, labels, query });
  const empty = page.fields.find((field) => field.id === emptyFieldId);
  const list: { key: string; title: string; text?: string; href: string }[] = [];
  function remove(operand: 'replyStatus' | 'answerStatus' | 'questionsOnly' | 'query') {
    const next = { ...query };
    delete next.cursor;
    delete next[operand];
    return managedHref(path, next);
  }
  if (query.query) list.push({ key: 'query', title: m.rcm_search_term({ text: query.query }), href: remove('query') });
  if (query.questionsOnly)
    list.push({ key: 'questions', title: m.board_discussion_questions_only(), href: remove('questionsOnly') });
  if (query.replyStatus && (summary || !query.questionsOnly))
    list.push({
      key: 'reply-status',
      title: replyLabel(query.replyStatus, page.supportsAnswerStatus),
      href: remove('replyStatus'),
    });
  if (query.answerStatus && (summary || !query.questionsOnly))
    list.push({
      key: 'status',
      title: query.answerStatus === 'accepted' ? m.rcm_accepted() : m.rcm_unaccepted(),
      href: remove('answerStatus'),
    });
  if (subject)
    list.push({
      key: 'linked',
      title: m.rcm_opening({ name: subject.name }),
      href: managedHref(path, { ...rest, ...(filters ? { filters } : {}), ...(emptyFieldId ? { emptyFieldId } : {}) }),
    });
  if (empty)
    list.push({
      key: 'without',
      title: m.rcm_empty_field({ name: empty.name }),
      href: managedHref(path, { ...rest, ...(filters ? { filters } : {}), ...(subjectId ? { subjectId } : {}) }),
    });
  for (const key of selected) {
    const option = labels.get(key);
    if (!option) continue;
    const keep = selected.filter((id) => id !== key);
    const next = withChoices(query, keep, labels);
    const unique = !Array.from(labels.values()).some((other) => other.id !== key && other.value === option.value);
    list.push({
      key,
      title: fullLabel(option),
      text: unique ? option.value : fullLabel(option),
      href: managedHref(path, next),
    });
  }
  if (summary) {
    const options = [
      ...list.map(({ title }) => title),
      selected.length > 1 ? (query.match ? m.rcm_any() : m.rcm_all()) : '',
      query.descendants ? m.rcm_descendants() : '',
      sortLabels()[query.sort ?? 'newest'],
    ];
    return (
      <NativeDisclosure label={m.rcv_current()} className="text-muted-foreground">
        <p className="pb-2">{options.filter(Boolean).join(' · ')}</p>
      </NativeDisclosure>
    );
  }
  if (!list.length) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex min-w-0 flex-wrap gap-2">
        {list.map(({ key, title, text, href }) => (
          <a
            key={key}
            href={href}
            data-history-return-key={'remove-' + key}
            data-discovery-focus="results"
            title={title}
            aria-label={m.rw_collections_remove_filter({ property: title })}
            className="inline-flex ui-control max-w-full items-center gap-2 rounded-full bg-accent px-3 py-1.5 text-sm wrap-anywhere text-accent-foreground underline-offset-4 hover:underline"
          >
            <bdi className="min-w-0">{text ?? title}</bdi>
            <X className="size-3.5 shrink-0" aria-hidden />
          </a>
        ))}
      </div>
      {description ? (
        <p className="max-w-prose text-sm wrap-anywhere text-muted-foreground">
          <bdi>{description}</bdi>
        </p>
      ) : null}
      {query.descendants || selected.length > 1 ? (
        <p className="text-sm text-muted-foreground">
          {[
            selected.length > 1 ? (query.match ? m.rcm_any() : m.rcm_all()) : '',
            query.descendants ? m.rcm_descendants() : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      ) : null}
    </div>
  );
}

function Directory({
  page,
  labels,
  path,
  query,
}: {
  page: ManagedPage;
  labels: Map<string, ClassificationLabel>;
  path: string;
  query: ManagedFilters;
}) {
  const address = sharedManagedHref(path, query);
  const prefix = useId();
  return (
    <nav
      aria-label={m.rcm_browse()}
      className="min-w-0 space-y-3 border-t border-border pt-4 @3xl/discovery:border-none @3xl/discovery:pt-1"
    >
      {choiceIds(query.filters).length >= 32 ? (
        <p className="text-sm text-muted-foreground">{m.rcm_filter_limit()}</p>
      ) : null}
      {page.fields.map((field) => {
        const options = field.options.flatMap((item) => labels.get(item.id) ?? []);
        if (!options.length) return null;
        return (
          <div key={field.id} className="min-w-0">
            <h3 className="text-sm font-semibold wrap-anywhere">
              <a
                className={cn(textLink, 'font-semibold')}
                href={fieldsHref(path, field.id)}
                data-history-return-key={'field-' + field.id}
                data-discovery-focus="fields"
              >
                <bdi>{field.name}</bdi>
              </a>
            </h3>
            <ul className="mt-0.5">
              {options.map((item) => {
                const next = chooseInField(query, item, labels);
                if (!next)
                  return (
                    <li key={item.id} className="py-2 text-sm text-muted-foreground">
                      {optionPath(item)}
                    </li>
                  );
                const href = managedHref(path, next);
                const descriptionId = item.description ? prefix + item.id : undefined;
                return (
                  <li key={item.id}>
                    <a
                      className={cn(textLink, 'group/option py-1 font-normal hover:no-underline')}
                      data-history-return-key={'select-' + item.id}
                      data-discovery-focus="results"
                      aria-label={fullLabel(item)}
                      aria-describedby={descriptionId}
                      aria-current={href === address ? 'page' : undefined}
                      href={href}
                    >
                      {optionPath(item, descriptionId)}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function Results({
  realm,
  discussion,
  accountId,
  canConfigure,
  listing,
  labels,
  path,
  current,
  query,
  previous,
  submit,
  replySearch,
  replies,
  locale,
  reload,
  coverSrc,
}: {
  realm: RealmHome;
  discussion: RealmDiscussionAccess | null;
  coverSrc: CommunityVisitApplication['coverSrc'];
  accountId: string | undefined;
  canConfigure: boolean;
  listing: DiscussionStarters & { page: ManagedPage };
  labels: Map<string, ClassificationLabel>;
  path: string;
  current: () => boolean;
  query: ManagedFilters;
  previous: string | undefined;
  submit: (href: string, document: Document) => void;
  replySearch:
    | { key: string; realmOwner: string; publicRead: boolean; viewerId: string | null; isCurrent(): boolean }
    | undefined;
  replies: ReturnType<typeof useDiscussionReplyRecovery>;
  locale: string;
  reload: () => void;
}) {
  const heading = useId();
  const { page, authors, now } = listing;
  const { cursor, sort, ...selection } = query;
  const { realmId } = page;
  const orders = sortLabels();
  const first = { ...selection, ...(sort ? { sort } : {}) };
  const views =
    accountId && 'policyRevision' in page ? (
      <DiscussionViews
        accountId={accountId}
        current={current}
        scope={{
          realmId,
          policyRevision: page.policyRevision,
          path,
          selection: first,
          submit: (href, document) => (href === managedHref(path, query) ? reload() : submit(href, document)),
          summary: <Conditions summary path={path} page={page} query={query} labels={labels} />,
        }}
      />
    ) : null;
  const selected = choiceIds(query.filters);
  const only =
    selected.length === 1 &&
    !query.query &&
    !query.descendants &&
    !query.match &&
    !query.emptyFieldId &&
    !query.subjectId &&
    !query.questionsOnly &&
    !query.replyStatus &&
    !query.answerStatus
      ? labels.get(selected[0]!)
      : undefined;
  const place = `/${locale}/realms/${realmId}`;
  const origin = managedHref(place, query);
  // A Realm can be visited by address. Its portable thread return still uses the admitted Realm ID.
  const opening = useDiscussionOpening(origin, managedHref(path, query));
  const linked = page.subjects.find((item) => item.id === query.subjectId);
  const directory = classificationHref(path, linked ? { subjectType: linked.type, subjectId: linked.id } : {});
  return (
    <section
      aria-labelledby={heading}
      className="min-w-0 space-y-3 @3xl/discovery:col-start-1 @3xl/discovery:row-start-1"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
        <h2
          id={heading}
          data-discovery-heading="results"
          data-history-return-heading
          tabIndex={-1}
          className="scroll-my-28 rounded-sm font-heading text-xl @lg/discovery:text-2xl font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.rcm_managed()}
        </h2>
        {views}
        <div className="flex min-w-0 flex-wrap items-center gap-x-4">
          <a
            data-history-return-key="linked"
            data-discovery-focus={linked ? 'results' : 'classification'}
            href={directory}
            className={textLink}
          >
            <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
            {m.realm_linked_subjects()}
          </a>
          <BrowseFieldsLink path={path} />
        </div>
      </div>
      <QuestionStages path={path} query={query} answers={page.supportsAnswerStatus} />
      <ManagedSearch path={path} filters={query} submit={submit} />
      <Conditions path={path} page={page} query={query} labels={labels} />
      {page.coverage === 'incomplete' ? (
        <p role="status" className="max-w-prose text-sm text-muted-foreground">
          {m.rcm_incomplete()}{' '}
          <button type="button" className="underline underline-offset-4" onClick={reload}>
            {m.realm_shelf_retry()}
          </button>
        </p>
      ) : null}
      <DiscussionToolbar
        className="gap-2 border-b border-border pb-2"
        filters={<ClassificationFilter page={page} labels={labels} path={path} query={query} coverSrc={coverSrc} />}
        sort={
          <SortSelector label={m.board_sort_label()} current={orders[sort ?? 'newest']}>
            {(['newest', 'oldest', 'active'] as const).map((value) => (
              <SortOption
                key={value}
                selected={(sort ?? 'newest') === value}
                link={
                  <a
                    data-history-return-key={value}
                    data-discovery-focus="results"
                    href={managedHref(path, value === 'newest' ? selection : { ...selection, sort: value })}
                  />
                }
              >
                {orders[value]}
              </SortOption>
            ))}
          </SortSelector>
        }
      >
        {only?.field.source === 'assignment' && 'policyRevision' in page ? (
          <ClassificationWatchEntry
            realmId={realmId}
            policyRevision={page.policyRevision}
            choiceId={only.id}
            displayName={fullLabel(only)}
            returnTo={origin}
          />
        ) : null}
        <CopyRealmLink
          compact
          current={current}
          label={m.realm_linked_copy_label()}
          href={sharedManagedHref(path, query)}
        />
      </DiscussionToolbar>
      {replySearch && query.replyStatus !== 'no-replies' ? (
        <SelectionSearch
          intent="replies"
          key={replySearch.key}
          read={(request) =>
            searchManagedDiscussions({
              ...request,
              data: { ...request.data, realmId, publicRead: replySearch.publicRead, selection: first },
            })
          }
          viewerId={replySearch.viewerId}
          locale={locale}
          placeReturn={origin}
          isCurrent={replySearch.isCurrent}
          initialText={replies.initialText}
        />
      ) : null}
      {page.discussions.length ? (
        <FeedRows aria-label={m.board_threads_heading()}>
          {page.discussions.map((row) => {
            const values = row.choices.flatMap((key) => labels.get(key) ?? []);
            return (
              <ContentItem
                key={row.id}
                onClick={opening.onClick}
                id={`discussion-${row.id}`}
                className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] [overflow-wrap:anywhere]"
                density="compact"
                headingLevel={3}
                primaryLinkDataSlot={row.id}
                title={row.title ?? m.threads_untitled()}
                href={threadLocation(locale, row, undefined, undefined, undefined, origin)}
                metadata={
                  <>
                    <Byline
                      author={authors?.[row.authorId]}
                      peers={authors}
                      createdAt={row.publishedAt}
                      showTime={sort !== 'active' || !row.activity?.latestReply}
                      publishedByDelegate={row.publishedByDelegate}
                      locale={locale}
                      now={now}
                      size="sm"
                      className="gap-1.5 text-[13px]"
                    />
                    {row.question ? <ConversationKind kind="discussion" question /> : null}
                    <DiscussionActivity
                      thread={row}
                      activity={row.activity}
                      activityNow={sort === 'active' ? now : undefined}
                      question={!!row.question}
                      answersEnabled={page.supportsAnswerStatus}
                      acceptedAnswer={row.acceptedAnswer}
                      placeReturn={origin}
                    />
                    {replySearch && (
                      <DiscussionUnread
                        thread={row}
                        reader={replySearch.viewerId}
                        origin={replySearch}
                        realmOwner={replySearch.realmOwner}
                        onUnread={opening.onUnread}
                        placeReturn={origin}
                      />
                    )}
                    {values.map((value) => {
                      const next = selected.includes(value.id) ? undefined : chooseInField(query, value, labels);
                      const content = (
                        <ClassificationName
                          label={value.field.name + ' · ' + value.value}
                          approved={value.field.source === 'approval'}
                        />
                      );
                      return next ? (
                        <a
                          key={value.id}
                          href={managedHref(path, next)}
                          data-history-return-key={'row-' + row.id + '-' + value.id}
                          data-discovery-focus="results"
                          className="ui-touch-target inline-flex items-center rounded-sm underline decoration-border underline-offset-4 hover:text-foreground hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          {content}
                        </a>
                      ) : (
                        <span key={value.id}>{content}</span>
                      );
                    })}
                  </>
                }
              />
            );
          })}
        </FeedRows>
      ) : null}
      <ManagedStart
        realm={realm}
        discussion={discussion}
        page={page}
        query={query}
        labels={labels}
        locale={locale}
        origin={discussion?.start === 'sign-in' ? sharedManagedHref(place, query) : origin}
        current={current}
        replies={replies}
      />
      {cursor || page.nextCursor ? (
        <nav className="flex flex-wrap gap-2" aria-label={m.board_threads_heading()}>
          {cursor ? (
            <a
              className={directoryPaging}
              href={managedHref(path, first)}
              data-history-return-key="results-start"
              data-discovery-focus="results"
            >
              {m.subject_discussion_first_page()}
            </a>
          ) : null}
          {cursor && previous ? (
            <a
              className={directoryPaging}
              href={managedHref(path, { ...first, cursor: previous })}
              data-history-return-key="results-previous"
              data-discovery-focus="results"
            >
              {m.realm_linked_previous_results()}
            </a>
          ) : null}
          {page.nextCursor ? (
            <a
              className={cn(directoryPaging, 'ms-auto')}
              href={managedHref(path, { ...first, cursor: page.nextCursor })}
              data-history-return-key="results-next"
              data-discovery-focus="results"
            >
              {m.threads_next_page()}
            </a>
          ) : null}
        </nav>
      ) : null}
      {canConfigure && 'canManage' in page && page.canManage ? (
        <a
          className={cn(textLink, 'text-muted-foreground')}
          data-history-return-key="manage"
          href={`${place}/manage?` + new URLSearchParams({ section: 'classification', from: managedHref(path, query) })}
        >
          {m.rcm_configure()}
        </a>
      ) : null}
    </section>
  );
}

function ManagedDiscussions({
  realm,
  discussion,
  params,
  coverSrc,
  onPrivateRead,
}: Props & { params: URLSearchParams }) {
  const { id: realmId } = realm;
  const fields = params.get('source') === 'fields';
  const address = fields ? fieldsAddress(params) : undefined;
  const query = fields ? undefined : managedAddress(params);
  const request = address ? { fieldsOnly: 'yes' as const } : query;
  const {
    admitted,
    admission,
    client,
    closed,
    current,
    enabled,
    loaded,
    locale,
    owner,
    path,
    result,
    resultCurrent,
    router,
    session,
    sessionOwner,
    settled,
    state,
    reader,
    viewer,
    publicRead,
  } = useClassificationVisit(realmId, {
    onPrivateRead,
    publicRealm: realm.visibility === 'public',
    operation: 'realm.discussion_classifications',
    expired: !request,
    readPublic: ({ subject, locale, signal }) =>
      readPublicDiscussionClassifications({ data: { realmId, subject, locale, ...request }, signal }),
    read: ({ subject, locale, signal }) =>
      readManagedClassifications({ data: { realmId, subject, locale, ...request }, signal }),
  });
  const writeFields = useOperationAdmission('realm.discussion_fields_set', undefined, true);
  const ready = enabled && loaded.isSuccess && result?.kind === 'ready' && resultCurrent() ? result : null;
  const listing = query ? ready : null;
  const directory = address && ready ? fieldDirectory(ready.page, address.fieldId) : undefined;
  const stale = admitted && (!request || result?.kind === 'stale' || (!!address && !!ready && !directory));
  const updating = useContext(ReadingUpdateContext);
  const searchAccess = useOperationAdmission('realm.discussion_search', undefined, true);
  const replySearch =
    listing &&
    (publicRead || searchAccess === 'available') &&
    !updating &&
    sessionOwner.client === client &&
    (!viewer || session.csrfToken) &&
    resultCurrent()
      ? {
          key: JSON.stringify([owner, state.__TSR_key, sessionOwner.revision, loaded.dataUpdatedAt]),
          realmOwner: owner,
          publicRead,
          viewerId: viewer?.subject ?? null,
          isCurrent: () => browserSessionOwner.getSnapshot() === sessionOwner && resultCurrent(),
        }
      : undefined;
  const { query: term, cursor, ...remaining } = query ?? {};
  const replies = useDiscussionReplyRecovery({
    transferOwner: owner,
    filters: term ? { query: term } : {},
    href: () => managedHref(path, remaining),
    returnHref: managedHref(path, query),
    reader,
    origin: query?.replyStatus === 'no-replies' ? undefined : replySearch,
    loading: updating || !settled,
  });
  const navigation = useDiscoveryNavigation(owner, request ? resultCurrent : current, settled, 'classification');
  useDiscussionRowReturn(navigation.root, !!listing);
  const trail = useSubjectTrail({
    client,
    router,
    reader,
    publicRead,
    owner,
    path,
    address: {},
    page: null,
    fieldDirectory: !!directory,
    managed: listing && query ? { query, nextCursor: listing.page.nextCursor } : undefined,
    retired: closed || stale || result?.kind === 'denied',
    current: resultCurrent,
    visit: navigation.visit,
  });
  const reload = () => {
    if (resultCurrent()) void loaded.refetch();
  };
  if (directory) {
    return (
      <div
        ref={navigation.root}
        key={state.__TSR_key}
        className="@container/discovery min-w-0"
        onClick={navigation.visit}
        onContextMenu={navigation.guard}
        onAuxClick={navigation.guard}
      >
        <FieldDirectory
          directory={directory}
          path={path}
          locale={locale}
          filter={{ query: trail.directory, change: trail.rememberDirectory }}
          current={resultCurrent}
        />
      </div>
    );
  }
  if (listing && query) {
    const { page } = listing;
    const labels = classificationLabels(page, query.subjectId);
    return (
      <div
        ref={navigation.root}
        key={state.__TSR_key}
        className="@container/discovery min-w-0"
        onClick={trail.follow}
        onContextMenu={navigation.guard}
        onAuxClick={navigation.guard}
      >
        <div
          className={cn(
            'grid min-w-0 items-start gap-4 @3xl/discovery:gap-8',
            page.fields.length > 0 && '@3xl/discovery:grid-cols-[minmax(0,1.5fr)_minmax(17rem,0.8fr)]',
          )}
        >
          <Results
            realm={realm}
            discussion={updating ? null : discussion}
            accountId={publicRead || updating ? undefined : viewer?.subject}
            canConfigure={!publicRead && !!session.csrfToken && writeFields === 'available'}
            path={path}
            listing={listing}
            query={query}
            locale={locale}
            coverSrc={coverSrc}
            previous={trail.previousResults}
            submit={navigation.submit}
            replySearch={replySearch}
            replies={replies}
            labels={labels}
            current={resultCurrent}
            reload={reload}
          />
          {labels.size > 0 ? <Directory page={page} labels={labels} query={query} path={path} /> : null}
        </div>
      </div>
    );
  }
  const heading = fields ? m.rcfd_all() : m.rcm_managed();
  const unavailable = enabled && (loaded.isError || result?.kind === 'unavailable');
  return (
    <section ref={navigation.root} aria-label={heading} className="space-y-3 text-sm text-muted-foreground">
      <h2
        tabIndex={-1}
        data-history-return-heading
        className="scroll-my-28 font-heading text-2xl font-semibold text-foreground"
      >
        {heading}
      </h2>
      {request && session.state === 'signed-out' && admission === 'denied' ? (
        <a
          href={websiteSignInHref(address ? fieldsHref(path, address.fieldId) : sharedManagedHref(path, query ?? {}))}
          className={directoryPaging}
        >
          {m.rcm_sign_in()}
        </a>
      ) : admission === 'unknown' || (enabled && (loaded.isPending || loaded.isFetching)) ? (
        <p role="status">{m.realm_shelf_loading()}</p>
      ) : (
        <>
          <p role="status">{stale ? (fields ? m.rcfd_unavailable() : m.realm_shelf_stale()) : m.rcm_denied()}</p>
          {(stale || unavailable) && result?.kind !== 'denied' ? (
            <div
              className="flex flex-wrap items-center gap-x-4 gap-y-2"
              onClick={navigation.visit}
              onAuxClick={navigation.guard}
              onContextMenu={navigation.guard}
            >
              {stale ? (
                <a
                  href={fields ? fieldsHref(path) : query?.cursor ? sharedManagedHref(path, query) : managedHref(path)}
                  data-history-return-key="restart"
                  data-discovery-focus={fields ? 'fields' : 'results'}
                  className={directoryPaging}
                >
                  {fields ? m.rcfd_all() : m.realm_shelf_restart()}
                </a>
              ) : (
                <Button className="ui-control-sm" size="sm" variant="outline" onClick={reload}>
                  {m.realm_shelf_retry()}
                </Button>
              )}
              <a
                className={textLink}
                href={classificationHref(path)}
                data-history-return-key="linked"
                data-discovery-focus="classification"
              >
                {m.realm_linked_subjects()}
              </a>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
