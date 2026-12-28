import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Catalogue/Files and Evidence/Audio channels',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

function chimes(mode: 'original' | 'edit' | 'opposite') {
  const rate = 48_000;
  const frames = mode === 'opposite' ? rate * 2 : rate;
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
  for (let i = 0; i < frames; i++) {
    const t = (i % (rate / 2)) / rate;
    const value = Math.round(16_500 * Math.exp(-12 * t) * Math.sin(2 * Math.PI * 330 * t));
    wav.setInt16(44 + 4 * i, value, true);
    const right = i >= rate ? -value : mode === 'edit' && i === rate - 1 ? value + 1 : value;
    wav.setInt16(46 + 4 * i, right, true);
  }
  return new File([bytes], 'chime-' + mode + '.wav', { type: 'audio/wav' });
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
    await userEvent.clear(end);
    await userEvent.type(end, '0.5{Enter}');
  },
};

export const ListenInMono: StoryObj<typeof meta> = {
  name: 'Only the first two notes survive mono playback',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=audio" />,
  play: async ({ canvas }) => {
    const loaded = { timeout: 15_000 };
    await userEvent.upload(await canvas.findByLabelText(m.asset_tool_file(), {}, loaded), chimes('opposite'));
    await userEvent.click(await canvas.findByRole('button', { name: m.asset_media_loop() }, loaded));
    await userEvent.click(canvas.getByRole('checkbox', { name: m.asset_media_listen_mono() }));
  },
};

export const CallAndResponse: StoryObj<typeof meta> = {
  name: 'Play the first four notes and leave two seconds to answer',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=audio" />,
  play: async ({ canvas }) => {
    const end = await canvas.findByRole('spinbutton', { name: m.asset_media_end() }, { timeout: 15_000 });
    await userEvent.clear(end);
    await userEvent.type(end, '2{Enter}');
    await userEvent.click(canvas.getByRole('button', { name: m.asset_media_loop() }));
    await userEvent.click(await canvas.findByRole('checkbox', { name: m.asset_media_gap({ seconds: '2' }) }));
  },
};
