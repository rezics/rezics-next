import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { coverSrc } from '../media/cover-src';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { Bell, Flag, Gavel, MapPin, MessageCircleReply } from 'lucide-react';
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
  hasAvatar: boolean;
};

/** Resolve native and retained fixture actor states once for both Inbox views. */
export function inboxNoticeActorPresentation(
  input: InboxNoticeActorInput,
  initialsFor: InboxContentPort['initials'],
): InboxNoticeActorPresentation {
  const actor = input.actor;
  const hiddenLegacy = input.hideLegacy ?? false;
  const actorId =
    actor?.state === 'available' ? actor.accountId : actor || hiddenLegacy ? null : (input.actorId ?? null);
  const label = hiddenLegacy
    ? m.inbox_actor_unknown()
    : input.kind === 'geo_subscription'
      ? m.inbox_kind_geo_subscription()
      : actor?.state === 'available'
        ? actor.displayName.trim() || m.inbox_actor_unknown()
        : actor?.state === 'system' || (!actor && (input.reportId || input.kind === 'moderation_decision'))
          ? m.inbox_actor_moderation()
          : actor?.state === 'withheld'
            ? m.inbox_actor_unknown()
            : input.actorName || m.inbox_actor_unknown();
  const available = actor?.state === 'available';
  const identity = available ? actor.displayName.trim() || label : input.actorName || label;
  const initialSource = available || actor ? identity : (actorId ?? identity);
  return {
    label,
    actorId,
    initials: initialsFor(initialSource),
    handle: available ? actor.handle : null,
    hasAvatar: available || (!actor && !hiddenLegacy && actorId !== null),
  };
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
  notice: Pick<ResolvedInboxPage['items'][number], 'watch' | 'kind' | 'reportId' | 'actor'>;
}) {
  const avatar =
    notice.actor?.state === 'available' && notice.actor.accountId === presentation.actorId ? notice.actor.avatar : null;
  const variant = avatar?.variants.find((item) => item.format === 'webp' && item.width >= 48) ?? avatar?.variants[0];
  if (avatar && variant)
    return (
      <Avatar aria-hidden="true" size="default" className={avatarClassName}>
        <AvatarImage src={coverSrc(avatar.media, variant.format, variant.width)} alt="" loading="lazy" />
        <AvatarFallback>{presentation.initials}</AvatarFallback>
      </Avatar>
    );
  if (presentation.hasAvatar)
    return (
      <span className={avatarClassName}>
        <AccountAvatar accountId={presentation.actorId} size="default">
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
        : notice.watch || iconKind === 'thread_watch' || iconKind === 'publication_activity'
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
