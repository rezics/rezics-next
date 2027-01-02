import type { ManagedPage, PageCommandFor } from '@rezics/blog';
import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { fullDateTime } from '@rezics/ui/relative-time';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { getBlogLinks, type BlogPrivateProps } from '../bridge';
import { actions, Confirm, link, secondary, subheading } from './controls';
import { useDeskPager, useDeskRead, useDeskWindow, useDeskWrite } from './operations';

type Props = { page: ManagedPage; owner: BlogPrivateProps };

export function Analytics({ owner, page }: Props) {
  const { data, notice } = useDeskRead(owner.api, { op: 'analytics', pageId: page.id });
  return (
    <section className="space-y-4">
      <h2 className={subheading}>{m.blog_admin_analytics()}</h2>
      {notice}
      {data && (
        <dl className="grid gap-4 sm:grid-cols-3">
          {(
            [
              [m.blog_admin_followers(), data.followers],
              [m.blog_admin_subscribers(), data.subscribers],
              [m.blog_admin_visible_comments(), data.comments],
            ] as const
          ).map(([label, count]) => (
            <div key={label}>
              <dt className={secondary}>{label}</dt>
              <dd className="text-3xl font-semibold tabular-nums">{count.toLocaleString(owner.locale)}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function Following({ owner }: Pick<Props, 'owner'>) {
  const pager = useDeskPager(m.library_following());
  const links = getBlogLinks(owner.locale);
  const { data, notice, refresh } = useDeskRead(owner.api, { op: 'following', ...pager.query, limit: '20' });
  const write = useDeskWrite(owner);
  return (
    <div className="space-y-3 scroll-mt-20" tabIndex={-1} ref={pager.top}>
      <a className={link} href={'/' + owner.locale + '/library/following?kind=page'}>
        {m.saved_manage_audience()}
      </a>
      {notice}
      {write.notice}
      {data?.items.length === 0 && (
        <p>{data.next || pager.query.cursor ? m.blog_admin_sparse() : m.blog_admin_not_following()}</p>
      )}
      <ul>
        {data?.items.map((item) => {
          const unfollow = (
            <Button
              variant="ghost"
              className="ui-control"
              disabled={write.busy}
              onClick={() => void write.follow(item.id, false, false, refresh, refresh)}
            >
              {m.library_follow_unfollow()}
            </Button>
          );
          if ('unavailable' in item)
            return (
              <ListRow key={item.id} className="flex flex-wrap items-center gap-3 p-3">
                {m.library_subject_unavailable()}
                <ResourceIdentifier value={item.id} peers={data.items.map((page) => page.id)} />
                {unfollow}
              </ListRow>
            );
          return (
            <ListRow key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <ListRowLink href={item.blogEnabled ? links.blog(item.id) : links.page(item.id)}>
                {item.name} · {item.id}
              </ListRowLink>
              <div className="min-w-0">
                <h2 className="font-semibold">{item.name}</h2>
                <ListRowControl className="w-fit">
                  <ResourceIdentifier value={item.id} peers={data.items.map((page) => page.id)} />
                  {item.latest && (
                    <a
                      className="block py-2 text-sm underline underline-offset-4"
                      href={links.entry(item.id, item.latest.slug, item.blogEnabled)}
                    >
                      {item.latest.title}
                    </a>
                  )}
                </ListRowControl>
              </div>
              <ListRowControl className={actions}>
                <Button
                  variant="outline"
                  className="ui-control"
                  disabled={write.busy}
                  onClick={() => void write.follow(item.id, true, !item.subscribed, refresh, refresh)}
                >
                  {item.subscribed ? m.feeds_author_updates_stop() : m.feeds_author_updates_subscribe()}
                </Button>
                {unfollow}
              </ListRowControl>
            </ListRow>
          );
        })}
      </ul>
      {pager.controls(data?.next)}
    </div>
  );
}

export function Moderation({ owner, page }: Props) {
  const pager = useDeskPager(m.profile_activity_comments());
  const links = getBlogLinks(owner.locale);
  const { data, notice, refresh } = useDeskWindow(
    owner.api,
    {
      op: 'moderation',
      pageId: page.id,
      ...pager.query,
      limit: '16',
    },
    pager,
  );
  const write = useDeskWrite(owner);
  return (
    <section className="space-y-3 scroll-mt-20" tabIndex={-1} ref={pager.top}>
      <h2 className={subheading}>{m.profile_activity_comments()}</h2>
      {notice}
      {write.notice}
      {data?.items.length === 0 && (
        <p>{data.next || pager.pages.length > 1 ? m.blog_admin_sparse() : m.video_comments_empty()}</p>
      )}
      <ul className="space-y-4">
        {data?.items.map((item) => {
          const change = (action: PageCommandFor<'moderate'>['action']) =>
            void write.submit(
              {
                op: 'moderate',
                pageId: page.id,
                articleId: item.articleId,
                commentId: item.id,
                action,
              },
              refresh,
              refresh,
            );
          const hidden = item.state === 'hidden';
          const author = item.authorName || (item.authorId ? m.conversation_anonymous() : m.thread_author_deleted());
          return (
            <li key={item.id} className="space-y-2">
              <div className={actions}>
                <h3 className="font-semibold">{author}</h3>
                {item.authorId && <ResourceIdentifier value={item.authorId} />}
                <time dateTime={item.createdAt} className={secondary}>
                  {fullDateTime(item.createdAt, owner.locale)}
                </time>
                {hidden && <span className="text-sm font-semibold">{m.realm_policy_hidden()}</span>}
              </div>
              <p className="whitespace-pre-wrap">{item.body}</p>
              <div className={actions}>
                {item.articleSlug ? (
                  <a className={link} href={links.entry(page.id, item.articleSlug, page.blogEnabled) + '#comments'}>
                    {item.articleTitle ?? item.articleSlug}
                  </a>
                ) : (
                  (item.articleTitle ?? <ResourceIdentifier value={item.articleId} />)
                )}
                {item.canModerate && (
                  <Button
                    className="ui-control"
                    variant="outline"
                    disabled={write.busy}
                    onClick={() => change(hidden ? 'restore' : 'hide')}
                  >
                    {hidden ? m.trash_restore() : m.blog_admin_hide()}
                  </Button>
                )}
                {item.canRemove && (
                  <Confirm
                    destructive
                    compact
                    disabled={write.busy}
                    title={author}
                    label={m.relation_remove()}
                    detail={m.blog_admin_delete_comment()}
                    confirm={() => change('remove')}
                  >
                    <p className="max-h-48 overflow-auto wrap-anywhere whitespace-pre-wrap">{item.body}</p>
                  </Confirm>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {pager.controls(data?.next)}
    </section>
  );
}
