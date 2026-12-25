import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { SpecialistVisit } from '../../../features/catalogue/specialist-profile';
import { gameVisitSearch } from '../../../features/catalogue/game-current-visit';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import type { SubjectRead } from '@rezics/client';
import { GameProfile } from '../../../features/catalogue/game-profile-view';
import { candidateContext } from '../../../subject/candidates';
import { gameId, gameProfileFixture } from '../../../kernel/fake/catalogue-game-profile';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const concept = '00000000-0000-4000-8000-00000000f105';
const inspected = '00000000-0000-4000-8000-00000000f111';
const other = '00000000-0000-4000-8000-00000000f112';

function CurrentGameVisit() {
  const locale = getLocale();
  const fixture = useMemo(() => {
    const value = gameProfileFixture('ready', locale, true);
    value.publicRead.related[concept] = { type: 'skos:Concept', labels: { en: 'Adventure' } };
    const assertion = (id: string, citation: string): SubjectRead['subject']['statements'][string][number] => ({
      id,
      property: { id: 'schema:genre', data_type: 'wikibase-item' },
      value: { type: 'value', content: concept },
      rank: 'normal',
      qualifiers: [],
      references: [
        {
          hash: citation,
          parts: [{ property: { id: 'schema:url', data_type: 'url' }, value: { type: 'value', content: citation } }],
        },
      ],
      rezics: { release: value.publicRead.subject.release, revision: value.publicRead.subject.revision },
    });
    value.publicRead.subject.statements['schema:genre'] = [
      assertion(other, 'https://example.test/first-genre-source'),
      assertion(inspected, 'https://example.test/selected-genre-source'),
    ];
    return value;
  }, [locale]);
  const visit = {
    context: candidateContext,
    source: `/${locale}/subjects/${gameId}/the-lantern-game`,
    type: 'schema:VideoGame',
    release: fixture.publicRead.subject.release,
    reader: null,
    selection: { holder: gameId, property: 'schema:genre', statement: inspected },
  };
  return (
    <PatternStory path={`/subjects/${gameId}/the-lantern-game/game${gameVisitSearch(visit)}`} visitor="Signed Out">
      <AppShell>
        <SpecialistVisit>
          <GameProfile
            id={gameId}
            locale={locale}
            reader={null}
            visit={visit}
            session="signed-out"
            transport={fixture.transport}
            search={async () => []}
            onNavigate={() => {}}
          />
        </SpecialistVisit>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Catalogue/Games/Game Current Assertion Visit',
  id: 'pages-catalogue-game-current-assertion-visit',
  component: CurrentGameVisit,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The correction visit opens one exact current classification occurrence, showing its native value, rank, qualifiers and grouped source evidence with a return to the original public reading.',
      },
    },
  },
} satisfies Meta<typeof CurrentGameVisit>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SelectedCurrentEvidence: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const region = { name: m.game_visit_inspection_title() };
    const current = await canvas.findByRole('region', region);
    await expect(current).toHaveAttribute('data-game-inspected-assertion', inspected);
    const button = canvasElement.querySelector<HTMLButtonElement>(`[data-game-inspect-assertion="${other}"]`)!;
    const original = canvasElement.querySelector<HTMLButtonElement>(`[data-game-inspect-assertion="${inspected}"]`)!;
    await expect(button.getAttribute('aria-label')).not.toBe(original.getAttribute('aria-label'));
    button.focus();
    await userEvent.keyboard('{Enter}');
    const first = canvas.getByRole('region', region);
    await expect(within(first).getByRole('heading')).toHaveFocus();
    await expect(first).toHaveAttribute('data-game-inspected-assertion', other);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await expect(button).toHaveFocus();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByRole('link', { name: m.game_visit_return() })).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/${gameId}/the-lantern-game`,
    );
    original.focus();
    await userEvent.keyboard('{Enter}');
    const reopened = canvas.getByRole('region', region);
    await expect(reopened).toHaveAttribute('data-game-inspected-assertion', inspected);
    await expect(
      within(reopened).getByRole('link', { name: 'https://example.test/selected-genre-source' }),
    ).toBeVisible();
  },
};
