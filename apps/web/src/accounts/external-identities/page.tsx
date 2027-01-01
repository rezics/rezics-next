import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ArrowUpRight, CheckCircle2, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../search/visited-pages';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { readerSessionSource, type ReaderSessionSource } from '../../reader/lifetime';
import { threadLocation } from '../../threads/thread-href';
import { useSession } from '../../session/query';
import { websiteSignInHref, websiteSignUpHref } from '../../session/return-target';
import { SessionUnavailablePrompt } from '../../session/private-page';
import { PageHeading } from '../../shell/page-heading';
import { PendingPage } from '../../shell/pending';
import { AccountConfirmationDialog } from '../confirmation-dialog';
import { AccountReference } from '../intervention-identity';
import type { Connection, Contribution, Request, Response } from './contract';
import { startTelegramLink, takeTelegramReturn } from './telegram';

function postLink(post: Contribution) {
  return threadLocation(getLocale(), { id: post.threadId, title: post.title }, undefined, post.postId);
}

export function ExternalIdentities() {
  const client = useQueryClient();
  const session = useSession();
  const source = readerSessionSource(client);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const path = '/' + getLocale() + '/external-identities';
  useEffect(() => {
    if (session.state === 'signed-out' || session.state === 'unavailable') takeTelegramReturn(null);
  }, [session.state]);
  if (session.state === 'unavailable') return <SessionUnavailablePrompt />;
  if (session.state === 'unknown' || !source.read()) return <PendingPage />;
  return (
    <article className="mx-auto w-full min-w-0 max-w-3xl space-y-6 pb-12 wrap-anywhere">
      <header className="space-y-2">
        {session.state === 'signed-in' && (
          <a
            href={'/' + getLocale() + '/settings#verification'}
            className="inline-flex ui-control items-center gap-2 text-sm text-muted-foreground hover:text-foreground hover:underline"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            {m.settings_heading()}
          </a>
        )}
        <PageHeading>{m.external_identities_title()}</PageHeading>
        {session.state === 'signed-in' && session.subject && (
          <AccountReference id={session.subject} label={m.managed_your_account()} />
        )}
      </header>
      {session.state === 'signed-in' && session.subject && session.csrfToken ? (
        <Workspace
          key={session.subject + ':' + revision}
          viewer={session.subject}
          csrf={session.csrfToken}
          source={source}
          revision={revision}
        />
      ) : (
        <section className="space-y-4">
          <p>{m.external_identities_intro()}</p>
          <div className="flex flex-wrap items-center gap-4">
            <a
              className="ui-control inline-flex items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground"
              href={websiteSignInHref(path)}
            >
              {m.account_sign_in()}
            </a>
            <a className="ui-control inline-flex items-center text-sm underline" href={websiteSignUpHref(path)}>
              {m.account_action_create_account()}
            </a>
          </div>
        </section>
      )}
    </article>
  );
}
type Status = Extract<Response, { kind: 'status' }>;
type Posts = Extract<Response, { kind: 'posts' }> & { pages: CursorPage[] };
type Decision =
  | { kind: 'claim'; post: Contribution; connection: Connection; posts: Posts }
  | { kind: 'unlink'; connection: Connection };

