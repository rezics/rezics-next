import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { archiveOccurrences, findArchiveTurns } from '@rezics/conversation-export';
import type { ConversationDraft, ConversationSummary } from '@rezics/document/conversation';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { useNavigate } from '@tanstack/react-router';
import { Check, ChevronLeft, ChevronRight, GitBranch, GitCompare, Search } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { browserSessionOwner, type BrowserSessionOwnerSnapshot } from '../session/browser-state';
import { readDraft, type Failure } from './actions';
import { archiveExcerpt, type ArchiveFocus } from './archive-occurrence';
import { DraftChoices, RemoveChoice, choiceLabel, type DraftPick, type MatchExcerpt } from './draft-comparison';
import { failure, field, help, Read, row } from './common';

type Destination = { draftId: string; revisionId: string; focus: ArchiveFocus };
export type DraftLookup = { phrase: string; ids: string[]; destination?: Destination };

export type DraftRetention = {
  first: DraftPick | undefined;
  keep: (first: DraftPick | undefined) => void;
};

const limit = 3;

export function DraftFinder({
  items,
  accountId,
  lookup,
  retention,
  peers,
  remember,
}: {
  items: ConversationSummary[];
  accountId: string;
  lookup: DraftLookup;
  retention: DraftRetention;
  peers: Map<string, readonly string[]>;
  remember: (next: DraftLookup | undefined) => void;
}) {
  const navigate = useNavigate();
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  // Only a branch the reader opened from this exact submitted selection can resume it.
  const resume =
    lookup.destination &&
    lookup.ids.includes(lookup.destination.draftId) &&
    lookup.ids.length <= limit &&
    !!lookup.phrase.trim() &&
    items.some((item) => lookup.destination?.draftId === item.id);
  const [resuming, setResuming] = useState(!!resume);
  const [submitted, submit] = useState<typeof owner>();
  useVisibleRead(owner, resuming ? 0 : null, () => {
    if (resume && owner === browserSessionOwner.getSnapshot()) submit(owner);
    setResuming(false);
  });
  const active = submitted && submitted === owner;
  const area = useRef<HTMLDivElement>(null);
  const selected = items.filter((item) => lookup.ids.includes(item.id));
  useLayoutEffect(() => {
    if (resuming) return;
    const target = area.current?.querySelector<HTMLElement>(active ? 'h2' : 'input[type=search]');
    target?.focus({ preventScroll: true });
    area.current?.scrollIntoView({ block: 'start' });
  }, [active, resuming]);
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
        <h2 tabIndex={-1} className="font-semibold outline-none">
          {m.conversation_lookup_title()}
        </h2>
        <Button type="button" variant="ghost" onClick={() => remember(undefined)}>
          {m.conversation_close()}
        </Button>
      </div>
      {resuming ? (
        <p role="status">{m.studio_workspace_loading()}</p>
      ) : active ? (
        <>
          <div className={row}>
            <bdi className="font-medium">“{lookup.phrase}”</bdi>
            <Button type="button" variant="outline" onClick={() => submit(undefined)}>
              {m.contribute_back()}
            </Button>
          </div>
          <DraftResults
            key={JSON.stringify([accountId, ...selected.map((item) => item.id)])}
            owner={owner}
            accountId={accountId}
            items={items}
            selected={selected}
            peers={peers}
            lookup={lookup}
            retention={retention}
            open={open}
          />
        </>
      ) : (
        <form
          className="grid min-w-0 gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSearch) submit(owner);
          }}
        >
          {retention.first && (
            <div className="grid min-w-0 justify-items-start gap-1 border-b pb-2">
              <RemoveChoice
                pick={retention.first}
                remove={() => {
                  retention.keep(undefined);
                  area.current?.querySelector<HTMLInputElement>('input[type=search]')?.focus();
                }}
              />
              <p className={help}>
                <bdi>{retention.first.title}</bdi> · {m.conversation_lookup_kept()}
              </p>
            </div>
          )}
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

type Cursor = { hit: number; occurrence: number };

function DraftResults({
  owner,
  accountId,
  items,
  selected,
  peers,
  lookup,
  retention,
  open,
}: {
  owner: BrowserSessionOwnerSnapshot;
  accountId: string;
  items: ConversationSummary[];
  selected: ConversationSummary[];
  peers: Map<string, readonly string[]>;
  lookup: DraftLookup;
  retention: DraftRetention;
  open: (destination: Destination) => void;
}) {
  const [picks, setPicks] = useState<DraftPick[]>(() => (retention.first ? [retention.first] : []));
  const [search] = useState(() => Symbol());
  const first = picks[0];
  useLayoutEffect(() => retention.keep(first), [first, retention.keep]);
  const [returned, restore] = useState<{ pick: DraftPick; excerpt: MatchExcerpt }>();
  const [missing, alertMissing] = useState<Failure>();
  const status = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!returned && !missing) return;
    const frame = requestAnimationFrame(() => {
      status.current?.focus({ preventScroll: true });
      status.current?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [returned, missing]);
  const [failed, setFailed] = useState(new Map<string, Failure>());
  const [positions, setPositions] = useState(new Map<string, Cursor>());
  function move(id: string, position: Cursor) {
    setPositions((current) => new Map(current).set(id, position));
  }
  const area = useRef<HTMLDivElement>(null);
  function focus(id: string) {
    const heading = area.current?.querySelector<HTMLElement>('[data-result="' + id + '"] h3');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'center' });
  }
  function remove(pick: DraftPick) {
    restore(undefined);
    alertMissing(undefined);
    setPicks((current) => current.filter((item) => item.draftId !== pick.draftId));
  }
  function choose(pick: DraftPick) {
    restore(undefined);
    alertMissing(undefined);
    const previous = picks.find((item) => item.draftId === pick.draftId);
    if (previous === pick) remove(pick);
    else if (previous) setPicks(picks.map((item) => (item === previous ? pick : item)));
    else if (picks.length < 2) setPicks([...picks, pick]);
  }
  return (
    <div ref={area} className="grid min-w-0 gap-2">
      <DraftChoices
        owner={owner}
        accountId={accountId}
        picks={
          picks.length === 2 && picks[0]!.search !== picks[1]!.search
            ? [
                { ...picks[0]!, side: 'A' },
                { ...picks[1]!, side: 'B' },
              ]
            : picks
        }
        remove={(pick) => {
          remove(pick);
          if (selected.some((item) => item.id === pick.draftId)) focus(pick.draftId);
          else focus(selected[0]!.id);
        }}
        invalidate={({ pick, reason }) => {
          remove(pick);
          setPositions((current) => {
            const next = new Map(current);
            next.delete(pick.draftId);
            return next;
          });
          setFailed((current) => new Map(current).set(pick.draftId, reason));
        }}
        returnTo={(pick, excerpt) => {
          const id = pick.draftId;
          const inGroup = selected.some((item) => item.id === id);
          if (inGroup && (!excerpt || pick.search === search)) {
            restore(undefined);
            if (excerpt) move(id, { hit: pick.hit, occurrence: pick.occurrence });
            focus(id);
          } else if (excerpt) {
            // Only the verified excerpt returns. Do not mount a fourth searched draft.
            restore({ pick, excerpt });
          } else alertMissing(failed.get(id) ?? 'unavailable');
        }}
      />
      {(returned || missing) && (
        <div ref={status} tabIndex={-1} className="grid min-w-0 justify-items-start gap-2 border-t py-3">
          {returned ? (
            <>
              <h3 className="font-semibold">
                <bdi>{returned.pick.title}</bdi> · {choiceLabel(returned.pick)}
              </h3>
              <bdi>
                {returned.excerpt.before}
                <strong>{returned.excerpt.match}</strong>
                {returned.excerpt.after}
              </bdi>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  open({
                    draftId: returned.pick.draftId,
                    revisionId: returned.pick.revisionId,
                    focus: returned.pick.focus,
                  })
                }
              >
                <GitBranch aria-hidden />
                {m.conversation_workspace_branch()} #{returned.pick.turn + 1}
              </Button>
            </>
          ) : (
            missing && (
              <p role="alert">
                {failure(missing)} {m.conversation_lookup_again()}
              </p>
            )
          )}
        </div>
      )}
      {selected.map((item) => (
        <section key={item.id} data-result={item.id} className="grid min-w-0 gap-2 border-t py-3">
          <header className={row + ' justify-between'}>
            <h3 tabIndex={-1} className="min-w-0 flex-1 font-semibold outline-none">
              <span className="text-muted-foreground">#{items.indexOf(item) + 1} · </span>
              <bdi>{item.title}</bdi>
            </h3>
            <ResourceIdentifier value={item.id} peers={peers.get(item.id)} />
          </header>
          {failed.has(item.id) ? (
            <div className={row}>
              <p role="alert">{failure(failed.get(item.id)!)}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const remaining = new Map(failed);
                  remaining.delete(item.id);
                  setFailed(remaining);
                  focus(item.id);
                }}
              >
                {m.knowledge_retry()}
              </Button>
            </div>
          ) : (
            <Read load={(signal) => readDraft({ data: { accountId, id: item.id }, signal })}>
              {(draft) => (
                <DraftMatches
                  summary={item}
                  draft={draft}
                  phrase={lookup.phrase}
                  position={positions.get(item.id)}
                  search={search}
                  move={(position) => move(item.id, position)}
                  previous={lookup.destination}
                  number={items.indexOf(item)}
                  choose={choose}
                  picks={picks}
                  open={open}
                />
              )}
            </Read>
          )}
        </section>
      ))}
    </div>
  );
}

