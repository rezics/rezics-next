import { NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import type { DiscussionLinkInput, DiscussionLinksPage } from '@rezics/client';
import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Link2, Unlink } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { LinkChange } from '../community/realm-community/discussion-links-schema';
import { isSubjectId } from '../community/realm-community/linked-subject-address';
import { managedQuery } from '../community/realm-community/managed-address';
import { readManagedClassifications, setDiscussionLink } from '../community/realm-community/managed-transport';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { readSparseWindows } from '../search/read-sparse-windows';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { advanceTrail, startTrail } from '../search/visited-pages';
import { useAuthoringDeparture } from './authoring-departure';
import { bylineIdentity, timeText } from './byline';
import { openingText, readLinkOpening } from './thread-link-opening';
import { threadLocation } from './thread-href';

type Link = DiscussionLinksPage['links'][number];
type Props = {
  threadId: string;
  title: string | null;
  openingRevisionId: string;
  opening: DocumentSnapshot;
  realmId: string;
  subject: string;
  owner: string;
  csrfToken: string;
  locale: string;
  active: boolean;
  current(): boolean;
  sameReader(): boolean;
  remove?: Link;
  onReview(open: boolean, link?: Link): void;
  observe(target: string, revision: string, relation: Link['relation']): Promise<boolean>;
  compare(target: string, remove?: Link): Promise<boolean>;
  onFinish(outcome: 'added' | 'removed' | 'reload' | 'denied'): void;
};
type Choice = { id: string; title: string | null; peers?: readonly string[] | undefined };
type Selection = { choice: Choice; openingRevisionId: string };
type Outcome = 'saving' | 'unknown';

function reference(input: string) {
  if (isSubjectId(input)) return input;
  if (!/^(?:https?:\/\/|\/)/iu.test(input)) return;
  try {
    const url = new URL(input, location.origin);
    const id = /^\/(?:[a-z-]+\/)?threads\/([^/]+)(?:\/|$)/iu.exec(url.pathname)?.[1];
    // Only the identity is used. Resolve it against the open Realm with the current credentials.
    return isSubjectId(id) ? id : null;
  } catch {
    return null;
  }
}

