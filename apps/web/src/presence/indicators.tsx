import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { AvatarGroup } from '@rezics/ui/shadcn/avatar';
import { EyeIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useActivity, usePresence } from './index';

function OnlineDot() {
  return <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />;
}

export function AccountPresence({ accountId }: { accountId: string }) {
  const status = usePresence({ kind: 'account', accountId });
  if (!status?.online && !status?.recent) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-normal text-muted-foreground">
      {status.online && <OnlineDot />}
      {status.online ? m.presence_online() : m.presence_recent()}
    </span>
  );
}

export function RealmPresence({ realmId }: { realmId: string }) {
  useActivity({ kind: 'realm.active', realmId });
  const count = usePresence({ kind: 'realm.active', realmId })?.count;
  if (!count) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground" title={m.presence_realm_window()}>
      <OnlineDot />
      {m.presence_realm({ count: count.toLocaleString(getLocale()) })}
      <span className="sr-only"> · {m.presence_realm_window()}</span>
    </span>
  );
}

export function ThreadViewers({ threadId }: { threadId: string }) {
  useActivity({ kind: 'thread.viewing', threadId });
  const count = usePresence({ kind: 'thread.viewing', threadId })?.count;
  if (!count) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
      <EyeIcon aria-hidden="true" className="size-4 shrink-0" />
      {m.presence_viewing({ count: count.toLocaleString(getLocale()) })}
    </span>
  );
}

type WritingTopic = Extract<
  NonNullable<Parameters<typeof usePresence>[0]>,
  { kind: 'thread.replying' | 'post.editing' | 'conversation.typing' }
>;

function writingLabel(kind: WritingTopic['kind'], names: string, multiple: boolean) {
  switch (kind) {
    case 'conversation.typing':
      return multiple ? m.presence_typing_many({ names }) : m.presence_typing({ names });
    case 'post.editing':
      return multiple ? m.presence_editing_many({ names }) : m.presence_editing({ names });
    case 'thread.replying':
      return multiple ? m.presence_replying_many({ names }) : m.presence_replying({ names });
  }
}

function displayName(name: string, budget: number) {
  if (name.length <= budget) return name;
  const parts = Array.from(new Intl.Segmenter(getLocale()).segment(name), ({ segment }) => segment);
  return parts.length > budget ? parts.slice(0, budget).join('') + '…' : name;
}

/** Only the active editor or chat announces changes. A changing list of posts stays quiet. */
export function WritingPresence({ topic, announce = false }: { topic: WritingTopic; announce?: boolean }) {
  const snapshot = usePresence(topic);
  if (!snapshot?.users.length) return announce ? <div role="status" className="sr-only" /> : null;
  const people = snapshot.users.slice(0, 3);
  const count = snapshot.count ?? snapshot.users.length;
  const more = count > people.length;
  const format = new Intl.ListFormat(getLocale(), { style: 'short' });
  function list(names: string[]) {
    return format.format([...names.map((name) => '\u2068' + name + '\u2069'), ...(more ? [m.presence_others()] : [])]);
  }
  // Named activity counts cover the disclosed sample, so a busy thread shows a lower bound.
  const crowd =
    more && topic.kind === 'thread.replying'
      ? m.presence_replying_group({ count: count.toLocaleString(getLocale()) })
      : null;
  const multiple = people.length > 1 || more;
  const short =
    crowd ??
    writingLabel(
      topic.kind,
      list(people.map(({ name }) => displayName(name, Math.floor(24 / people.length)))),
      multiple,
    );
  const names = list(people.map(({ name }) => name));
  const full = crowd ? crowd + ' ' + names : writingLabel(topic.kind, names, multiple);
  return (
    <div
      role={announce ? 'status' : undefined}
      className="flex min-w-0 max-w-full items-center gap-2 py-1 text-sm leading-5 text-muted-foreground"
    >
      <AvatarGroup aria-hidden="true" className="shrink-0 -space-x-1.5">
        {people.map(({ accountId, name }) => (
          <AccountAvatar key={accountId} accountId={accountId} size="sm">
            {initials(name)}
          </AccountAvatar>
        ))}
      </AvatarGroup>
      <span aria-hidden={short !== full} className="min-w-0 wrap-anywhere" title={short !== full ? full : undefined}>
        {short}
      </span>
      {short !== full && <span className="sr-only">{full}</span>}
    </div>
  );
}
