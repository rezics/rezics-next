import { Link, useRouter } from '@tanstack/react-router';
import { identityPeers } from '@rezics/ui/short-identifier';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { FileUp, Search, LockKeyhole, MessageSquareText, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { readSparseWindows } from '../search/read-sparse-windows';
import { SearchProgress } from '../search/search-window/progress';
import { advanceTrail, startTrail, type CursorHistory, type PageMove } from '../search/visited-pages';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { PageHeading } from '../shell/page-heading';
import { readConversations, type Outcome, type Page, type Role } from './actions';
import { readingHref, studioHref } from './addresses';
import { browserSessionOwner } from '../session/browser-state';
import type { DraftPick } from './draft-comparison';
import { DraftFinder, type DraftLookup, type DraftRetention } from './draft-finder';
import { help, Read, row, SubjectLink, textLink, useSubjectLabels } from './common';

export function newPosition(query = '') {
  return {
    query,
    hold: false,
    lookup: undefined as DraftLookup | undefined,
    cursor: undefined as string | undefined,
    trail: startTrail(undefined),
  };
}
type Position = ReturnType<typeof newPosition>;
type List = { accountId: string } | { subjectId: string; role?: Role };

function normalized(title: string, locale: string) {
  return title.normalize('NFKC').trim().toLocaleLowerCase(locale);
}

// Search titles here. The service receives only the selected scope and cursor.
// An active title search offers a stop between every pair of private reads.
function readWindow(scope: List, position: Position, history: CursorHistory | undefined, signal: AbortSignal) {
  const locale = getLocale();
  const query = normalized(position.query, locale);
  const owner = browserSessionOwner.getSnapshot();
  return readSparseWindows<Outcome<Page>>({
    cursor: position.cursor ?? null,
    history,
    prior: position.trail.prior,
    signal,
    current: () => owner === browserSessionOwner.getSnapshot(),
    limit: query || position.hold || position.lookup?.ids.length ? 1 : 4,
    read: async (cursor, signal) => {
      try {
        const result = await readConversations({ data: { ...scope, ...(cursor ? { cursor } : {}) }, signal });
        if (!result.ok || !query) return result;
        const { items, nextCursor } = result.value;
        return {
          ok: true,
          value: { items: items.filter(({ title }) => normalized(title, locale).includes(query)), nextCursor },
        };
      } catch {
        return { ok: false, reason: 'unavailable' };
      }
    },
    next: (result) => (result.ok && !result.value.items.length ? result.value.nextCursor : null),
  });
}

type Continuation = {
  next: string;
  history: CursorHistory | undefined;
  owner: ReturnType<typeof browserSessionOwner.getSnapshot>;
};

type DraftProps = {
  accountId: string;
  position: Position;
  remember: (position: Position) => void;
};

export function Drafts({ accountId, position, remember }: DraftProps) {
  // The first pick belongs to the mounted directory, outside the route's remembered position.
  const [first, keep] = useState<DraftPick>();
  const label = m.conversation_workspace_find();
  const [editing, setEditing] = useState(false);
  function filter(query: string) {
    setEditing(false);
    if (first && position.query === query && !position.cursor) return;
    const next = newPosition(query);
    if (first) next.lookup = { ids: [], phrase: position.lookup?.phrase ?? '' };
    remember(next);
  }
  const preset = useMemo(
    () => ({
      list: {
        query: position.query,
        label,
        scopeLabel: m.nav_drafts(),
        maxLength: 512,
        onDraftChange: (query: string) => setEditing(query.trim() !== position.query),
        onSubmit: (query: string) => filter(query.trim()),
      },
    }),
    [position.query, position.cursor, position.lookup?.phrase, first, label, remember],
  );
  const inHeader = useRegisterHeaderSearchPreset(preset);
  return (
    <>
      <header className="grid gap-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <PageHeading>{m.conversation_workspace_drafts()}</PageHeading>
          <div className={row}>
            <Link preload={false} to="/studio/conversations" search={{ create: 'blank' }} className={buttonVariants()}>
              <Plus aria-hidden />
              {m.conversation_manual()}
            </Link>
            <Link
              preload={false}
              to="/studio/conversations"
              search={{ create: '1' }}
              className={buttonVariants({ variant: 'outline' })}
            >
              <FileUp aria-hidden />
              {m.conversation_import()}
            </Link>
          </div>
        </div>
        <p className={help + ' flex items-start gap-2'}>
          <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden />
          {m.studio_workspace_private_help()}
        </p>
      </header>
      {!inHeader && (
        <Input
          type="search"
          aria-label={label}
          placeholder={label}
          maxLength={512}
          key={'input-' + position.query}
          defaultValue={position.query}
          onChange={(event) => preset.list.onDraftChange(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing)
              preset.list.onSubmit(event.currentTarget.value);
          }}
        />
      )}
      {position.query && (
        <div className={row}>
          <bdi className="min-w-0 font-medium">{position.query}</bdi>
          <Button type="button" size="sm" variant="ghost" onClick={() => filter('')}>
            <X aria-hidden />
            {m.header_search_clear()}
          </Button>
        </div>
      )}
      <ConversationList
        editing={editing}
        retention={{ first, keep }}
        key={position.query}
        scope={{ accountId }}
        position={position}
        remember={remember}
      />
    </>
  );
}

