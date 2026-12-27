import { m } from '../../paraglide/messages.js';
import { candidateContext } from './candidate-context';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { catalogueEntries, type CatalogueEntry } from './catalogue-entry';
import { recipeCorrectionHref, recipePublicSubjectHref, type RecipeVisit } from './recipe-current-visit';

type RecipeEntryProps = {
  id?: string;
  label?: string;
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
  previous?: string | undefined;
};

export function recipeEditorEntry({ id, label, locale, context, realm, previous }: RecipeEntryProps): CatalogueEntry {
  const entry = catalogueEntries.recipe({ id, label, locale });
  const returnHref =
    id && context
      ? recipePublicSubjectHref({ id, label: label ?? '' }, locale, { context, ...(realm ? { realm } : {}) }, previous)
      : undefined;
  const visit: RecipeVisit | undefined =
    id && context
      ? {
          context,
          ...(realm ? { realm } : {}),
          ...(returnHref ? { returnHref } : { returnUnsupported: true }),
        }
      : undefined;
  return {
    ...entry,
    label: id && context === candidateContext ? m.recipe_adapt_entry({}, { locale: locale as never }) : entry.label,
    href: id && visit ? recipeCorrectionHref({ id, label: label ?? '' }, locale, visit) : entry.href,
  };
}

export function RecipeEditorEntry(props: RecipeEntryProps) {
  const entry = recipeEditorEntry(props);
  return (
    <a
      href={entry.href}
      className={cn(
        buttonVariants({ variant: 'outline', size: 'sm' }),
        'ui-control-sm shrink text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      )}
    >
      {entry.label}
    </a>
  );
}
