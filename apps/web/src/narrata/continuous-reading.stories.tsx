import type { DocumentNode } from '@rezics/document';
import { choiceBlock, variantBlock, type ChoiceOption } from '@rezics/narrata';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { getLocale } from '../paraglide/runtime';
import { narrataReaderCopy } from './reader-copy';
import { StormLedgerPreview } from './storm-ledger-preview';
import { openStormLedger, type PrepareChapter } from './storm-ledger-reader-fixture';

const key = (n: number) => (200 + n).toString(16).padStart(32, '0');
const prepare: PrepareChapter = (scene, language, original, occurrence) => {
  const text = (en: string, zh: string) => (language === 'en' ? en : zh);
  const p = (n: number, en: string, zh: string): DocumentNode => ({
    type: 'paragraph',
    attrs: { id: 'watch-' + n },
    content: [{ type: 'text', text: text(en, zh) }],
  });
  const choice = (n: number, ...options: ChoiceOption[]) =>
    choiceBlock(
      'question-' + n,
      { choicePointId: 'choice-point:' + key(n), options },
      text('A decision awaits.', '请做出选择。'),
    );
  const option = (
    n: number,
    en: string,
    zh: string,
    outcome: ChoiceOption['outcome'] = { kind: 'continue' },
    reply?: string,
  ): ChoiceOption => ({
    id: 'option:' + key(n),
    label: text(en, zh),
    outcome,
    ...(reply && { reply }),
  });
  if (scene === 'ledger')
    return {
      ...original,
      doc: {
        type: 'doc',
        content: [
          p(
            10,
            'On the quay, you find the last page of the ledger under a coil of wet rope.',
            '你在码头一卷湿漉漉的缆绳下，找到了日志的最后一页。',
          ),
          choice(
            8,
            option(
              10,
              'Take the page back upstairs',
              '把这一页带回楼上',
              { kind: 'return' },
              text('You spread the damp page on the desk.', '你把潮湿的纸页摊在桌上。'),
            ),
          ),
        ],
      },
    };
  if (scene !== 'signal') return original;
  const content = [
    p(
      1,
      'The watch changes at midnight. Your relief has left a lantern burning on the desk.',
      '午夜交班，接班人在桌上留了一盏亮着的灯。',
    ),
    choice(1, option(1, 'Lift the lantern', '提起灯笼')),
    p(
      2,
      'Light pools along the edge of the chart. Two ships are due, but the bell has only one rope.',
      '灯光沿海图边缘铺开。两条船即将进港，钟上却只有一根绳。',
    ),
    choice(
      2,
      {
        ...option(2, 'Ring twice for the ferry', '敲两下钟，通知渡轮'),
        effects: [{ key: 'ferry', op: 'set', value: 1 }],
      },
      option(3, 'Wait for the fishing boat', '等待渔船'),
    ),
    variantBlock(
      'watch-3',
      {
        variantId: 'variant:' + key(3),
        alternatives: [
          {
            id: 'alternative:' + key(3),
            when: [{ key: 'ferry', op: 'eq', value: 1 }],
            text: text('The ferry answers with a low whistle.', '渡轮发出低沉的汽笛声作为回应。'),
          },
        ],
      },
      text('A net drips over the gunwale of the fishing boat.', '渔网搭在渔船的舷边，往下滴着水。'),
    ),
    choice(3, option(4, 'Unfold the chart', '展开海图')),
    p(
      4,
      'Someone has drawn a pencil line out to the quay. The last page of the storm ledger is missing.',
      '有人用铅笔画了一条通往码头的线。风暴日志却少了最后一页。',
    ),
    choice(4, option(5, 'Search the quay', '去码头找找', { kind: 'call', occurrenceId: occurrence('ledger') })),
    p(
      5,
      'The ink runs as you read. A small cross marks the only deep channel.',
      '读到一半，墨水便晕开了。一个小小的十字标记着唯一的深水航道。',
    ),
    choice(5, option(6, 'Read the night watch report', '阅读夜班报告')),
    p(
      6,
      'At half past ten the far buoy broke loose. A boy from the sail loft saw it first, drifting in the light cast by the bakery window.',
      '十点半，远处的浮标挣脱了。帆布工坊的学徒最先看见它，在面包店的灯光里漂着。',
    ),
    p(
      7,
      'A baker came out with flour still on her hands. She pointed to the harbor mouth. Each time a wave rose she lost sight of the marker.',
      '面包师手上还沾着面粉就跑了出来。她指向港口，每来一个浪头，标记就会从她眼前消失。',
    ),
    p(
      8,
      'Nobody could agree how far it had traveled. The boy said twenty yards. The baker thought fifty. They drew their estimates in flour on the sill.',
      '谁也说不清浮标漂了多远。学徒说二十码，面包师觉得有五十码。他们用窗台上的面粉画出了各自的估计。',
    ),
    p(
      9,
      'Before the tide turned, the keeper tied a length of white cloth to the old iron post at the foot of the steps. It fluttered directly over the shoal.',
      '潮水转向之前，守塔人把一条白布系在台阶下的旧铁柱上。白布恰好在浅滩上方飘动。',
    ),
    p(
      11,
      'Two boats crossed the channel before the rain came in. The first scraped a keel. The second sounded the water with a length of chain and made it through safely.',
      '下雨前有两条船通过航道。第一条擦到了船底。第二条用铁链测了水深，平安通过。',
    ),
    p(
      12,
      'Now the baker has closed the shutters against the rain. From the watch room the only light is yours.',
      '现在面包师已经关上百叶窗挡雨。从值班室望去，只剩你的灯亮着。',
    ),
    choice(
      6,
      option(7, 'Send the boats home by the deep channel', '让船只沿深水航道返航', {
        kind: 'goto',
        occurrenceId: occurrence('rescued'),
      }),
      option(8, 'Begin a new watch at this desk', '在这张桌子前开始新一轮值班', {
        kind: 'goto',
        occurrenceId: occurrence('signal'),
      }),
      option(9, 'Leave the signal unlit until dawn', '等到天亮再点亮信号灯', { kind: 'end' }),
    ),
  ];
  return { ...original, doc: { type: 'doc', content } };
};

