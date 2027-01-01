import accounts from '../../../kernel/recorded/accounts.json';
import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { visualNovelGenre } from '../../../kernel/fixtures/game-genres';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { gameItemFragment } from '../../../features/catalogue/game-content-visit';
import {
  gameDirector,
  gameId,
  gameSubjectMap,
  gameSummary,
  letterReleases,
  visualNovel,
} from '../../../kernel/fixtures/game-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

function packageSlot(number: number) {
  const holder = gameId(number);
  return { holder, statement: gameSubjectMap.get(holder)!.statements['rezics:requires']![0]!.id };
}

function prerequisiteReturn(previousTarget: number) {
  const holder = gameId(546);
  const fact = gameSubjectMap.get(holder)!.statements['rezics:requires']![1]!;
  return gameItemFragment({
    group: 'package',
    ...packageSlot(546),
    compare: packageSlot(541),
    evidence: { holder, statement: fact.id, revision: fact.rezics.revision, target: gameId(previousTarget) },
  });
}

function VisualNovelWork({
  entry = 'work',
}: {
  entry?: 'work' | 'exact' | 'pack' | 'linux' | 'cartridge' | 'changed' | 'withdrawn' | 'redirect' | 'retarget';
}) {
  const locale = getLocale();
  const prepare = useMemo(
    () => () =>
      prepareGameShowcase(
        entry === 'linux' ? 'package-failure' : entry === 'redirect' ? 'prerequisite-withdrawn' : 'rich',
        'show',
      ),
    [entry],
  );
  const id =
    entry === 'work'
      ? visualNovel.id
      : letterReleases[
          { pack: 0, changed: 0, withdrawn: 0, redirect: 0, retarget: 0, cartridge: 1, exact: 2, linux: 3 }[entry]
        ]!.id;
  const fragment =
    entry === 'redirect'
      ? prerequisiteReturn(547)
      : entry === 'retarget'
        ? prerequisiteReturn(549)
        : entry === 'changed'
          ? gameItemFragment({ group: 'package', ...packageSlot(541), compare: packageSlot(542) })
          : entry === 'withdrawn'
            ? gameItemFragment({
                group: 'package',
                ...packageSlot(541),
                compare: packageSlot(548),
                evidence: {
                  holder: gameId(548),
                  statement: gameSubjectMap.get(gameId(548))!.statements['rezics:packageKind']![0]!.id,
                  revision: 1,
                },
              })
            : '';
  const start = subjectHref({ id, label: gameSummary(id, locale).label.value }, locale).href;
  return (
    <PageStory
      key={locale + entry}
      visitor="Signed In"
      accountId={accounts.accounts[0]!.id}
      credentialMode="session"
      path={start + fragment}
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
          'The Ferryman’s Letters has two Windows releases. Find the one with Traditional Chinese, then return to the work and check which characters appear with minor spoilers. The catalogue links to a download from Contents. All records are fictional.',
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
    for (const genre of [visualNovelGenre.id, gameId(27)]) {
      const link = await hero.findByRole('link', { name: gameSummary(genre, getLocale()).label.value });
      await expect(link).toHaveAttribute('href', expect.stringContaining('/subjects/' + genre + '/'));
    }
    await expect(page.getByRole('tab', { name: m.subject_overview() })).toHaveAttribute('aria-selected', 'true');
    await expect(hero.getByRole('link', { name: m.game_choose_release() })).toHaveAttribute(
      'href',
      expect.stringContaining('/editions'),
    );
    await expect(hero.getByRole('link', { name: m.subject_characters() })).toHaveAttribute(
      'href',
      expect.stringContaining('/characters'),
    );
    await expect(hero.queryByRole('link', { name: /files\.north-quay\.example/ })).toBeNull();
  },
};

export const WindowsReleases: Story = {
  name: 'Two Windows releases',
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('link', { name: m.game_choose_release() }, { timeout: 15000 }));
    const filters = await page.findByRole('group', { name: m.favorites_filter_page() }, { timeout: 15000 });
    await userEvent.click(within(filters).getByRole('button', { name: m.search_filters() }));
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.search_filters() }),
    );
    const platform = await dialog.findByRole('group', { name: m.game_reader_compare_platform_label() });
    await userEvent.click(within(platform).getByRole('button', { name: 'Windows' }));
    await userEvent.click(dialog.getByRole('button', { name: m.search_apply() }));
    await waitFor(() => expect(within(filters).getByRole('button', { name: m.search_filters() })).toHaveFocus());
    const matches = page.getAllByRole('link', { name: /Windows/ });
    await expect(matches).toHaveLength(2);
    await expect(matches[0]).toHaveAttribute('href', expect.stringContaining(letterReleases[0]!.id));
    await expect(matches[1]).toHaveAttribute('href', expect.stringContaining(letterReleases[2]!.id));
  },
};

export const Exact: Story = {
  name: 'Translated Windows release',
  args: { entry: 'exact' },
};

