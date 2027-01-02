import type { PublisherPage } from '@rezics/blog';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { AccountActionDialog } from '../../session/account-action-dialog';
import { useDeskRead, useDeskWrite } from '../admin/operations';
import type { BlogPrivateProps, BlogReaderProps } from '../bridge';

type PageAction = { page: PublisherPage; href: string };

export function FollowPage(props: PageAction & Pick<BlogReaderProps, 'subject' | 'api' | 'state' | 'locale'>) {
  if (props.state === 'signed-out') {
    return (
      <AccountActionDialog
        action={{ label: m.blog_reader_sign_follow(), target: props.page.name }}
        returnTo={props.href + '#follow'}
        trigger={
          <Button className="ui-control" type="button" variant="outline">
            <Plus aria-hidden />
            {m.library_follow()}
          </Button>
        }
      />
    );
  }
  if (props.state === 'unavailable') {
    return (
      <a className="ui-touch-target text-sm underline" href={props.href}>
        {m.settings_reload()}
      </a>
    );
  }
  if (!props.subject || props.state !== 'signed-in') return null;
  return <Following {...props} subject={props.subject} />;
}

function Following(props: BlogPrivateProps & PageAction) {
  const { api, page } = props;
  const pageId = page.id;
  const current = useDeskRead(api, { op: 'relationship', pageId });
  const write = useDeskWrite(props);
  const initial = useRef(true);
  const trigger = useRef<HTMLButtonElement>(null);
  const relation = current.data;
  useEffect(() => {
    if (!relation || !initial.current) return;
    initial.current = false;
    if (location.hash === '#follow') trigger.current?.focus();
  }, [relation]);
  if (!relation) return current.notice;

  function update(following: boolean, subscribed: boolean) {
    void write.follow(
      pageId,
      following,
      subscribed,
      () => {
        current.replace({ op: 'relationship', following, subscribed });
        requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
      },
      current.refresh,
    );
  }
  return (
    <>
      {relation.following ? (
        <Menu
          title={page.name}
          trigger={
            <Button
              ref={trigger}
              id="follow"
              type="button"
              className="ui-control"
              variant="outline"
              disabled={write.busy}
            >
              {relation.subscribed ? m.blog_reader_subscribed() : m.library_following()}
              <ChevronDown aria-hidden />
            </Button>
          }
          entries={[
            {
              type: 'item',
              label: relation.subscribed ? m.feeds_author_updates_stop() : m.blog_reader_subscribe(),
              onSelect: () => update(true, !relation.subscribed),
            },
            {
              type: 'item',
              label: relation.subscribed ? m.blog_reader_stop() : m.library_follow_unfollow(),
              onSelect: () => update(false, false),
            },
          ]}
        />
      ) : (
        <Button
          ref={trigger}
          id="follow"
          className="ui-control"
          variant="outline"
          type="button"
          disabled={write.busy}
          onClick={() => update(true, false)}
        >
          <Plus aria-hidden />
          {m.library_follow()}
        </Button>
      )}
      {write.notice}
    </>
  );
}
