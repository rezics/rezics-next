import type { Meta, StoryObj } from '@storybook/react-vite';
import { withSurface } from '../stories/support.tsx';
import { MetaLine } from './meta-line.tsx';

const meta = {
  title: 'Data Display/Meta Line',
  component: MetaLine,
  args: { items: [] },
  decorators: [withSurface],
  parameters: { layout: 'centered' },
} satisfies Meta<typeof MetaLine>;
export default meta;
type Story = StoryObj<typeof meta>;

function Examples({ locale }: { locale: 'en' | 'zh-Hans' }) {
  const items =
    locale === 'en'
      ? ['Mira Okabe', '@mira', '5 days ago', 'Edited', 'Public post']
      : ['冈部未来', '@mira', '5 天前', '已编辑', '公开帖子'];
  return (
    <main lang={locale} className="w-[min(100vw-3rem,32rem)] space-y-6">
      <section className="grid gap-2 text-sm">
        <MetaLine items={items.slice(0, 2)} />
        <MetaLine items={items.slice(0, 3)} />
        <MetaLine items={items} />
      </section>
      <MetaLine
        className="block max-w-60 text-sm"
        items={[
          items[0],
          locale === 'en'
            ? 'A long descriptive item that wraps across several lines in a narrow metadata container'
            : '这是一段很长的描述内容，会在较窄的元数据容器中换成数行显示',
          items[2],
          items[3],
          items[4],
        ]}
      />
    </main>
  );
}

export const English: Story = {
  render: () => <Examples locale="en" />,
};
export const SimplifiedChinese: Story = {
  render: () => <Examples locale="zh-Hans" />,
};
