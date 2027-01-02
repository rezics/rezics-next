import type { BlogComment, PublishedArticle } from '@rezics/blog';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../../search/visited-pages';
import { AccountActionDialog } from '../../session/account-action-dialog';
import { AuthoringDepartureProvider } from '../../threads/authoring-departure';
import { ReplyEntry } from '../../threads/reply-entry';
import { Confirm } from '../admin/controls';
import { useDeskWindow, useDeskWrite } from '../admin/operations';
import type { BlogReaderProps } from '../bridge';
import { CommentForm } from './comment-form';

type DiscussionProps = Pick<BlogReaderProps, 'state' | 'subject' | 'api' | 'locale'> & {
  article: PublishedArticle;
  enabled: boolean;
  href: string;
};

export function Discussion(props: DiscussionProps) {
  return (
    <section id="comments" className="mt-8 min-w-0 scroll-mt-20 border-t pt-6">
      <AuthoringDepartureProvider sessionBound="subject">
        <Comments {...props} />
      </AuthoringDepartureProvider>
    </section>
  );
}

function Comments({ api, subject, locale, state, enabled, article, href }: DiscussionProps) {
  const { pageId, articleId } = article;
  const [pages, setPages] = useState(() => firstCursorPage());
  const [startAt, setStartAt] = useState<string>();
  const [draft, setDraft] = useState<BlogComment | null>();
  const [signIn, setSignIn] = useState<BlogComment | null>();
  const loginTrigger = useRef<HTMLButtonElement | null>(null);
  const [message, setMessage] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  const returnFocus = useRef<string | null | undefined>(undefined);
  const returning = useRef(true);
  const cursor = pages.at(-1)?.cursor;
  const comments = useDeskWindow(
    api,
    {
      op: 'comments',
      pageId,
      articleId,
      limit: '12',
      ...(startAt && { startAt }),
      ...(cursor && { cursor }),
    },
    { pages, setPages },
  );
  const moderate = useDeskWrite({ api, subject: subject ?? '', locale });
  const { data } = comments;
  const guest = state === 'signed-out' && enabled;
  const member = state === 'signed-in' && !!subject && enabled && !!data?.canComment;
  const writing = draft !== undefined;
  const blocked = writing || moderate.busy;
  const heading = m.video_comments_heading();

  function focusHeading() {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView({ block: 'start' });
  }

  function latest() {
    setPages(firstCursorPage());
    setStartAt(undefined);
    comments.refresh();
    focusHeading();
  }

  // Reopen only a visible target in the new account's own read window. No guest cursor crosses sign-in.
  useEffect(() => {
    if (!returning.current || state === 'unknown') return;
    const hash = window.location.hash;
    const target = /^#reply-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(hash)?.[1];
    if (target && !startAt) {
      setStartAt(target);
      return;
    }
    if (
      startAt &&
      comments.error &&
      typeof comments.error === 'object' &&
      'status' in comments.error &&
      comments.error.status === 404
    ) {
      returning.current = false;
      setMessage(m.blog_reader_missing());
      latest();
      return;
    }
    if (!data) return;
    returning.current = false;
    if (hash === '#comments' || hash === '#comment' || target) focusHeading();
    if (guest && hash === '#comment') setSignIn(null);
    if (!member) return;
    if (hash === '#comment') setDraft(null);
    if (target) {
      const parent = data.items.find((row) => row.id === target);
      if (parent) setDraft(parent);
      else setMessage(m.blog_reader_missing());
    }
  }, [data, state, member, guest, startAt, comments.error]);

  function close(published?: string) {
    setDraft(undefined);
    if (published) {
      setMessage(m.blog_reader_published());
      latest();
    } else {
      returnFocus.current = draft?.id ?? null;
    }
  }

  function entry(parent: BlogComment | null) {
    if (!guest && !member) return null;
    if (member && subject && writing && draft?.id === parent?.id) {
      return (
        <CommentForm api={api} article={article} parent={parent} locale={locale} subject={subject} close={close} />
      );
    }
    const restore = (button: HTMLButtonElement | null) => {
      if (!button || (parent?.id ?? null) !== returnFocus.current) return;
      returnFocus.current = undefined;
      requestAnimationFrame(() => button.focus());
    };
    const open = (event: MouseEvent<HTMLButtonElement>) => {
      if (blocked) return;
      setMessage('');
      if (guest) {
        loginTrigger.current = event.currentTarget;
        setSignIn(parent);
      } else if (member) setDraft(parent);
    };
    return parent ? (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="ui-control"
        disabled={blocked}
        aria-haspopup={guest ? 'dialog' : undefined}
        ref={restore}
        onClick={open}
      >
        {m.thread_reply_label()}
      </Button>
    ) : (
      <ReplyEntry disabled={blocked} ref={restore} aria-haspopup={guest ? 'dialog' : undefined} onClick={open}>
        <span className="whitespace-normal wrap-anywhere">
          {guest ? m.blog_reader_sign_comment() : m.video_comment_write()}
        </span>
      </ReplyEntry>
    );
  }

  function change(row: BlogComment, action: 'hide' | 'remove') {
    if (blocked || !subject || state !== 'signed-in') return;
    setMessage('');
    void moderate.submit(
      { op: 'moderate', pageId, articleId, commentId: row.id, action },
      () => {
        setMessage(action === 'hide' ? m.blog_reader_hidden() : m.blog_reader_removed());
        latest();
      },
      comments.refresh,
    );
  }

  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 tabIndex={-1} ref={title} className="scroll-mt-20 text-lg font-semibold">
          {heading}
        </h2>
        {startAt && (
          <Button className="ui-control" variant="ghost" disabled={blocked} onClick={latest}>
            {m.blog_reader_latest()}
          </Button>
        )}
      </div>
      {message && (
        <p role="status" className="py-2 text-sm">
          {message}
        </p>
      )}
      {guest && (
        <AccountActionDialog
          action={{
            label: m.blog_reader_sign_comment(),
            target: article.title,
            detail: signIn && <bdi className="line-clamp-3">{signIn.body}</bdi>,
          }}
          returnTo={href + (signIn ? '#reply-' + signIn.id : '#comment')}
          open={signIn !== undefined}
          onOpenChange={(open) => {
            if (!open) setSignIn(undefined);
          }}
          finalFocus={() => (loginTrigger.current?.isConnected ? loginTrigger.current : title.current)}
        />
      )}
      {comments.notice}
      {moderate.notice}
      {data && (
        <>
          {member || guest
            ? entry(null)
            : state !== 'unknown' && (
                <p className="py-3 text-sm text-muted-foreground">
                  {state === 'unavailable' ? m.session_check_unavailable() : m.blog_reader_closed()}
                </p>
              )}
          {!data.items.length && (
            <p className="py-2 text-sm text-muted-foreground">
              {data.next || pages.length > 1 ? m.blog_admin_sparse() : m.video_comments_empty()}
            </p>
          )}
          <ol className="divide-y">
            {data.items.map((row) => (
              <li key={row.id} className="grid min-w-0 gap-2 py-4 wrap-anywhere">
                <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                  <bdi className="font-medium">{row.authorName || m.thread_author_unknown()}</bdi>
                  <time className="text-xs text-muted-foreground" dateTime={row.createdAt}>
                    {time.format(new Date(row.createdAt))}
                  </time>
                </header>
                {row.parentPreview && (
                  <blockquote className="border-s-2 ps-3 text-sm text-muted-foreground">
                    <bdi className="font-medium">{row.parentPreview.authorName || m.thread_author_unknown()}</bdi>
                    <p dir="auto" className="line-clamp-3">
                      {row.parentPreview.body}
                    </p>
                  </blockquote>
                )}
                <p dir="auto" className="whitespace-pre-wrap">
                  {row.body}
                </p>
                {writing && draft?.id === row.id ? (
                  entry(row)
                ) : (
                  <div className="-ms-2 flex min-w-0 flex-wrap items-center gap-1">
                    {entry(row)}
                    {subject && row.canModerate && (
                      <Button
                        variant="ghost"
                        className="ui-control"
                        size="sm"
                        disabled={blocked}
                        onClick={() => change(row, 'hide')}
                      >
                        {m.blog_reader_hide()}
                      </Button>
                    )}
                    {subject && row.canRemove && (
                      <Confirm
                        compact
                        destructive
                        label={m.thread_content_delete()}
                        title={m.blog_reader_delete()}
                        detail={m.blog_reader_delete_detail()}
                        disabled={blocked}
                        confirm={() => change(row, 'remove')}
                      >
                        <blockquote dir="auto" className="line-clamp-4 wrap-anywhere">
                          {row.body}
                        </blockquote>
                      </Confirm>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
          <VisitedPageNavigation
            {...cursorPageNavigation(pages, data.next, (next) => {
              setMessage('');
              setPages(next);
              focusHeading();
            })}
            busy={blocked}
            section={heading}
            locale={locale}
            footer
          />
        </>
      )}
    </>
  );
}
