import { m } from '../../paraglide/messages.js';
import { createScreenPartHref, episodeType, seasonType } from './screen-episode-membership.ts';
import { ScreenPartLink } from './screen-part-link';

export function ScreenPartCreation({
  id,
  locale,
  episode,
  season,
}: {
  id: string;
  locale: string;
  episode?: boolean | undefined;
  season?: boolean | undefined;
}) {
  if (!episode && !season) return null;
  const o = { locale: locale as never };
  return (
    <div data-slot="screen-part-creation" className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
      {season && (
        <ScreenPartLink href={createScreenPartHref(id, locale, seasonType)}>
          {m.work_parts_create_season({}, o)}
        </ScreenPartLink>
      )}
      {episode && (
        <ScreenPartLink href={createScreenPartHref(id, locale, episodeType)}>
          {m.work_parts_create_episode({}, o)}
        </ScreenPartLink>
      )}
    </div>
  );
}
