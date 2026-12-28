import { archiveOccurrences, findArchiveTurns } from '@rezics/conversation-export';
import type { ConversationDraft, ConversationSummary } from '@rezics/document/conversation';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { useNavigate } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, GitBranch, Search } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { browserSessionOwner } from '../session/browser-state';
import { readDraft } from './actions';
import { archiveExcerpt, type ArchiveFocus } from './archive-occurrence';
import { field, help, Read, row } from './common';

type Destination = { draftId: string; revisionId: string; focus: ArchiveFocus };
export type DraftLookup = { phrase: string; ids: string[]; destination?: Destination };

const limit = 3;

export function DraftFinder({
  items,
  accountId,
  lookup,
  peers,
  remember,
}: {
  items: ConversationSummary[];
  accountId: string;
  lookup: DraftLookup;
  peers: Map<string, readonly string[]>;
  remember: (next: DraftLookup | undefined) => void;
}) {
  const navigate = useNavigate();
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const [submitted, submit] = useState<typeof owner>();
  const active = submitted && submitted === owner;
  const area = useRef<HTMLDivElement>(null);
  const selected = items.filter((item) => lookup.ids.includes(item.id));
  useLayoutEffect(() => {
    const target = area.current?.querySelector<HTMLElement>(active ? 'h3' : 'input[type=search]');
    target?.focus({ preventScroll: true });
    area.current?.scrollIntoView({ block: 'start' });
  }, [active]);
  function open(destination: Destination) {
    if (owner !== browserSessionOwner.getSnapshot()) return;
    // The editor reads the draft again. Only positions travel with this visit.
    flushSync(() => remember({ ...lookup, destination }));
    void navigate({ to: '/studio/conversations', search: { draftId: destination.draftId } });
  }
  const identifier = (item: ConversationSummary) => <ResourceIdentifier value={item.id} peers={peers.get(item.id)} />;
  const canSearch = !!lookup.phrase.trim() && !!selected.length && selected.length <= limit;
  return (
    <div ref={area} className="grid min-w-0 scroll-mt-32 gap-3">
      <div className={row + ' justify-between'}>
        <h3 tabIndex={-1} className="font-semibold outline-none">
          {m.conversation_lookup_title()}
        </h3>
        <Button type="button" variant="ghost" onClick={() => remember(undefined)}>
          {m.conversation_close()}
        </Button>
      </div>
      {active ? (
        <>
          <div className={row}>
            <bdi className="font-medium">“{lookup.phrase}”</bdi>
            <Button type="button" variant="outline" onClick={() => submit(undefined)}>
              {m.contribute_back()}
            </Button>
          </div>
          {selected.map((item) => (
            <section key={item.id} className="grid min-w-0 gap-2 border-t py-3">
              <header className={row + ' justify-between'}>
                <h4 className="min-w-0 flex-1 font-semibold">
                  <span className="text-muted-foreground">#{items.indexOf(item) + 1} · </span>
                  <bdi>{item.title}</bdi>
                </h4>
                {identifier(item)}
              </header>
              <Read load={(signal) => readDraft({ data: { accountId, id: item.id }, signal })}>
                {(draft) => (
                  <DraftMatches
                    summary={item}
                    draft={draft}
                    phrase={lookup.phrase}
                    previous={lookup.destination}
                    open={open}
                  />
                )}
              </Read>
            </section>
          ))}
        </>
      ) : (
        <form
          className="grid min-w-0 gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSearch) submit(owner);
          }}
        >
          <p className={help}>{m.conversation_lookup_scope()}</p>
          <div className="sticky top-[var(--shell-header-height,0px)] z-10 flex min-w-0 items-end gap-2 bg-background py-1">
            <label className={field + ' grow'}>
              {m.conversation_archive_text()}
              <Input
                type="search"
                autoComplete="off"
                spellCheck={false}
                maxLength={256}
                value={lookup.phrase}
                onChange={(event) =>
                  remember({ ids: selected.map((item) => item.id), phrase: event.currentTarget.value })
                }
              />
            </label>
            <Button type="submit" disabled={!canSearch}>
              <Search aria-hidden />
              {m.search_submit()} ({selected.length})
            </Button>
          </div>
          <ul className="divide-y">
            {items.map((item, i) => {
              const checked = selected.includes(item);
              return (
                <li key={item.id} className="flex min-w-0 items-center gap-2">
                  <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
                    <Checkbox
                      checked={checked}
                      disabled={!checked && selected.length >= limit}
                      onCheckedChange={(value) => {
                        const ids = selected.map((row) => row.id);
                        remember({
                          phrase: lookup.phrase,
                          ids: value ? [...ids, item.id] : ids.filter((id) => id !== item.id),
                        });
                      }}
                    />
                    <span className="grid min-w-0 gap-1">
                      <span>
                        <span className="text-muted-foreground">#{i + 1} · </span>
                        <bdi>{item.title}</bdi>
                      </span>
                      <span className={help}>{m.conversation_count({ count: String(item.messageCount) })}</span>
                    </span>
                  </label>
                  {peers.has(item.id) && identifier(item)}
                </li>
              );
            })}
          </ul>
        </form>
      )}
    </div>
  );
}

