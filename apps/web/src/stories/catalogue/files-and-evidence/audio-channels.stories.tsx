import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Catalogue/Files and Evidence/Audio channels',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

function chimes(mode: 'original' | 'edit' | 'opposite' | 'guide-left' | 'guide-right', lastRightChange = 1) {
  const rate = 48_000;
  const rising = [330, 392, 440, 494];
  const falling = [294, 262, 247, 220];
  const parts = mode === 'guide-left' ? [rising, falling] : mode === 'guide-right' ? [falling, rising] : undefined;
  const frames = mode === 'original' || mode === 'edit' ? rate : rate * 2;
  const bytes = new Uint8Array(44 + frames * 4);
  const wav = new DataView(bytes.buffer);
  const text = new TextEncoder();
  bytes.set(text.encode('RIFF'));
  wav.setUint32(4, bytes.length - 8, true);
  bytes.set(text.encode('WAVEfmt '), 8);
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 2, true);
  wav.setUint32(24, rate, true);
  wav.setUint32(28, rate * 4, true);
  wav.setUint16(32, 4, true);
  wav.setUint16(34, 16, true);
  bytes.set(text.encode('data'), 36);
  wav.setUint32(40, bytes.length - 44, true);
  function note(hz: number, t: number) {
    return Math.round(16_500 * Math.exp(-12 * t) * Math.sin(2 * Math.PI * hz * t));
  }
  for (let i = 0; i < frames; i++) {
    const t = (i % (rate / 2)) / rate;
    const beat = Math.floor((i * 2) / rate);
    const left = note(parts?.[0]?.[beat] ?? 330, t);
    let right = parts ? note(parts[1]![beat]!, t) : left;
    if (mode === 'opposite' && i >= rate) right = -left;
    if (mode === 'edit' && i === rate - 1) right += lastRightChange;
    wav.setInt16(44 + 4 * i, left, true);
    wav.setInt16(46 + 4 * i, right, true);
  }
  return new File([bytes], 'chime-' + mode + '.wav', { type: 'audio/wav' });
}

async function enterTime(field: HTMLElement, seconds: string) {
  await userEvent.clear(field);
  await userEvent.type(field, seconds + '{Enter}');
}

export const OneChangedSample: StoryObj<typeof meta> = {
  name: 'One unequal sample pair beyond the selected passage',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=audio" />,
  play: async ({ canvas }) => {
    const loaded = { timeout: 15_000 };
    await userEvent.upload(await canvas.findByLabelText(m.asset_tool_file(), {}, loaded), chimes('original'));
    await canvas.findByText(m.asset_media_channels_identical(), {}, loaded);
    await userEvent.click(canvas.getByRole('button', { name: m.asset_tool_compare() }));
    const second = within(await canvas.findByRole('region', { name: m.asset_tool_audio() + ' B' }));
    await userEvent.upload(second.getByLabelText(m.asset_tool_file()), chimes('edit'));
    const end = await second.findByRole('spinbutton', { name: m.asset_media_end() }, loaded);
    await enterTime(end, '0.5');
  },
};

export const TwoExports: StoryObj<typeof meta> = {
  name: 'Two exports with the same name and the same channel counts',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=audio" />,
  play: async ({ canvas }) => {
    const loaded = { timeout: 15_000 };
    await userEvent.upload(await canvas.findByLabelText(m.asset_tool_file(), {}, loaded), chimes('edit'));
    await canvas.findByRole('spinbutton', { name: m.asset_media_start() }, loaded);
    await userEvent.click(canvas.getByRole('button', { name: m.asset_tool_compare() }));
    const second = within(await canvas.findByRole('region', { name: m.asset_tool_audio() + ' B' }));
    await userEvent.upload(second.getByLabelText(m.asset_tool_file()), chimes('edit', 2));
    await canvas.findAllByText(
      m.asset_media_pair_first({
        channel: m.asset_media_pair_right(),
        seconds: (0.999).toLocaleString(getLocale()),
        frame: (48_000).toLocaleString(getLocale()),
      }),
      { normalizer: (text) => text },
      loaded,
    );
  },
};