async function openWatch(locale: Parameters<typeof openStormLedger>[0]) {
  const reader = await openStormLedger(locale, undefined, prepare);
  // Scope positions to one Storybook mount, like its simulated save.
  try {
    const key = 'storybook.watch.' + locale;
    window.localStorage.removeItem(key);
    reader.source.anchorKey = key;
  } catch {
    // This story also works when the viewer has disabled local storage.
  }
  return reader;
}

function Watch() {
  return <StormLedgerPreview load={openWatch} />;
}

const meta = {
  title: 'Book/Reader/Continuous reading',
  component: Watch,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Watch>;
export default meta;
type Story = StoryObj<typeof meta>;

export const NightWatch: Story = {};
export const ReviseTheSignal: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = narrataReaderCopy(getLocale());
    const press = async (name: RegExp | string) => userEvent.click(await canvas.findByRole('button', { name }));
    const ferry = getLocale().startsWith('zh-') ? '敲两下钟，通知渡轮' : 'Ring twice for the ferry';
    await press(/Lift the lantern|提起灯笼/);
    await press(ferry);
    await press(/Unfold the chart|展开海图/);
    await press(/Search the quay|去码头找找/);
    await press(/Take the page|带回楼上/);
    await expect(await canvas.findByRole('region', { name: /The ink runs|墨水便晕开了/ })).toHaveFocus();
    await press(copy.reconsider + ' · ' + copy.visit + ' 2');
    await expect(await canvas.findByRole('button', { name: ferry })).toHaveAccessibleDescription(copy.priorAnswer);
    await press(/Wait for the fishing boat|等待渔船/);
    await expect(await canvas.findByRole('region', { name: /A net drips|渔网搭在/ })).toHaveFocus();
    await expect(canvas.queryByText(/The ferry answers|渡轮发出/)).toBeNull();
    await userEvent.click(canvas.getByText(copy.history));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: copy.history }));
    await userEvent.click(await dialog.findByRole('button', { name: /Ring twice|敲两下钟/ }));
    await expect(await canvas.findByRole('region', { name: /The ferry answers|渡轮发出/ })).toHaveFocus();
    await expect(canvas.queryByText(/A net drips|渔网搭在/)).toBeNull();
  },
};
