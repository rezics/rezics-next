import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  gameRequirementsExample,
  requirementExampleCopy,
} from '../../../features/catalogue/game-requirements/examples';
import { readGameRequirementsWindow } from '../../../features/catalogue/game-requirements/read';
import {
  GameReleaseRequirements,
  GameRequirementsEditions,
} from '../../../features/catalogue/game-requirements/section';
import { getLocale } from '../../../paraglide/runtime';
import { subjectHref } from '../../../subject/load-subject';

function SystemRequirementsStory({ scenario = 'populated' }: { scenario?: 'populated' | 'sparse' | 'work' }) {
  const locale = getLocale();
  const { definitions, digest, exact, sparse, work, body } = gameRequirementsExample(locale);
  const window =
    scenario === 'work'
      ? readGameRequirementsWindow({ read: work, definitions, digest, locale, status: 200, body })
      : undefined;
  const read = scenario === 'sparse' ? sparse : exact;
  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-8">
      <p className="text-sm text-muted-foreground">Synthetic catalogue example</p>
      <h1 className="text-2xl font-semibold">{(scenario === 'work' ? work : read).subject.labels.en}</h1>
      {scenario === 'work' ? (
        <section className="space-y-4" aria-label={requirementExampleCopy.title}>
          <h2 className="text-xl font-semibold">{requirementExampleCopy.title}</h2>
          {window?.ok && (
            <GameRequirementsEditions
              editions={window.editions}
              locale={locale}
              copy={requirementExampleCopy}
              releaseHref={(edition) => `${subjectHref(edition, locale).href}/requirements`}
            />
          )}
        </section>
      ) : (
        <GameReleaseRequirements
          read={read}
          definitions={definitions}
          digest={digest}
          locale={locale}
          copy={requirementExampleCopy}
        />
      )}
    </main>
  );
}

const meta = {
  title: 'Subjects/Games/System Requirements',
  id: 'pages-catalogue-game-system-requirements',
  component: SystemRequirementsStory,
} satisfies Meta<typeof SystemRequirementsStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PopulatedRelease: Story = { args: { scenario: 'populated' } };
export const SparseRelease: Story = { args: { scenario: 'sparse' } };
export const WorkReleaseFilter: Story = {
  args: { scenario: 'work' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const filter = await canvas.findByRole<HTMLSelectElement>('combobox');
    const linux = [...filter.options].find((option) => option.text === 'Linux');
    await userEvent.selectOptions(filter, linux!);
    await expect(canvas.getByRole('link', { name: 'Harbour standalone release' })).toHaveAttribute(
      'href',
      expect.stringContaining('/requirements'),
    );
    await expect(canvas.queryByRole('link', { name: /Japanese Windows/u })).not.toBeInTheDocument();
  },
};
