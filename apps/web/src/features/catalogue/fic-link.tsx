import { buttonVariants } from '@rezics/ui/shadcn/button';
import { discoveryNames, ficEntry } from '../../library/fic/discovery/entry';
import type { Locale } from '../../paraglide/runtime.js';
import { showcaseWorkKind } from '../pages/showcase-work/model';
import { candidateContext } from './candidate-context';
import { isMangaReaderType } from './manga-reader/types';

type Props = {
  id: string;
  type: string;
  types?: readonly string[] | undefined;
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
  inline?: boolean;
  title?: string;
};

/** Use only the admitted work or character. Lists owns any matching on the reader's shelf. */
export function FicLink({ id, type, types, locale, context, realm, inline, title }: Props) {
  if (realm || context !== candidateContext) return null;
  const character = type === 'wd:Q95074';
  if (
    !character &&
    !showcaseWorkKind(type, types) &&
    !isMangaReaderType(type) &&
    type !== 'bf:Instance' &&
    type !== 'rezics:AnimeRelease'
  )
    return null;
  const href = ficEntry(locale as Locale, character ? { character: id } : { subject: id });
  if (!href) return null;
  return (
    <a
      href={href}
      rel="noreferrer"
      className={
        inline
          ? 'ui-touch-target inline-flex items-center text-sm font-normal text-destination underline-offset-4 hover:underline'
          : buttonVariants({
              variant: 'outline',
              size: 'sm',
              className: 'ui-control-sm h-auto max-w-full whitespace-normal',
            })
      }
    >
      {discoveryNames[locale as Locale].find}
      {title && (
        <span className="sr-only">
          {' '}
          · <bdi>{title}</bdi>
        </span>
      )}
    </a>
  );
}
