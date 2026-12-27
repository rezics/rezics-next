import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { WorkTagHierarchy } from '../../../features/catalogue/work-tag-reading/hierarchy';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { Ever17Characters as CharactersPanel, ever17CharacterCounts } from '../../support/vndb-ever17-characters';
import { ever17Tags } from './ever17-tags-fixture';

const meta = {
  title: 'Subjects/Visual Novels/Ever17',
  id: 'pages-library-visual-novels',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Ever17({ initial }: { initial: 'characters' | 'tags' }) {
  const locale = getLocale();
  return (
    <main
      data-subject-id="01a2e170-0000-7000-8000-000000000017"
      className="mx-auto min-w-0 max-w-[132rem] space-y-4 px-4 py-6 sm:w-[90%] sm:space-y-6 sm:px-6 sm:py-10"
    >
      <h1 className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">Ever17 -the out of infinity-</h1>
      <Tabs defaultValue={initial} className="min-w-0 gap-6">
        <div className="border-b border-border">
          <TabsList variant="line" aria-label={m.subject_views()}>
            <TabsTrigger value="characters" className="px-3">
              {m.subject_characters()}
            </TabsTrigger>
            <TabsTrigger value="tags" className="px-3">
              {m.subject_tags()}
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="characters" className="min-w-0">
          <CharactersPanel locale={locale} />
        </TabsContent>
        <TabsContent value="tags" className="min-w-0">
          <WorkTagHierarchy data={ever17Tags} locale={locale} />
        </TabsContent>
      </Tabs>
    </main>
  );
}

export const Ever17Characters: Story = {
  name: 'Ever17 · Characters',
  parameters: { __id: 'pages-library-visual-novels--ever17-characters' },
  render: () => <Ever17 key="characters" initial="characters" />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('tab', { name: m.subject_characters() })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(canvasElement.querySelectorAll('[data-slot=character-directory-row]')).toHaveLength(
      ever17CharacterCounts[0],
    );
  },
};

export const CharacterSearch: Story = {
  name: 'Search disclosed characters and traits',
  tags: ['!dev', 'interaction'],
  render: () => <Ever17 key="search" initial="characters" />,
  play: async ({ canvasElement }) => {
    const panel = within(canvasElement);
    const rows = () => canvasElement.querySelectorAll<HTMLElement>('[data-slot=character-directory-row]');
    const field = panel.getByRole('searchbox', { name: m.subject_character_find() });
    await userEvent.click(panel.getByText(m.subject_character_compact()));
    await userEvent.type(field, 'Brown');
    await expect(rows()).toHaveLength(4);
    await expect(within(rows()[0]!).getByText('Brown')).toBeVisible();
    await userEvent.clear(field);
    await userEvent.type(field, 'Blick Winkel');
    await expect(rows()).toHaveLength(0);
    await expect(panel.getByText(m.subject_character_no_match())).toBeVisible();
    await userEvent.click(panel.getByText(m.settings_spoiler_1_title()));
    await expect(field).toHaveValue('');
    await expect(rows()).toHaveLength(ever17CharacterCounts[1]);
    await userEvent.click(panel.getByText(m.settings_spoiler_2_title()));
    await expect(rows()).toHaveLength(ever17CharacterCounts[2]);
    await userEvent.type(field, 'Blick Winkel');
    await expect(rows()).toHaveLength(1);
    await userEvent.click(panel.getByText(m.settings_spoiler_0_title()));
    await expect(rows()).toHaveLength(ever17CharacterCounts[0]);
    await expect(panel.queryByText('Blick Winkel')).toBeNull();
  },
};

export const Ever17Tags: Story = {
  name: 'Ever17 · Tags',
  parameters: { __id: 'pages-library-visual-novels--ever17-tags' },
  render: () => <Ever17 key="tags" initial="tags" />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('tab', { name: m.subject_tags() })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  },
};