function ConversationList({
  editing = false,
  retention,
  scope,
  position,
  remember,
}: {
  retention?: DraftRetention;
  editing?: boolean;
  scope: List;
  position: Position;
  remember: (position: Position) => void;
}) {
  const [requested, request] = useState<Position>();
  const [attempt, restart] = useState(0);
  const [continuation, continueFrom] = useState<Continuation>();
  const target = requested ?? position;
  function visit(next?: Position) {
    request(next ?? { ...position, hold: true });
    continueFrom(undefined);
    restart((value) => value + 1);
  }
  async function load(signal: AbortSignal): Promise<Outcome<Page>> {
    const owner = browserSessionOwner.getSnapshot();
    const window = await readWindow(scope, target, continuation?.history, signal);
    signal.throwIfAborted();
    if (window.cursor !== (target.cursor ?? null)) request({ ...target, cursor: window.cursor ?? undefined });
    const result = window.value;
    if (!result.ok) {
      continueFrom(undefined);
      return result;
    }
    const next = result.value.nextCursor;
    const available = next && window.reason !== 'cycle' && !target.trail.prior.includes(next) && next !== window.cursor;
    const follow =
      available && target.query && !target.hold && !target.lookup?.ids.length && !result.value.items.length;
    continueFrom(follow && next ? { next, history: window.history, owner } : undefined);
    return next && !available ? { ok: true, value: { ...result.value, nextCursor: null } } : result;
  }
  const results = useRef<HTMLElement>(null);
  function move(cursor: string | undefined, direction: PageMove) {
    visit({
      ...position,
      hold: direction === 'previous',
      lookup: position.lookup && { phrase: position.lookup.phrase, ids: [] },
      cursor,
      trail: advanceTrail(position.trail, position.cursor, cursor, direction),
    });
    results.current?.focus({ preventScroll: true });
    results.current?.scrollIntoView({ block: 'start' });
  }
  const personal = 'accountId' in scope;
  return (
    <section
      ref={results}
      tabIndex={-1}
      aria-label={personal ? m.conversation_workspace_drafts() : m.conversation_title()}
      className="grid min-w-0 scroll-mt-24 gap-3 focus:outline-none"
    >
      <Read
        key={attempt}
        load={load}
        restart={target.cursor ? () => move(undefined, 'first') : undefined}
        {...(personal && { pending: m.studio_workspace_loading() })}
        refresh={!continuation}
        recovery={
          <>
            {requested && (
              <Button variant="ghost" onClick={() => visit()}>
                {m.contribute_back()}
              </Button>
            )}
            {target.cursor && (
              <Button variant="ghost" onClick={() => move(undefined, 'first')}>
                {m.library_collections_first_page()}
              </Button>
            )}
          </>
        }
      >
        {(page) =>
          continuation ? null : (
            <Rows
              retention={retention}
              page={page}
              accountId={'accountId' in scope ? scope.accountId : undefined}
              position={target}
              rememberLookup={(lookup) => remember({ ...target, lookup })}
              move={move}
              commit={() => {
                if (requested) {
                  remember(requested);
                  request(undefined);
                }
              }}
            />
          )
        }
      </Read>
      {continuation && (
        <div className={row} role="group" aria-label={m.conversation_workspace_more()}>
          <SearchProgress
            receipt={continuation}
            limit={31}
            suspended={editing}
            canRead={() => continuation.owner === browserSessionOwner.getSnapshot()}
            progress={<span role="status">{m.studio_workspace_loading()}</span>}
            read={() => {
              request({ ...target, cursor: continuation.next });
              restart((value) => value + 1);
            }}
          />
          {!!target.trail.prior.length && (
            <Button variant="ghost" onClick={() => visit()}>
              {m.contribute_back()}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
function Rows({
  retention,
  page: { items, nextCursor },
  accountId,
  position,
  move,
  commit,
  rememberLookup,
}: {
  retention: DraftRetention | undefined;
  page: Page;
  accountId: string | undefined;
  position: Position;
  move: (cursor: string | undefined, direction: PageMove) => void;
  commit: () => void;
  rememberLookup: (lookup: DraftLookup | undefined) => void;
}) {
  const locale = getLocale();
  const { query, trail, cursor } = position;
  const personal = !!accountId;
  const router = useRouter();
  const list = useRef<HTMLUListElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreTrigger = useRef(false);
  useEffect(() => {
    if (restoreTrigger.current) {
      restoreTrigger.current = false;
      trigger.current?.focus();
    }
  }, [position.lookup]);
  useEffect(() => {
    if (accountId && list.current) restoreHistoryReturnFocus(router, 'own-drafts', list.current, accountId);
  }, [router, accountId, items]);
  const peers = identityPeers(
    items,
    (item) => item.id,
    (item) => [item.title, item.messageCount],
  );
  useEffect(() => commit(), [commit]);
  const pager = (footer = false) => (
    <VisitedPageNavigation
      trail={trail}
      current={cursor}
      offered={nextCursor}
      section={personal ? m.nav_drafts() : m.conversation_title()}
      onSelect={move}
      footer={footer}
    />
  );
  return (
    <>
      {pager()}
      {!items.length && (
        <div className="grid justify-items-start gap-2 border-t py-6">
          <p role="status" className="font-medium">
            {query
              ? m.conversation_workspace_no_match()
              : cursor || nextCursor
                ? m.entitlements_page_empty()
                : m.conversation_empty()}
          </p>
          {personal && !query && !cursor && !nextCursor && <p className={help}>{m.conversation_workspace_blank()}</p>}
        </div>
      )}
      {accountId && items.length > 0 && !position.lookup && (
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          ref={trigger}
          onClick={() => rememberLookup({ phrase: '', ids: [] })}
        >
          <Search aria-hidden />
          {m.conversation_lookup_title()}
        </Button>
      )}
      {accountId && retention && (items.length > 0 || retention.first) && position.lookup ? (
        <DraftFinder
          retention={retention}
          key={JSON.stringify(items.map((item) => [item.id, item.revisionId]))}
          items={items}
          accountId={accountId}
          lookup={position.lookup}
          peers={peers}
          remember={(lookup) => {
            restoreTrigger.current = !lookup;
            if (!lookup) retention.keep(undefined);
            rememberLookup(lookup);
          }}
        />
      ) : (
        <ul className="divide-y" ref={list}>
          {items.map((item) => {
            const label = (
              <>
                <MessageSquareText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="grid min-w-0 flex-1 gap-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
                  <bdi className="min-w-0 font-medium group-hover:underline">{item.title}</bdi>
                  <span className={help + ' shrink-0'}>
                    {m.conversation_count({ count: String(item.messageCount) })}
                  </span>
                </span>
              </>
            );
            const style = 'group flex min-h-14 min-w-0 flex-1 items-center gap-3 py-3';
            return (
              <li className="flex min-w-0 items-center gap-2" key={item.id}>
                {personal ? (
                  <Link
                    className={style}
                    to="/studio/conversations"
                    search={{ draftId: item.id }}
                    preload={false}
                    data-history-return-key={item.id}
                    onClick={(event) => rememberHistoryReturnFocus(router, 'own-drafts', event, accountId)}
                  >
                    {label}
                  </Link>
                ) : (
                  <a className={style} href={readingHref(locale, item)}>
                    {label}
                  </a>
                )}
                {peers.has(item.id) && <ResourceIdentifier value={item.id} peers={peers.get(item.id)} />}
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 8 && pager(true)}
    </>
  );
}

export function AuthorEntry() {
  return (
    <a href={studioHref(getLocale()) + '?create=blank'} className={textLink}>
      <Plus aria-hidden="true" className="size-4" />
      {m.conversation_create()}
    </a>
  );
}

export function SubjectConversations({ subjectId, role }: { subjectId: string; role?: Role }) {
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  return (
    <SubjectList
      key={JSON.stringify([owner.revision, subjectId, role])}
      subjectId={subjectId}
      {...(role ? { role } : {})}
    />
  );
}

function SubjectList({ subjectId, role }: { subjectId: string; role?: Role }) {
  const labels = useSubjectLabels([subjectId], true);
  const [position, remember] = useState(() => newPosition());
  const base = '/' + getLocale() + '/conversations?subjectId=' + encodeURIComponent(subjectId);
  const filters = [
    [undefined, m.conversation_all()],
    ['about', m.conversation_about()],
    ['generatedBy', m.conversation_generated()],
    ['participant', m.conversation_participant()],
    ['application', m.conversation_app()],
  ] as const;
  return (
    <>
      <header>
        <SubjectLink labels={labels} id={subjectId} fallback={m.knowledge_private_subject()} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageHeading>{m.conversation_title()}</PageHeading>
          <AuthorEntry />
        </div>
      </header>
      <nav className={row} aria-label={m.conversation_title()}>
        {filters.map(([name, label]) => (
          <a
            key={name ?? ''}
            className={textLink + ' aria-[current=page]:underline'}
            aria-current={role === name ? 'page' : undefined}
            href={name ? base + '&role=' + name : base}
          >
            {label}
          </a>
        ))}
      </nav>
      <ConversationList scope={{ subjectId, ...(role ? { role } : {}) }} position={position} remember={remember} />
    </>
  );
}
