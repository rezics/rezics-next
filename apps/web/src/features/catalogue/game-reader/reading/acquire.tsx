import { libraryCopiesHref } from '@rezics/launcher-contract';
import { pickText, PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Download, Library } from 'lucide-react';
import { projectBuildsHref } from '../../../../open-source-market/project-release-data';
import { m } from '../../../../paraglide/messages.js';
import { subjectHref } from '../../../../subject/subject-href';
import type { GameExternalLinkProps } from './external';

/** These open choosers. Neither the catalogue nor the site can inspect the user's device. */
export function GameLibraryLinks({ subject, locale }: GameExternalLinkProps) {
  if (subject.context !== PAGE_GLOBAL_CONTEXT) return null;
  const local = libraryCopiesHref(subject.id);
  if (!local) return null;
  const o = { locale: locale as never };
  const address = subjectHref({ id: subject.id, label: pickText(subject.labels, locale).text }, locale);
  const style =
    'ui-touch-target inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-destination hover:underline';
  return (
    <div data-slot="game-library-links" className="flex flex-wrap gap-x-5 gap-y-1">
      <a href={projectBuildsHref(address)} className={style}>
        <Download className="size-4 shrink-0" aria-hidden />
        {m.game_find_builds({}, o)}
      </a>
      <a href={local} className={style}>
        <Library className="size-4 shrink-0" aria-hidden />
        {m.game_find_copies({}, o)}
      </a>
    </div>
  );
}