export const ReplaceExport: StoryObj<typeof meta> = {
  ...TwoExports,
  name: 'Select the last frame and replace the other export without losing the cue',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await TwoExports.play!(context);
    const { canvas } = context;
    const a = within(canvas.getByRole('region', { name: m.asset_tool_audio() + ' A' }));
    const b = within(canvas.getByRole('region', { name: m.asset_tool_audio() + ' B' }));
    const cue = { name: m.asset_media_pair_select({ seconds: (0.999).toLocaleString(getLocale()) }) };
    await userEvent.click(b.getByRole('button', cue));
    const head = b.getByRole('slider', { name: m.asset_media_position() });
    await expect(head).toHaveAttribute('aria-valuenow', '0.499');
    await expect(head).toHaveAttribute('max', '1');
    await expect(a.getByRole('slider', { name: m.asset_media_position() })).toHaveAttribute('aria-valuenow', '0');
    await userEvent.upload(a.getByLabelText(m.asset_tool_file()), chimes('edit', 2));
    await canvas.findAllByText(m.asset_media_pair_match(), {}, { timeout: 15_000 });
    await expect(b.queryByRole('button', cue)).toBeNull();
    await expect(head).toHaveAttribute('aria-valuenow', '0.499');
  },
};

export const ListenInMono: StoryObj<typeof meta> = {
  name: 'Only the first two notes survive mono playback',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=audio" />,
  play: async ({ canvas }) => {
    const loaded = { timeout: 15_000 };
    await userEvent.upload(await canvas.findByLabelText(m.asset_tool_file(), {}, loaded), chimes('opposite'));
    await userEvent.click(await canvas.findByRole('button', { name: m.asset_media_loop() }, loaded));
    await userEvent.click(canvas.getByRole('button', { name: m.asset_media_mono(), exact: true }));
  },
};

export const SplitParts: StoryObj<typeof meta> = {
  name: 'The rising part changes sides in the second recording',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=audio" />,
  play: async ({ canvas }) => {
    const loaded = { timeout: 15_000 };
    await userEvent.upload(await canvas.findByLabelText(m.asset_tool_file(), {}, loaded), chimes('guide-left'));
    await userEvent.click(await canvas.findByRole('button', { name: m.asset_media_listen_left() }, loaded));
    await userEvent.click(canvas.getByRole('button', { name: m.asset_tool_compare() }));
    const other = within(await canvas.findByRole('region', { name: m.asset_tool_audio() + ' B' }));
    await userEvent.upload(other.getByLabelText(m.asset_tool_file()), chimes('guide-right'));
    await userEvent.click(await other.findByRole('button', { name: m.asset_media_listen_right() }, loaded));
  },
};

export const CallAndResponse: StoryObj<typeof meta> = {
  name: 'Play the first four notes and leave two seconds to answer',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=audio" />,
  play: async ({ canvas }) => {
    const end = await canvas.findByRole('spinbutton', { name: m.asset_media_end() }, { timeout: 15_000 });
    await enterTime(end, '2');
    await userEvent.click(canvas.getByRole('button', { name: m.asset_media_loop() }));
    await userEvent.click(await canvas.findByRole('checkbox', { name: m.asset_media_gap({ seconds: '2' }) }));
  },
};

export const LaterStart: StoryObj<typeof meta> = {
  name: 'Set a later start before moving the end',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=audio" />,
  play: async ({ canvas }) => {
    const start = await canvas.findByRole('spinbutton', { name: m.asset_media_start() }, { timeout: 15_000 });
    await enterTime(start, '0.5');
    await enterTime(canvas.getByRole('spinbutton', { name: m.asset_media_end() }), '1.5');
    await enterTime(start, '2.5');
  },
};

export const MovePassage: StoryObj<typeof meta> = {
  ...LaterStart,
  name: 'Move to the final two notes and back without the intervening note',
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await LaterStart.play!(context);
    const { canvas } = context;
    const play = canvas.getByRole('button', { name: m.asset_media_play(), exact: true });
    const end = canvas.getByRole('spinbutton', { name: m.asset_media_end() });
    const head = canvas.getByRole('slider', { name: m.asset_media_position() });
    await expect(play).toBeDisabled();
    await enterTime(end, '3.5');
    await expect(play).toBeEnabled();
    await expect(head).toHaveAttribute('aria-valuenow', '2.5');
    await enterTime(end, '1.5');
    await expect(play).toBeDisabled();
    await enterTime(canvas.getByRole('spinbutton', { name: m.asset_media_start() }), '0.5');
    await expect(play).toBeEnabled();
    head.focus();
    await userEvent.keyboard('{End}');
    await expect(head).toHaveAttribute('aria-valuenow', '1.5');
  },
};
