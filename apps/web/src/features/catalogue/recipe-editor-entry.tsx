import { m } from '../../paraglide/messages.js';
import { candidateContext } from './candidate-context';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { catalogueEntries } from './catalogue-entry';
import { recipeCorrectionHref, recipePublicSubjectHref, type RecipeVisit } from './recipe-current-visit';

export function RecipeEditorEntry({
  id,
  label,
  locale,
  context,
  realm,
  previous,
}: {
  id?: string;
  label?: string;
  locale: string;
  context?: string;
  realm?: string | undefined;
  previous?: string | undefined;
}) {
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
  return (
    <a
      href={
        id && visit ? recipeCorrectionHref({ id, label: label ?? '' }, locale, visit satisfies RecipeVisit) : entry.href
      }
      className={cn(
        buttonVariants({ variant: 'outline', size: 'sm' }),
        'ui-control-sm shrink text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      )}
    >
      {id && context === candidateContext ? m.recipe_adapt_entry({}, { locale: locale as never }) : entry.label}
    </a>
  );
}