function DraftMatches({
  position,
  search,
  move,
  number,
  picks,
  choose,
  summary,
  draft,
  phrase,
  previous,
  open,
}: {
  position: Cursor | undefined;
  search: symbol;
  move: (position: Cursor) => void;
  number: number;
  picks: DraftPick[];
  choose: (pick: DraftPick) => void;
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
  const index =
    position?.hit ??
    (prior
      ? Math.max(
          0,
          hits.findIndex((hit) => messages[hit.turn!]!.id === prior.id),
        )
      : 0);
  const turn = hits[index]?.turn;
  const message = turn === undefined ? undefined : messages[turn];
  const matches = useMemo(() => message && archiveOccurrences(message, phrase), [message, phrase]);
  const occurrence =
    position?.occurrence ?? (prior?.passage && matches ? Math.max(0, matches.offsets.indexOf(prior.passage.start)) : 0);
  function step(occurrence: number) {
    move({ hit: index, occurrence });
  }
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
  const destination = { draftId: id, revisionId, focus: { id: message.id, passage } };
  const pick = {
    ...destination,
    search,
    phrase,
    title: conversation.title,
    index: number,
    hit: index,
    turn,
    occurrence,
    total: offsets.length,
  };
  const previousPick = picks.find((item) => item.draftId === id);
  const selected =
    previousPick?.phrase === phrase &&
    previousPick.revisionId === revisionId &&
    previousPick.focus.id === message.id &&
    previousPick.focus.passage.start === passage.start;
  const label = selected
    ? m.facts_result_selected()
    : previousPick
      ? m.conversation_lookup_replace()
      : m.board_compare_action();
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
        <Button type="button" variant="outline" onClick={() => open(destination)}>
          <GitBranch aria-hidden />
          {m.conversation_workspace_branch()} #{turn + 1}
        </Button>
        {(previousPick || picks.length < 2) && (
          <Button
            type="button"
            className="ui-control shrink"
            variant={selected ? 'secondary' : 'outline'}
            aria-pressed={selected}
            aria-label={label + ' · ' + choiceLabel(pick)}
            onClick={() => choose(selected ? previousPick : pick)}
          >
            {selected ? <Check aria-hidden /> : <GitCompare aria-hidden />}
            {label}
          </Button>
        )}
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
            onPageChange={(n) => move({ hit: n - 1, occurrence: 0 })}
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
