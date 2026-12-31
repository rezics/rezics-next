import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { peopleFactsExample } from './people-facts-examples';
import { PersonReader } from '../../../features/catalogue/person-reader/reader';
import { CharacterReader } from '../../../features/pages/showcase-people/character';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

function Example({ character = false, oversized = false }: { character?: boolean; oversized?: boolean }) {
  const locale = getLocale();
  const fixture = useMemo(() => {
    const supplied = peopleFactsExample(character);
    if (!character) {
      const english = '00000000-0000-4000-8000-00000000d205';
      supplied.read.related[english] = { type: 'skos:Concept', labels: { en: 'English' } };
      supplied.read.subject.statements['schema:knowsLanguage']!.push(
        supplied.statement('schema:knowsLanguage', english, 'wikibase-item'),
      );
    }
    if (oversized)
      supplied.rows[0]!.references[0]!.parts[0]!.value = {
        type: 'value',
        content: 'https://example.org/' + 'long'.repeat(300_000),
      };
    return supplied;
  }, [character, oversized]);
  const Reader = character ? CharacterReader : PersonReader;
  return (
    <PatternStory visitor="Signed Out">
      <AppShell>
        <div className="mx-auto min-w-0 max-w-4xl p-4 sm:p-6">
          <h1 className="text-2xl font-semibold">
            {character ? m.showcase_people_character() : m.person_reader_title()}
          </h1>
          <Reader public={fixture.read} release={fixture.release} documents={fixture.documents} locale={locale} />
        </div>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Subjects/People/Profile facts',
  id: 'pages-subjects-people-fact-windows',
  component: Example,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Supplied response fixtures with duplicate assertions and mixed scripts. Not a capture of native seeded data.',
      },
    },
  },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Person: Story = {};
export const Character: Story = { args: { character: true } };
export const Overflow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvasElement.querySelector('[id="profile-fact-wdt%3AP106"]')!.parentElement!;
    await userEvent.click(within(field).getByRole('button', { name: m.people_facts_browse() }));
    await userEvent.click(within(field).getByRole('button', { name: m.library_window_number({ page: 2 }) }));
    await expect(field.querySelector('h4')).toHaveFocus();
    await expect(within(field).getByText('Condition 21')).toBeVisible();
    await expect(canvas.getByText(m.people_facts_scope())).toBeVisible();
    await userEvent.type(within(field).getByRole('searchbox'), 'Condition 43');
    await expect(within(field).getByText(m.people_facts_empty())).toBeVisible();
    await userEvent.click(within(field).getByRole('button', { name: m.people_facts_reset() }));
    await expect(within(field).getByText('Condition 21')).toBeVisible();
  },
};
export const LocalAdmissionUnavailable: Story = { args: { oversized: true } };
