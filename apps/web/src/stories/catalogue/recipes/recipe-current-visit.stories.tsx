import type { Meta, StoryObj } from '@storybook/react-vite';
import { getLocale } from '../../../paraglide/runtime';
import { RecipeCurrentVisitReturn } from '../../../features/catalogue/recipe-current-visit-view';
import { recipeId } from '../../../kernel/fake/recipe-editor';
import { candidateContext } from '../../../features/catalogue/candidate-context';
import {
  recipeCorrectionHref,
  recipePublicSubjectHref,
  type RecipeCurrentReturnState,
} from '../../../features/catalogue/recipe-current-visit';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

function RecipeReturnStory({ state }: { state: RecipeCurrentReturnState }) {
  const locale = getLocale();
  const subject = { id: recipeId, label: 'Lentil soup' };
  const context = candidateContext;
  const address = recipePublicSubjectHref(subject, locale, { context })!;
  return (
    <PatternStory path={address}>
      <AppShell>
        <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
          <h1 className="text-2xl font-semibold">{subject.label}</h1>
          <RecipeCurrentVisitReturn
            locale={locale}
            address={address}
            state={state}
            restartHref={recipeCorrectionHref(subject, locale, { context, returnHref: address })}
          />
        </main>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Catalogue/Recipes/Recipe Current Visit',
  id: 'pages-catalogue-recipe-current-visit',
  component: RecipeReturnStory,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof RecipeReturnStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ContextChanged: Story = { args: { state: 'changed' } };
export const OccurrenceRemovedOrWithheld: Story = { args: { state: 'removed' } };
export const PublicDestinationUnsupported: Story = { args: { state: 'unsupported' } };
