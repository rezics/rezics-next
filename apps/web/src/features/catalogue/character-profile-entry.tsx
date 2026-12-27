import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { catalogueEntries } from './catalogue-entry';
import { PlainLink, type PageLink } from '../pages/shared';

export function CharacterProfileEntry({
  id,
  label,
  work,
  context,
  realm,
  via,
  locale,
  link: Link = PlainLink,
}: {
  id?: string | undefined;
  label?: string | undefined;
  work?: string | undefined;
  context?: string | undefined;
  realm?: string | undefined;
  via?: string | undefined;
  locale: string;
  link?: PageLink;
}) {
  const entry = catalogueEntries.character({ id, label, work, context, realm, via, locale });
  return (
    <Link
      className={cn(
        buttonVariants({ variant: 'outline', size: 'sm' }),
        'ui-control-sm shrink text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      )}
      href={entry.href}
    >
      {entry.label}
    </Link>
  );
}
