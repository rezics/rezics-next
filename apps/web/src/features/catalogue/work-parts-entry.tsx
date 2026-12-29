import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { subjectHref } from '../../subject/subject-href';
import { m } from '../../paraglide/messages.js';
import { seasonType, seriesPartsHref } from './screen-episode-membership.ts';
import { ScreenPartLink } from './screen-part-link';

type WorkPartsAddress = {
  id: string;
  label: string;
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
};

export function WorkPartsEntry({ id, label, locale, context, realm }: WorkPartsAddress) {
  const query = new URLSearchParams();
  if (context) query.set('context', context);
  if (realm) query.set('realm', realm);
  return (
    <a
      className={cn(
        buttonVariants({ variant: 'outline', size: 'sm' }),
        'ui-control-sm shrink text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      )}
      href={`${subjectHref({ id, label }, locale).href}/work-parts${query.size ? `?${query}` : ''}`}
    >
      {m.work_parts_title({}, { locale: locale as never })}
    </a>
  );
}

/** Editing a part is a separate visit. Load the exact parent before offering membership. */
export function ScreenPartEntry({
  id,
  type,
  label,
  context,
  realm,
  locale,
}: WorkPartsAddress & { type: string; context: string }) {
  if (context !== PAGE_GLOBAL_CONTEXT || realm || (type !== 'schema:TVSeries' && type !== seasonType)) return null;
  const o = { locale: locale as never };
  return (
    <ScreenPartLink entry href={seriesPartsHref({ id, label }, locale)}>
      {type === seasonType ? m.screen_part_add_episode({}, o) : m.screen_part_add({}, o)}
    </ScreenPartLink>
  );
}
