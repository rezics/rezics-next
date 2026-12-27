import { AccountAvatar } from '@rezics/ui/account-avatar';
import { Bell, Flag, Gavel, MapPin, MessageCircleReply } from 'lucide-react';
import { isMentionHandle } from '../kernel/mention-handles';
import { avatarSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import type { ResolvedInboxPage } from './inbox-read';
import type { InboxContentPort } from './ports/content';

type Actor = NonNullable<ResolvedInboxPage['items'][number]['actor']>;

export type InboxNoticeActorInput = {
  actor?: Actor;
  actorId?: string | null;
  actorName?: string;
  kind?: string;
  reportId?: string | null;
  hideLegacy?: boolean;
};

export type InboxNoticeActorPresentation = {
  label: string;
  actorId: string | null;
  initials: string;
  handle: string | null;
  src?: string | undefined;
};

/** Resolve native and retained fixture actor states once for both Inbox views. */
export function inboxNoticeActorPresentation(
  input: InboxNoticeActorInput,
  initialsFor: InboxContentPort['initials'],
): InboxNoticeActorPresentation {
  const actor = input.actor;
  const anonymous = (label: string): InboxNoticeActorPresentation => ({
    label,
    actorId: null,
    initials: '',
    handle: null,
  });
  if (input.hideLegacy || actor?.state === 'withheld') return anonymous(m.inbox_actor_unknown());
  if (input.kind === 'geo_subscription') return anonymous(m.inbox_kind_geo_subscription());
  if (actor?.state === 'system' || (!actor && (input.reportId || input.kind === 'moderation_decision')))
    return anonymous(m.inbox_actor_moderation());

  const handle = actor && isMentionHandle(actor.handle) ? actor.handle : null;
  const name = (actor ? actor.displayName : input.actorName)?.trim();
  const label = handle && (!name || name === handle) ? `@${handle}` : name;
  if (!label) return anonymous(m.inbox_actor_unknown());
  return {
    label,
    actorId: actor ? actor.accountId : (input.actorId ?? null),
    initials: initialsFor(label),
    handle: label === `@${handle}` ? null : handle,
    src: avatarSrc(actor?.avatar),
  };
}

export function InboxActorLabel({ actor }: { actor: InboxNoticeActorPresentation }) {
  return (
    <>
      <bdi className="font-medium text-foreground">{actor.label}</bdi>
      {actor.handle && (
        <>
          {' '}
          <bdi dir="ltr" className="text-sm font-normal text-muted-foreground">
            @{actor.handle}
          </bdi>
        </>
      )}
    </>
  );
}

export function InboxNoticeActorVisual({
  presentation,
  avatarClassName,
  fallbackClassName,
  notice,
}: {
  presentation: InboxNoticeActorPresentation;
  avatarClassName?: string;
  fallbackClassName?: string;
  notice: Pick<ResolvedInboxPage['items'][number], 'watch' | 'kind' | 'reportId'>;
}) {
  if (presentation.actorId)
    return (
      <span className={avatarClassName}>
        <AccountAvatar accountId={presentation.actorId} size="default" src={presentation.src}>
          {presentation.initials}
        </AccountAvatar>
      </span>
    );
  const iconKind = notice.reportId ? 'report_outcome' : notice.kind;
  const Icon =
    iconKind === 'geo_subscription'
      ? MapPin
      : iconKind === 'report_outcome'
        ? Flag
        : notice.watch ||
            ['thread_watch', 'publication_activity', 'answer_change', 'status_change', 'discussion_view'].includes(
              iconKind,
            )
          ? Bell
          : iconKind === 'moderation_decision'
            ? Gavel
            : MessageCircleReply;
  return (
    <span aria-hidden="true" className={fallbackClassName}>
      <span data-icon-kind={iconKind}>
        <Icon size={18} />
      </span>
    </span>
  );
}