export function ThreadLinkEditor(props: Props) {
  const { remove, current, onFinish } = props;
  const [open, setOpen] = useState(false);
  const [status, report] = useState<Outcome>();
  const [review, reviewAgain] = useState<string>();
  const pending = useRef<LinkChange | null>(null);
  const running = useRef(false);
  const mounted = useRef(false);
  const unresolved = status === 'saving' || status === 'unknown';
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function close() {
    pending.current = null;
    props.onReview(false);
    setOpen(false);
    reviewAgain(undefined);
    report(undefined);
    if (status) onFinish('reload');
  }
  const { requestDiscard } = useAuthoringDeparture(
    unresolved,
    unresolved,
    JSON.stringify([props.subject, props.threadId, remove?.linkId]),
    close,
    undefined,
    undefined,
    {
      title: m.tlink_leave(),
      unsaved: m.rfm_pending(),
      pending: m.rfm_pending(),
      discardTitle: m.tlink_leave(),
      discardPending: m.rfm_pending(),
      discardAction: m.realm_appearance_discard(),
    },
  );
  function cancel() {
    if (running.current) return;
    if (unresolved) requestDiscard(close);
    else close();
  }
  async function save(target: Selection, relation: DiscussionLinkInput['relation']) {
    if (running.current || !current()) return;
    const command = pending.current ?? {
      key: crypto.randomUUID(),
      subject: props.subject,
      realmId: props.realmId,
      threadId: props.threadId,
      openingRevisionId: props.openingRevisionId,
      targetId: target.choice.id,
      targetOpeningRevisionId: target.openingRevisionId,
      relation,
      ...(remove ? { removeLinkId: remove.linkId } : {}),
    };
    running.current = true;
    pending.current = command;
    report('saving');
    const outcome = await setDiscussionLink({ data: command, headers: { 'X-CSRF-Token': props.csrfToken } }).catch(
      () => 'unknown' as const,
    );
    if (!mounted.current || !props.sameReader()) {
      running.current = false;
      return;
    }
    // A missing link on this page cannot prove a removal.
    const observed =
      outcome === 'unknown' &&
      !remove &&
      (await props.observe(command.targetId, command.targetOpeningRevisionId, command.relation));
    if (observed || outcome !== 'unknown') pending.current = null;
    const retryable = outcome === 'conflict' && (await props.compare(target.choice.id, remove));
    running.current = false;
    if (!mounted.current || !props.sameReader()) return;
    if (outcome === 'unknown' && !observed) return report('unknown');
    report(undefined);
    reviewAgain(retryable ? target.choice.id : undefined);
    if (retryable) return;
    props.onReview(false);
    setOpen(false);
    if (outcome !== 'conflict' && !observed) onFinish(outcome === 'denied' ? 'denied' : remove ? 'removed' : 'added');
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) cancel();
        else if (current()) {
          props.onReview(true, remove);
          setOpen(true);
        }
      }}
    >
      {remove ? (
        <DialogTrigger
          render={<Button type="button" variant="ghost" size="icon-sm" className="ui-control shrink-0" />}
          aria-label={m.tlink_remove_named({ title: remove.title || m.threads_untitled() })}
          title={m.tlink_remove()}
        >
          <Unlink aria-hidden className="size-4" />
        </DialogTrigger>
      ) : (
        <DialogTrigger render={<Button type="button" variant="outline" size="sm" className="ui-control" />}>
          <Link2 aria-hidden className="size-4" />
          {m.tlink_add()}
        </DialogTrigger>
      )}
      {open && (
        <DialogContent
          showCloseButton={false}
          className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto max-sm:p-4 sm:max-w-lg sm:has-[[data-comparison]]:max-w-3xl"
        >
          <DialogHeader>
            <DialogTitle>{remove ? m.tlink_remove() : m.tlink_add()}</DialogTitle>
            <DialogDescription>{m.tlink_help()}</DialogDescription>
          </DialogHeader>
          <LinkForm {...props} reviewAgain={review} status={status} cancel={cancel} save={save} />
        </DialogContent>
      )}
    </Dialog>
  );
}

const first = { cursor: undefined as string | undefined, trail: startTrail(undefined) };