function Workspace({
  viewer,
  csrf,
  source,
  revision,
}: {
  viewer: string;
  csrf: string;
  source: ReaderSessionSource;
  revision: number;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [posts, setPosts] = useState<Posts | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [error, setError] = useState(false);
  const [claimed, setClaimed] = useState<Contribution | null>(null);
  const mount = useRef<AbortController | null>(null);
  const running = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const current = useCallback(
    () => source.snapshot() === revision && source.read()?.subject === viewer && source.read()?.csrfToken === csrf,
    [source, revision, viewer, csrf],
  );

  const run = useCallback(
    async (action: 'enter' | 'refresh' | Decision | { kind: 'page'; pages: CursorPage[]; linkId: string }) => {
      const controller = mount.current;
      if (!controller || controller.signal.aborted || running.current || !current()) return;
      running.current = true;
      setBusy(true);
      setError(false);
      setUnconfirmed(false);
      setDecision(null);
      setClaimed(null);
      const active = () => !controller.signal.aborted && current();
      const request = async (request: Request) => {
        const { externalIdentities } = await import('./actions');
        if (!active()) throw new Error('Session changed');
        const result = await externalIdentities({
          data: { viewer, request },
          signal: controller.signal,
          headers: { 'X-CSRF-Token': csrf },
        });
        if (!active()) throw new Error('Session changed');
        return result;
      };
      const change = async (message: Extract<Request, { op: 'link' | 'unlink' | 'claim' }>) => {
        const result = await request(message).catch(() => null);
        if (!active() || result?.kind === 'failed') throw new Error('Change unavailable');
        if (result?.kind === 'changed') return true;
        setStatus(null);
        setPosts(null);
        setUnconfirmed(true);
        return false;
      };
      const readPage = async (linkId: string, pages: CursorPage[], before = pages.at(-1)?.cursor) => {
        const page = await request({ op: 'page', linkId, ...(before ? { before } : {}) });
        if (page.kind !== 'posts') throw new Error('Missing page');
        setPosts({ ...page, pages });
      };
      try {
        if (typeof action === 'object' && action.kind === 'page') {
          await readPage(action.linkId, action.pages);
          heading.current?.focus();
          return;
        }
        let previous: Connection | undefined;
        let pages = firstCursorPage();
        let uncertainLink = false;
        if (action === 'enter') {
          const callback = takeTelegramReturn(viewer);
          if (callback) uncertainLink = !(await change(callback));
        } else if (typeof action === 'object') {
          const key = crypto.randomUUID();
          previous = action.connection;
          const { linkId } = previous;
          if (action.kind === 'unlink') {
            await change({ op: 'unlink', key, linkId });
          } else {
            const { postId, threadId, revisionId } = action.post;
            pages = action.posts.pages;
            if (await change({ op: 'claim', key, linkId, postId, threadId, revisionId })) {
              setClaimed(action.post);
              const remaining = action.posts.items.filter((row) => row.postId !== postId);
              setPosts({ ...action.posts, items: remaining });
              // An emptied page stays at its displayed position. Earlier pages retain their own addresses.
              if (!remaining.length && action.posts.next) await readPage(linkId, pages, action.posts.next);
              return;
            }
          }
        }
        const data = await request({ op: 'list' });
        if (data.kind !== 'status') throw new Error('Missing status');
        setStatus(data);
        setPosts(null);
        if (!data.telegram || uncertainLink || (previous && data.telegram.linkId !== previous.linkId)) return;
        await readPage(data.telegram.linkId, pages);
      } catch {
        if (active()) {
          setError(true);
          setStatus(null);
          setPosts(null);
        }
      } finally {
        if (active()) {
          running.current = false;
          setBusy(false);
        }
      }
    },
    [current, csrf, viewer],
  );
  useEffect(() => {
    const controller = new AbortController();
    mount.current = controller;
    const stop = source.subscribe(() => {
      if (!current()) controller.abort();
    });
    queueMicrotask(() => {
      if (!controller.signal.aborted) void run('enter');
    });
    return () => {
      controller.abort();
      stop();
    };
  }, [source, current, run]);
  const telegram = status?.telegram;
  const fmt = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <div aria-busy={busy} className="space-y-6">
      {unconfirmed && (
        <p role="status" className="font-medium">
          {m.external_identities_unconfirmed()}
        </p>
      )}
      {claimed && !status && <p role="status">{m.external_identities_claimed()}</p>}
      {error && (
        <div role="alert" className="space-y-3">
          <p>{m.external_identities_failed()}</p>
          <Button className="ui-control" variant="outline" onClick={() => void run('refresh')}>
            {m.external_identities_reload()}
          </Button>
        </div>
      )}
      {!status && !error && <p role="status">{m.access_loading()}</p>}
      {status && !telegram && (
        <section className="space-y-4">
          <p>{m.external_identities_intro()}</p>
          {status.authorizeUrl ? (
            <Button
              className="ui-control"
              disabled={busy}
              onClick={() => {
                try {
                  if (current()) startTelegramLink(viewer, status.authorizeUrl!);
                } catch {
                  setError(true);
                  setStatus(null);
                }
              }}
            >
              {m.external_identities_link()}
              <ArrowUpRight aria-hidden="true" />
            </Button>
          ) : (
            <p className="text-muted-foreground">{m.external_identities_disabled()}</p>
          )}
        </section>
      )}
      {telegram && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y py-3">
            <div className="flex min-w-0 items-center gap-2">
              <CheckCircle2 aria-hidden="true" className="size-5 shrink-0 text-primary" />
              <div>
                <p className="font-medium">{m.external_identities_linked()}</p>
                <time className="text-sm text-muted-foreground" dateTime={telegram.linkedAt}>
                  {fmt.format(new Date(telegram.linkedAt))}
                </time>
              </div>
            </div>
            <Button
              disabled={busy}
              className="ui-control"
              variant="outline"
              onClick={() => setDecision({ kind: 'unlink', connection: telegram })}
            >
              {m.external_identities_unlink()}
            </Button>
          </div>
          {!posts && !busy ? (
            <Button
              type="button"
              className="ui-control"
              onClick={() => void run({ kind: 'page', linkId: telegram.linkId, pages: firstCursorPage() })}
            >
              {m.external_identities_review()}
            </Button>
          ) : (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 tabIndex={-1} ref={heading} className="text-xl font-semibold scroll-mt-20">
                  {m.external_identities_review()}
                </h2>
                <Button disabled={busy} variant="ghost" className="ui-control" onClick={() => void run('refresh')}>
                  <RotateCw aria-hidden="true" />
                  {m.external_identities_reload()}
                </Button>
              </div>
              {claimed && (
                <p role="status" className="text-sm">
                  {m.external_identities_claimed()} ·{' '}
                  <a href={postLink(claimed)} className="underline">
                    {m.external_identities_open()}
                  </a>
                </p>
              )}
              {!posts ? (
                <p role="status">{m.access_loading()}</p>
              ) : (
                <>
                  {posts.items.length === 0 && (!claimed || posts.next) && (
                    <p className="text-sm text-muted-foreground">
                      {posts.next ? m.external_identities_sparse() : m.external_identities_empty()}
                    </p>
                  )}
                  <ul className="divide-y">
                    {posts.items.map((post) => (
                      <li
                        key={post.postId}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-4 first:pt-0"
                      >
                        <h3 className="font-semibold">
                          <a href={postLink(post)} className="hover:underline">
                            {post.title || m.external_identities_open()}
                          </a>
                        </h3>

                        <time
                          className="col-start-1 row-start-2 text-sm text-muted-foreground"
                          dateTime={post.createdAt}
                        >
                          {fmt.format(new Date(post.createdAt))}
                        </time>
                        <Button
                          className="ui-control col-start-2 row-start-1 row-span-2 max-w-44 whitespace-normal h-auto"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setDecision({ kind: 'claim', post, connection: telegram, posts })}
                        >
                          {m.external_identities_claim()}
                        </Button>
                        <p className="line-clamp-3 whitespace-pre-wrap col-span-2">{post.text}</p>
                      </li>
                    ))}
                  </ul>
                  <VisitedPageNavigation
                    section={m.external_identities_title()}
                    busy={busy}
                    {...cursorPageNavigation(
                      posts.pages,
                      posts.next,
                      (pages) => void run({ kind: 'page', linkId: telegram.linkId, pages }),
                    )}
                  />
                </>
              )}
            </section>
          )}
        </>
      )}
      {decision && (
        <AccountConfirmationDialog
          open
          title={decision.kind === 'claim' ? m.external_identities_claim() : m.external_identities_unlink()}
          description={decision.kind === 'claim' ? m.external_identities_confirm() : m.external_identities_keep()}
          confirmLabel={decision.kind === 'claim' ? m.external_identities_claim() : m.external_identities_unlink()}
          cancelLabel={m.access_cancel()}
          onCancel={() => setDecision(null)}
          onConfirm={() => void run(decision)}
        >
          <AccountReference id={viewer} label={m.managed_your_account()} />
          {decision.kind === 'claim' ? (
            <div className="space-y-2">
              <h3 className="font-semibold">{decision.post.title}</h3>
              <p className="whitespace-pre-wrap text-sm">{decision.post.text}</p>
              <a href={postLink(decision.post)} className="text-sm underline">
                {m.external_identities_open()}
              </a>
            </div>
          ) : (
            <a href={'/' + getLocale() + '/settings#publishing'} className="text-sm underline">
              {m.publishing_heading()}
            </a>
          )}
        </AccountConfirmationDialog>
      )}
    </div>
  );
}
