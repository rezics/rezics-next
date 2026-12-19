import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { gameDirector, gameSummary, visualNovel } from '../../../kernel/fixtures/game-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

function VisualNovelWork() {
  const locale = getLocale();
  const prepare = useMemo(() => () => prepareGameShowcase('rich', 'show'), []);
  const label = gameSummary(visualNovel.id, locale).label.value;
  return (
    <PageStory
      key={locale}
      visitor="Signed In"
      credentialMode="session"
      previewNewTabs
      path={subjectHref({ id: visualNovel.id, label }, locale).href}
      prepareFixture={prepare}
      audienceFixture="game"
      ratingsFixture="subject-ratings-empty"
    />
  );
}

const meta = {
  title: 'Subjects/Visual Novels/Works',
  id: 'pages-library-visual-novel-detail',
  component: VisualNovelWork,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Ferryman’s Letters is a synthetic visual novel set in North Quay. Its own author, language, artwork and download appear on the ordinary subject page. No work platform or developer has been supplied.',
      },
    },
  },
} satisfies Meta<typeof VisualNovelWork>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Main: Story = {
  name: 'Work overview',
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const title = gameSummary(visualNovel.id, getLocale()).label.value;
    const heading = await page.findByRole('heading', { level: 1, name: title }, { timeout: 15_000 });
    const hero = within(heading.closest<HTMLElement>('[data-game-lead]')!);
    await expect(await hero.findByRole('link', { name: gameDirector.label })).toBeVisible();
    await expect(hero.queryByRole('link', { name: /files\.north-quay\.example/ })).toBeNull();
    const contents = page.queryByRole('tab', { name: m.subject_contents() });
    if (contents) await userEvent.click(contents);
    await expect(await page.findByRole('link', { name: /files\.north-quay\.example/ })).toHaveAttribute(
      'href',
      'https://files.north-quay.example/letters',
    );
  },
};