function DraftMatches({
  summary,
  draft,
  phrase,
  previous,
  open,
}: {
  summary: ConversationSummary;
  draft: ConversationDraft;
  phrase: string;
  previous: Destination | undefined;
  open: (destination: Destination) => void;
}) {
  const { conversation, revisionId, id } = draft;
  const { messages, participants, source } = conversation;
  const hits = useMemo(() => findArchiveTurns([draft], { phrase, query: '', day: '' }), [draft, phrase]);
  const returning = previous?.draftId === id ? previous : undefined;
  const prior = returning?.revisionId === revisionId ? returning.focus : undefined;
  const [index, move] = useState(() =>
    prior
      ? Math.max(
          0,
          hits.findIndex((hit) => messages[hit.turn!]!.id === prior.id),
        )
      : 0,
  );
  const turn = hits[index]?.turn;
  const message = turn === undefined ? undefined : messages[turn];
  const matches = useMemo(() => message && archiveOccurrences(message, phrase), [message, phrase]);
  const [occurrence, step] = useState(() =>
    prior?.passage && matches ? Math.max(0, matches.offsets.indexOf(prior.passage.start)) : 0,
  );
  const changed = (summary.revisionId !== revisionId || (returning && !prior)) && (
    <p role="status" className={help}>
      {m.conversation_lookup_updated()}{' '}
      {summary.title !== conversation.title && <bdi className="block font-medium">{conversation.title}</bdi>}
    </p>
  );
  if (!message || !matches || turn === undefined)
    return (
      <>
        {changed}
        <p role="status">{m.conversation_lookup_empty()}</p>
      </>
    );
  const { offsets, length, text } = matches;
  const passage = { start: offsets[occurrence]!, length };
  const excerpt = archiveExcerpt(text, passage.start, length);
  const speaker = participants.find((person) => person.id === message.participantId)!;
  const parent = message.parentId && messages.findIndex((item) => item.id === message.parentId);
  return (
    <>
      {changed}
      <div className="grid min-w-0 gap-2" aria-live="polite">
        <p className={help}>
          {source && (
            <>
              <bdi>{source}</bdi> ·{' '}
            </>
          )}
          <bdi>{message.generation?.sourceModelName || speaker.displayName}</bdi>
          {message.createdAt && (
            <>
              {' '}
              · <time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString(getLocale())}</time>
            </>
          )}
        </p>
        <p>
          <bdi>
            {excerpt.before}
            <strong>{excerpt.match}</strong>
            {excerpt.after}
          </bdi>
        </p>
        <p className={help}>
          {m.conversation_message()} #{turn + 1}
          {typeof parent === 'number' && (
            <>
              {' '}
              · {m.conversation_parent()} #{parent + 1}
            </>
          )}
        </p>
      </div>
      <div className={row}>
        <Button
          type="button"
          variant="outline"
          onClick={() => open({ draftId: id, revisionId, focus: { id: message.id, passage } })}
        >
          <GitBranch aria-hidden />
          {m.conversation_workspace_branch()} #{turn + 1}
        </Button>
        {offsets.length > 1 && (
          <div className="flex items-center gap-2 text-sm">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={m.editor_workbench_previous_match()}
              onClick={() => step((occurrence + offsets.length - 1) % offsets.length)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <span role="status">
              {m.editor_workbench_match_count({ current: String(occurrence + 1), total: String(offsets.length) })}
            </span>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={m.editor_workbench_next_match()}
              onClick={() => step((occurrence + 1) % offsets.length)}
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
        )}
      </div>
      {hits.length > 1 && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <p className={help}>
            {m.conversation_archive_hits()} · {hits.length}
          </p>
          <CataloguePageNavigation
            className={hits.length === 2 ? 'min-w-36 flex-1 justify-start' : 'justify-start'}
            page={index + 1}
            pages={hits.length}
            onPageChange={(n) => {
              move(n - 1);
              step(0);
            }}
            labels={{
              navigation: m.conversation_archive_hits(),
              previous: m.conversation_previous(),
              next: m.conversation_next(),
              page: (n) => m.conversation_message() + ' #' + (hits[n - 1]!.turn! + 1),
            }}
          />
        </div>
      )}
    </>
  );
}
