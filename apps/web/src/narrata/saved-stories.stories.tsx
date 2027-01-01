import type { Meta, StoryObj } from '@storybook/react-vite';
import { within } from 'storybook/test';
import { useMemo } from 'react';
import { getLocale } from '../paraglide/runtime';
import { PatternStory } from '../stories/page';
import { ReaderFailure } from './contract';
import { SavedStories } from './saved-stories';
import type { SavedEdition, SavesTransport } from './saved-editions';

const current = () => true;
const onRetire = () => () => {};
function shelf(
  chinese: boolean,
  scenario: 'preview' | 'manage' | 'interrupted' | 'unchanged' | 'read-only' | 'same-title',
): SavesTransport {
  const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + n.toString(16).padStart(12, '0');
  const current = id(742);
  const saved: SavedEdition[] = [
    {
      catalogueId: id(1),
      releaseId: current,
      earlier: false,
      title: chinese ? '港湾灯火 · 风暴日志' : 'Harbor Lights · The Storm Ledger',
      latest: null,
      availability: 'ready',
      language: 'zh-Hans',
      generation: 0,
      revision: 7,
      cursor: 5,
      count: 5,
      bookmarks: 1,
      endings: 0,
      updatedAt: '2026-12-26T10:32:20Z',
    },
    {
      catalogueId: id(1),
      releaseId: id(617),
      earlier: true,
      title: chinese ? '港湾灯火 · 风暴日志' : 'Harbor Lights · The Storm Ledger',
      latest: current,
      availability: 'ready',
      language: 'en',
      generation: 0,
      revision: 32,
      cursor: 18,
      count: 24,
      bookmarks: 3,
      endings: 2,
      updatedAt: '2026-12-24T09:58:09Z',
    },
    {
      catalogueId: id(2),
      releaseId: id(587),
      earlier: false,
      title: null,
      latest: null,
      availability: 'denied',
      language: 'fr',
      generation: 0,
      revision: 91,
      cursor: 83,
      count: 86,
      bookmarks: 4,
      endings: 1,
      updatedAt: '2026-11-18T06:18:41Z',
    },
  ];
  if (scenario === 'same-title') {
    const earlier = saved[1]!;
    saved.splice(2, 0, { ...earlier, releaseId: earlier.releaseId.replace('-6c1e-', '-6d1e-') });
  }
  if (scenario === 'read-only') saved.shift();
  let interrupt = scenario === 'interrupted' || scenario === 'unchanged';
  const receipts = new Set<string>();
  return {
    async list() {
      return {
        items: saved.slice(),
        before: null,
        writable: scenario !== 'read-only',
        maxRecords: 4096,
        maxBytes: 8388608,
        usedBytes: saved.length * (interrupt ? 2689000 : 21520),
        usedRecords: saved.length * 5,
      };
    },
    async status(item) {
      const record = saved.find((row) => row.catalogueId === item.catalogueId && row.releaseId === item.releaseId);
      return {
        generation: record?.generation ?? item.generation + 1,
        revision: record?.revision ?? 0,
        writable: scenario !== 'read-only',
      };
    },
    async trash(item, key) {
      if (interrupt && scenario === 'unchanged') {
        interrupt = false;
        throw new ReaderFailure('uncertain');
      }
      if (receipts.has(key)) return;
      const at = saved.indexOf(item);
      if (at < 0) throw new ReaderFailure('conflict');
      saved.splice(at, 1);
      receipts.add(key);
      if (interrupt) {
        interrupt = false;
        throw new ReaderFailure('uncertain');
      }
    },
  };
}
function Window({ scenario }: { scenario: Parameters<typeof shelf>[1] }) {
  const locale = getLocale();
  const preview = scenario === 'preview';
  const source = useMemo(() => shelf(locale.startsWith('zh'), scenario), [scenario, locale]);
  return (
    <PatternStory visitor="Signed In" path={preview ? '/library' : '/library/continue'}>
      <main className="mx-auto max-w-6xl p-4 sm:p-8">
        <SavedStories
          key={locale + scenario}
          current={current}
          onRetire={onRetire}
          source={source}
          preview={preview}
          locale={locale}
        />
      </main>
    </PatternStory>
  );
}
const meta = {
  title: 'Library/Interactive Reading',
  component: Window,
  parameters: { layout: 'fullscreen' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findAllByRole('listitem', {}, { timeout: 20_000 });
  },
} satisfies Meta<typeof Window>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Manage: Story = { args: { scenario: 'manage' } };
export const Preview: Story = { args: { scenario: 'preview' } };
export const LostConfirmation: Story = { args: { scenario: 'interrupted' } };
export const StillSaved: Story = { args: { scenario: 'unchanged' } };
export const ReadOnly: Story = { args: { scenario: 'read-only' } };
export const MatchingEarlierEditions: Story = { args: { scenario: 'same-title' } };
