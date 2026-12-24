import type { Meta, StoryObj } from '@storybook/react-vite';
import { LiteraryReaderEntry } from '../../../features/catalogue/literary-reader/entry';
import { BookStory } from '../../support/book-showcase-story';
import { literaryGrainExample } from '../../../features/catalogue/literary-reader/examples';
import { grainExample, literaryReaderContext } from '../../support/literary-grain-story';

const meta = {
  title: 'Book/Components/Edition List',
  component: LiteraryReaderEntry,
  args: { ...grainExample('schema:Book'), view: 'editions' },
} satisfies Meta<typeof LiteraryReaderEntry>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Editions: Story = {
  parameters: { __id: 'pages-subjects-literary-grain--editions', layout: 'fullscreen', controls: { disable: true } },
  render: () => <BookStory view="editions" member={false} />,
};

export const LongJapanese: Story = {
  decorators: [literaryReaderContext],
  parameters: { __id: 'pages-subjects-literary-grain--long-japanese' },
  args: {
    ...grainExample('schema:Book'),
    view: 'editions',
    locale: 'ja',
    work: {
      ...literaryGrainExample('schema:Book').work,
      labels: { ja: '港の物語・遥かなる海を渡る人々と終わることのない旅の記録'.repeat(4) },
    },
  },
};
export const TraditionalChinese: Story = {
  decorators: [literaryReaderContext],
  parameters: { __id: 'pages-subjects-literary-grain--traditional-chinese' },
  args: {
    ...grainExample('schema:Book'),
    view: 'editions',
    locale: 'zh-Hant',
    work: {
      ...literaryGrainExample('schema:Book').work,
      labels: { 'zh-Hant': '海港的故事：在漫長的旅途中記錄人們與城市變遷的小說'.repeat(4) },
    },
  },
};
