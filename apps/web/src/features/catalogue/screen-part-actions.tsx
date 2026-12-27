import { Plus } from 'lucide-react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { createScreenPartHref, episodeType, seasonType, seriesPartsHref } from './screen-episode-membership.ts';

const action =
  'ui-touch-target inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-destination hover:underline';

/** Editing a part is a separate visit. Load the exact parent before offering membership. */
export function ScreenPartEntry({
  id,
  type,
  label,
  context,
  realm,
  locale,
}: {
  id: string;
  type: string;
  label: string;
  context: string;
  realm?: string | undefined;
  locale: string;
}) {
  if (context !== PAGE_GLOBAL_CONTEXT || realm || (type !== 'schema:TVSeries' && type !== seasonType)) return null;
  const o = { locale: locale as never };
  return (
    <a className={action} href={seriesPartsHref({ id, label }, locale)} data-slot="screen-part-entry">
      <Plus aria-hidden className="size-4 shrink-0" />
      {type === seasonType ? m.screen_part_add_episode({}, o) : m.screen_part_add({}, o)}
    </a>
  );
}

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
        <a className={action} href={createScreenPartHref(id, locale, seasonType)}>
          <Plus aria-hidden className="size-4 shrink-0" />
          {m.work_parts_create_season({}, o)}
        </a>
      )}
      {episode && (
        <a className={action} href={createScreenPartHref(id, locale, episodeType)}>
          <Plus aria-hidden className="size-4 shrink-0" />
          {m.work_parts_create_episode({}, o)}
        </a>
      )}
    </div>
  );
}
