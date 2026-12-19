import { createContext, useContext } from 'react';
import { Avatar, AvatarFallback, AvatarGroup, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { formatCount, type Count } from '../count';

const activityLabels = {
  reading: {
    status: m.work_audience_reading_status,
    current: [m.work_audience_reading, m.work_audience_reading_one],
    intent: [m.work_audience_want_to_read, m.work_audience_want_to_read_one],
  },
  playing: {
    status: m.work_audience_playing_status,
    current: [m.work_audience_playing, m.work_audience_playing_one],
    intent: [m.work_audience_wishlist, m.work_audience_wishlist_one],
  },
  watching: {
    status: m.work_audience_watching_status,
    current: [m.work_audience_watching, m.work_audience_watching_one],
    intent: [m.work_audience_want_to_watch, m.work_audience_want_to_watch_one],
  },
  listening: {
    status: m.work_audience_listening_status,
    current: [m.work_audience_listening, m.work_audience_listening_one],
    intent: [m.work_audience_want_to_listen, m.work_audience_want_to_listen_one],
  },
  using: {
    status: m.work_audience_using_status,
    current: [m.work_audience_using, m.work_audience_using_one],
    intent: [m.work_audience_want_to_try, m.work_audience_want_to_try_one],
  },
} as const;

export type AudiencePortrait = { id: string; initials: string; avatar?: string };
type AudienceGroup = { count: Count; portraits?: readonly AudiencePortrait[] };
export type WorkAudience = {
  activity: keyof typeof activityLabels;
  current?: AudienceGroup;
  intent?: AudienceGroup;
};

/** Only public results keyed by exact Subject. Personal Library state cannot supply these counts or portraits. */
const WorkAudienceContext = createContext<ReadonlyMap<string, WorkAudience> | undefined>(undefined);
export const WorkAudienceProvider = WorkAudienceContext.Provider;

export function AudienceAvatar({ portrait, compact = false }: { portrait: AudiencePortrait; compact?: boolean }) {
  return (
    <Avatar size={compact ? 'sm' : 'default'} className={compact ? undefined : 'sm:size-9'} aria-hidden="true">
      {portrait.avatar && <AvatarImage src={portrait.avatar} alt="" />}
      <AvatarFallback>{portrait.initials}</AvatarFallback>
    </Avatar>
  );
}

function AudienceStatusItem({
  group: { count, portraits },
  labels: [many, one],
  locale,
}: {
  group: AudienceGroup;
  labels: (typeof activityLabels)[WorkAudience['activity']]['current' | 'intent'];
  locale: string;
}) {
  const label = count.relation === 'exact' && count.value === 1 ? one : many;
  const visible = portraits?.slice(0, count.relation === 'exact' ? Math.min(count.value, 3) : 3);
  return (
    <li className="flex min-w-0 items-center gap-3 @max-[32rem]/audience:flex-col @max-[32rem]/audience:gap-1.5 @max-[32rem]/audience:text-center">
      {!!visible?.length && (
        <AvatarGroup aria-hidden="true" className="shrink-0 -space-x-2.5">
          {visible.map((portrait) => (
            <AudienceAvatar key={portrait.id} portrait={portrait} />
          ))}
        </AvatarGroup>
      )}
      <span className="min-w-0 wrap-anywhere tabular-nums">
        {label({ count: formatCount(count, locale) }, { locale: locale as never })}
      </span>
    </li>
  );
}

export function WorkAudienceStatus({
  subjectId,
  locale,
  horizontal = false,
}: {
  subjectId: string;
  locale: string;
  horizontal?: boolean;
}) {
  const audience = useContext(WorkAudienceContext)?.get(subjectId);
  if (!audience?.current && !audience?.intent) return null;
  const { current, intent, activity } = audience;
  const labels = activityLabels[activity];

  return (
    <ul
      data-slot="work-audience-status"
      aria-label={labels.status({}, { locale: locale as never })}
      lang={locale}
      className={cn(
        'grid min-w-0 gap-4 border-y border-border text-sm',
        horizontal
          ? '@container/audience items-center py-3'
          : 'grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] py-4 sm:py-5',
        horizontal && current && intent && 'grid-cols-2',
      )}
    >
      {current && <AudienceStatusItem group={current} labels={labels.current} locale={locale} />}
      {intent && <AudienceStatusItem group={intent} labels={labels.intent} locale={locale} />}
    </ul>
  );
}