function LinkForm({
  owner,
  subject,
  realmId,
  locale,
  threadId,
  title,
  opening,
  remove,
  active,
  current,
  cancel,
  save,
  status,
  reviewAgain,
}: Props & {
  reviewAgain: string | undefined;
  status: Outcome | undefined;
  cancel(): void;
  save(target: Selection, relation: DiscussionLinkInput['relation']): Promise<void>;
}) {
  const [text, setText] = useState('');
  const [query, search] = useState('');
  const [position, move] = useState(first);
  const [chosen, choose] = useState<Choice & { revision?: string; fromList?: boolean }>();
  const [decision, change] = useState<{ id: string; revision: string; relation: Link['relation'] }>();
  const [restoring, restore] = useState<string>();
  const rowButton = useRef<HTMLButtonElement>(null);
  const checking = useRef<symbol | null>(null);
  const view = useRef<HTMLAnchorElement>(null);
  const restoreView = useRef(false);
  const [invalid, warn] = useState<string>();
  const { cursor, trail } = position;
  const field = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const review = useRef<HTMLDListElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const submitted = text.trim() === query;
  const selected = chosen?.id;
  const lookup = useQuery({
    queryKey: ['thread-link-target', owner, threadId, selected, query, cursor],
    enabled: active && !remove && (!!selected || submitted) && !status,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const {
        value: result,
        reason,
        cursor: address,
      } = await readSparseWindows({
        cursor: selected ? null : (cursor ?? null),
        signal,
        current,
        prior: trail.prior,
        read: (address, signal) =>
          readManagedClassifications({
            data: {
              subject,
              realmId,
              locale,
              ...(selected
                ? { threadId: selected }
                : { ...(query ? { query } : {}), ...(address ? { cursor: address } : {}) }),
            },
            signal,
          }),
        next: (value) =>
          !selected &&
          value.kind === 'ready' &&
          value.page.canManage &&
          value.page.coverage === 'current' &&
          value.page.discussions.every((row) => row.id === threadId)
            ? value.page.nextCursor
            : null,
      });
      signal.throwIfAborted();
      const candidate = selected && result.kind === 'ready' && result.page.canManage && result.page.thread;
      const preview = candidate && current() ? await readLinkOpening(candidate, realmId, subject, signal) : null;
      return { result, preview, cycle: reason === 'cycle', address: address ?? undefined };
    },
  });
  const result = lookup.data?.result;
  const visibleCursor = lookup.data?.address ?? cursor;
  const preview = lookup.data?.preview;
  const page =
    result?.kind === 'ready' && result.page.canManage && lookup.fetchStatus === 'idle' && !lookup.isError
      ? result.page
      : null;
  const candidate = page?.thread;
  const changed =
    candidate &&
    (preview?.changed ||
      (chosen?.revision && chosen.revision !== candidate.openingRevisionId) ||
      (chosen?.fromList && chosen.title !== candidate.title));
  const target = remove ?? (preview && !changed ? candidate : null);
  const relation =
    remove?.relation ??
    (decision && decision.id === target?.id && decision.revision === target.openingRevisionId
      ? decision.relation
      : null);
  const selection = target && {
    choice: { id: target.id, title: target.title, peers: chosen?.peers },
    openingRevisionId: target.openingRevisionId,
  };
  const rows = page?.discussions.filter((row) => row.id !== threadId) ?? [];
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.title],
  );
  useLayoutEffect(() => {
    if (!active) return;
    if (status || invalid || (selected && !lookup.isFetching && !target)) message.current?.focus();
    else if (target) {
      if (chosen && !chosen.revision) choose({ ...chosen, revision: target.openingRevisionId });
      if (restoreView.current && view.current) view.current.focus();
      else review.current?.focus();
    } else if (restoring && !selected && (!submitted || !lookup.isFetching)) {
      (rowButton.current ?? searchInput.current)?.focus();
      restore(undefined);
    }
  }, [active, selected, target?.id, status, invalid, lookup.isFetching, submitted, restoring]);

  // A fresh read is cancellable. Only an unchanged pair can become a pending write.
  useLayoutEffect(
    () => () => {
      checking.current = null;
    },
    [selected, active],
  );
  async function confirm() {
    if (!selection || !relation || !current() || checking.current) return;
    if (!remove && !status) {
      const attempt = Symbol();
      checking.current = attempt;
      const fresh = await lookup.refetch();
      if (checking.current !== attempt) return;
      checking.current = null;
      const value = fresh.data?.result;
      const other = value?.kind === 'ready' && value.page.canManage ? value.page.thread : null;
      if (
        fresh.fetchStatus !== 'idle' ||
        fresh.isError ||
        !fresh.data?.preview ||
        fresh.data.preview.changed ||
        other?.id !== selection.choice.id ||
        other.openingRevisionId !== selection.openingRevisionId ||
        other.title !== selection.choice.title ||
        other.boardId !== candidate?.boardId ||
        !current()
      )
        return;
    }
    await save(selection, relation);
  }

  function submit() {
    if (!current()) return;
    const input = text.trim();
    const id = reference(input);
    if (id === threadId) return warn(m.tlink_self());
    if (id === null) return warn(m.tlink_unavailable());
    if (id) return choose({ id, title: null });
    const term = managedQuery(input);
    if (input && !term) return warn(m.rcm_search_invalid());
    setText(term ?? '');
    search(term ?? '');
    move(first);
    if (submitted && !cursor) void lookup.refetch();
  }

  const busy = status === 'saving' || status === 'unknown';
  const warning =
    status === 'unknown'
      ? m.rfm_unknown()
      : status === 'saving'
        ? m.realm_shelf_loading()
        : (invalid ?? (selection && reviewAgain === selection.choice.id ? m.tlink_failed() : undefined));
  const source = { id: threadId, title };
  const pair =
    target &&
    identityPeers(
      [source, target],
      (row) => row.id,
      (row) => [row.title],
    );
  function name(item: Choice, label: string, text?: string, byline?: string) {
    const ids = pair?.get(item.id) ?? item.peers;
    return (
      <div className="min-w-0">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="font-medium wrap-anywhere">
          <bdi>{item.title || m.threads_untitled()}</bdi>
          {(!item.title || ids) && <ResourceIdentifier value={item.id} label={label} peers={ids ?? []} />}
        </dd>
        {byline && (
          <dd className="text-muted-foreground wrap-anywhere">
            <bdi>{byline}</bdi>
          </dd>
        )}
        {text !== undefined && (
          <dd className="mt-1.5 wrap-anywhere whitespace-pre-line" dir="auto">
            {text ? <OpeningExcerpt text={text} /> : m.tlink_no_text()}
          </dd>
        )}
      </div>
    );
  }
  const comparison =
    selection && !remove && preview && !preview.changed && !status && result?.kind === 'ready'
      ? {
          text: preview.text,
          byline: [preview.author, timeText(preview.at, result.now, locale)].filter(Boolean).join(' · '),
        }
      : undefined;
  if (!active) return <p role="status">{m.realm_shelf_loading()}</p>;
  return (
    <>
      {!status && (
        <dl
          ref={review}
          tabIndex={-1}
          data-comparison={comparison ? true : undefined}
          className="grid min-w-0 gap-3 rounded-lg bg-muted/50 p-3 outline-none sm:data-comparison:grid-cols-2"
        >
          {name(source, m.tlink_this(), comparison ? openingText(opening) : undefined)}
          {selection && name(selection.choice, m.tlink_other(), comparison?.text, comparison?.byline)}
        </dl>
      )}
      {!selected && !remove && (
        <form
          className="min-w-0 space-y-1.5"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label htmlFor={field}>{m.tlink_search()}</label>
          <div className="flex min-w-0 gap-2">
            <Input
              ref={searchInput}
              type="search"
              id={field}
              value={text}
              maxLength={8192}
              autoComplete="off"
              onChange={(event) => {
                setText(event.target.value);
                warn(undefined);
              }}
            />
            <Button type="submit" className="ui-control">
              {m.search_submit()}
            </Button>
          </div>
        </form>
      )}
      {!status &&
        (selected || submitted || remove) &&
        !invalid &&
        (selection ? (
          <>
            {!remove && (
              <RadioGroup
                aria-label={m.tlink_choose()}
                value={relation}
                disabled={busy}
                className="gap-0"
                onValueChange={(value) => {
                  if (!busy && (value === 'related' || value === 'duplicateOf' || value === 'duplicate'))
                    change({ id: selection.choice.id, revision: selection.openingRevisionId, relation: value });
                }}
              >
                {(
                  [
                    ['related', m.tlink_pair()],
                    ['duplicateOf', m.tlink_mark()],
                    ['duplicate', m.tlink_reverse()],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="ui-control flex cursor-pointer items-center gap-3 py-2">
                    <RadioGroupItem value={value} />
                    {label}
                  </label>
                ))}
              </RadioGroup>
            )}
            {remove && relation === 'related' && <p>{m.tlink_related()}</p>}
            {relation && relation !== 'related' && (
              <p className="wrap-anywhere" aria-live="polite">
                <span className="me-2 text-muted-foreground">{m.tlink_original()}</span>
                <bdi>{(relation === 'duplicateOf' ? selection.choice.title : title) || m.threads_untitled()}</bdi>
                {(!title || !selection.choice.title || pair?.has(threadId)) && (
                  <bdi dir="ltr">
                    {' '}
                    ·{' '}
                    {shortenIdentifier(relation === 'duplicateOf' ? selection.choice.id : threadId, [
                      threadId,
                      selection.choice.id,
                    ])}
                  </bdi>
                )}
              </p>
            )}
            <a
              className="ui-control inline-flex w-fit items-center gap-1 underline underline-offset-4"
              ref={view}
              onFocus={() => {
                restoreView.current = true;
              }}
              onBlur={(event) => {
                if (event.relatedTarget) restoreView.current = false;
              }}
              target="_blank"
              rel="noopener noreferrer"
              href={threadLocation(locale, selection.choice)}
              onClick={(event) => {
                if (!current()) event.preventDefault();
              }}
            >
              {m.tlink_view()}
              <ArrowUpRight className="size-4" aria-hidden />
              <span className="sr-only">{m.catalogue_context_new_tab()}</span>
            </a>
          </>
        ) : lookup.isFetching ? (
          <p role="status">{m.realm_shelf_loading()}</p>
        ) : !page || selected ? (
          <div>
            <p ref={message} tabIndex={-1} role="status">
              {changed ? m.tlink_failed() : m.tlink_unavailable()}
            </p>
            {!changed && (
              <Button
                type="button"
                variant="link"
                onClick={() => {
                  if (!selected && visibleCursor && result?.kind === 'stale') move(first);
                  else void lookup.refetch();
                }}
              >
                {m.realm_shelf_retry()}
              </Button>
            )}
          </div>
        ) : (
          <div className="min-w-0 space-y-2">
            {page.coverage !== 'current' && <p role="status">{m.rcm_incomplete()}</p>}
            {rows.length ? (
              <ul className="divide-y" aria-label={m.search_results()}>
                {rows.map((row) => (
                  <li key={row.id}>
                    <button
                      ref={restoring === row.id ? rowButton : undefined}
                      className="block min-h-11 w-full rounded-md px-2 py-2 text-start wrap-anywhere hover:bg-muted"
                      type="button"
                      onClick={() => {
                        if (current())
                          choose({ id: row.id, title: row.title, fromList: true, peers: peers.get(row.id) });
                      }}
                    >
                      <span className="font-medium">
                        <bdi>{row.title || m.threads_untitled()}</bdi>
                      </span>
                      {(!row.title || peers.has(row.id)) && (
                        <bdi dir="ltr"> · {shortenIdentifier(row.id, peers.get(row.id))}</bdi>
                      )}
                      {result?.kind === 'ready' && (
                        <span className="block text-muted-foreground">
                          {[
                            bylineIdentity(result.authors?.[row.authorId])?.name,
                            timeText(row.publishedAt, result.now, locale),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status">
                {!page.fields.length && !page.nextCursor && !cursor ? m.tlink_no_fields() : m.tlink_none()}
              </p>
            )}
            <VisitedPageNavigation
              section={m.search_results()}
              current={visibleCursor}
              trail={trail}
              offered={lookup.data?.cycle ? null : page.nextCursor}
              onSelect={(next, direction) => {
                if (current()) move({ cursor: next, trail: advanceTrail(trail, visibleCursor, next, direction) });
                searchInput.current?.focus();
              }}
            />
          </div>
        ))}
      {warning && (
        <p ref={message} role="status" tabIndex={-1}>
          {warning}
        </p>
      )}
      <DialogFooter className={selected && !busy ? 'flex-wrap max-sm:grid max-sm:grid-cols-2' : 'flex-wrap'}>
        {selected && !busy && (
          <Button
            type="button"
            className="ui-control"
            variant="ghost"
            onClick={() => {
              checking.current = null;
              restore(selected);
              restoreView.current = false;
              choose(undefined);
            }}
          >
            {m.contribute_back()}
          </Button>
        )}
        <Button type="button" className="ui-control" variant="outline" disabled={status === 'saving'} onClick={cancel}>
          {m.action_cancel()}
        </Button>
        {selection && (
          <Button
            type="button"
            className="ui-control col-span-full"
            disabled={status === 'saving' || !relation}
            onClick={() => void confirm()}
          >
            {status === 'unknown' ? m.realm_shelf_retry() : remove ? m.tlink_remove() : m.tlink_add()}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

function OpeningExcerpt({ text }: { text: string }) {
  const start = Array.from(text.slice(0, 481)).slice(0, 240).join('');
  if (start.length === text.length) return <>{text}</>;
  return (
    <NativeTextDisclosure preview={<p>{start}…</p>} moreLabel={m.tlink_more()} lessLabel={m.disclosure_show_less()}>
      <p>{text}</p>
    </NativeTextDisclosure>
  );
}