export const LanguagePack: Story = {
  name: 'Compare translation packages for Windows',
  args: { entry: 'pack' },
  parameters: {
    docs: {
      description: {
        story:
          'Compare the Traditional Chinese pack and the bilingual reader for the June Windows release. Follow a package and return, then replace it with the community translation. The later Windows release and the cartridge list Traditional Chinese directly.',
      },
    },
  },
};

export const PackageSourceReturn: Story = {
  ...LanguagePack,
  name: 'Interaction · compare package citations and return to the latest open source',
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  async play({ canvas, userEvent }) {
    const button = (name: RegExp) => canvas.findByRole('button', { name });
    await userEvent.click(await canvas.findByText(m.game_reader_packages(), {}, { timeout: 15_000 }));
    await userEvent.click(await button(/^Compare .*Traditional Chinese/));
    await userEvent.click(await button(/^Compare .*Bilingual reader/));
    const chinese = /Bilingual reader .*Traditional Chinese · Sources$/;
    const english = /Bilingual reader .*English · Sources$/;
    await userEvent.click(await button(chinese));
    await userEvent.click(await button(english));
    const other = await button(/Traditional Chinese language pack .*Traditional Chinese · Sources$/);
    other.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getAllByRole('link', { name: /^Source .*Language · Traditional Chinese ·/ })).toHaveLength(4);
    await expect(canvas.getByRole('link', { name: /^Source .*Language · English ·/ })).toBeVisible();
    await userEvent.keyboard(' ');
    await expect(await button(chinese)).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(canvas.getByRole('link', { name: /^Letters · Traditional Chinese language pack/ }));
    await userEvent.click(await canvas.findByRole('link', { name: m.recording_reader_return() }));
    await waitFor(() => expect(canvas.getByRole('button', { name: english })).toHaveFocus());
    await expect(await button(chinese)).toHaveAttribute('aria-expanded', 'false');
  },
};

export const WithdrawnSource: Story = {
  name: 'Return after a package source is withdrawn',
  args: { entry: 'withdrawn' },
  parameters: {
    docs: {
      description: {
        story:
          'The community translation still lists its type but no longer cites a source for it. Recheck the other package without substituting its evidence.',
      },
    },
  },
};

export const WithdrawnPrerequisite: Story = {
  name: 'Return after a required package redirects to a namesake',
  args: { entry: 'redirect' },
};

export const ChangedPrerequisite: Story = {
  name: 'Return to a requirement that now names a different package',
  args: { entry: 'retarget' },
};

export const ChangedRequirement: Story = {
  name: 'Return after a package changes its required release',
  args: { entry: 'changed' },
  parameters: {
    docs: {
      description: {
        story:
          'The second package now requires August. Keep the first June package and select a replacement without revealing the other release’s facts.',
      },
    },
  },
};

export const PackagePages: Story = {
  name: 'Linux release with a failed second package page',
  args: { entry: 'linux' },
  parameters: {
    docs: {
      description: {
        story:
          'Open the separate packages and advance past 20 typeface mods. Retry the failed page to reach Vollkorn. Compare it with Atkinson. Their identically named requirements point to different records.',
      },
    },
  },
};

export const Cartridge: Story = {
  name: 'Cartridge with no listed packages',
  args: { entry: 'cartridge' },
};

export const Characters: Story = {
  name: 'Characters with minor spoilers',
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const title = gameSummary(visualNovel.id, getLocale()).label.value;
    const heading = await page.findByRole('heading', { level: 1, name: title }, { timeout: 15000 });
    const hero = within(heading.closest<HTMLElement>('[data-game-lead]')!);
    await userEvent.click(await hero.findByRole('link', { name: m.subject_characters() }));
    const roster = await page.findByRole('group', { name: m.settings_spoiler_legend() }, { timeout: 15000 });
    const name = (id: number) => gameSummary(gameId(id), getLocale()).label.value;
    const captain = page.getByRole('link', { name: name(51) }).closest('article')!;
    const voice = within(captain).getByRole('link', { name: /Mei Lin|林美/ });
    await expect(voice).not.toHaveAttribute('target');
    await expect(voice).toHaveAttribute(
      'href',
      expect.stringContaining(encodeURIComponent('/characters#character-appearance-')),
    );
    await expect(page.queryByText(name(52))).toBeNull();
    await userEvent.click(within(roster).getByText(m.settings_spoiler_1_title()));
    await expect(page.getByRole('link', { name: name(52) })).not.toHaveAttribute('target');
    await expect(page.queryByText(name(503))).toBeNull();
  },
};

export const Download: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Find the download in Contents',
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('tab', { name: m.subject_contents() }, { timeout: 15000 }));
    await expect(await page.findByRole('link', { name: /files\.north-quay\.example/ })).toHaveAttribute(
      'href',
      'https://files.north-quay.example/letters',
    );
    await expect(page.queryByText(m.subject_relation_empty_page())).toBeNull();
  },
};
