import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { MusicRequest, MusicResponse, MusicSubmission } from '@rezics/operations/music';
import { musicDigest } from '@rezics/client/music-library';
import { ChoicesPage } from './choices';
import { MusicDockProvider } from './dock';
import { MusicStudio } from './studio';
import type { MusicAccess } from './transport';

// A silent calibration file exercises the same chunk verification and playback paths as a release.
function silence() {
  const bytes = new Uint8Array(44 + 16000 * 12);
  const view = new DataView(bytes.buffer);
  const ascii = (index: number, text: string) => bytes.set(new TextEncoder().encode(text), index);
  ascii(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, bytes.length - 44, true);
  return bytes;
}

const tracks = [
  [
    'Last Light Through the Nave',
    'A held breath in the empty chapel. Warm strings thin to a quiet pulse as the truth comes into focus.',
  ],
  ['Beyond the Glass', 'An uncertain pause between footsteps in a moonlit garden.'],
  ['No Letters from Home', 'Solo piano for a solitary train ride through wet streets.'],
  ['Low Tide', 'Slow overlapping textures for the long walk back to the quay.'],
  ['Cathedral of Salt', 'Twilight filters through the windows. Low strings return to a suspended chord.'],
] as const;
const uuid = (n: number) => '01900000-0000-7000-8000-' + String(n).padStart(12, '0');
function example(): MusicAccess {
  const bytes = silence();
  const records = musicDigest(bytes).then((sha256) =>
    Array.from({ length: 21 }, (_, i): MusicSubmission => ({
      id: uuid(i),
      versionId: uuid(100 + i),
      recordingId: uuid(200 + i),
      title: tracks[i % 5]![0] + (i >= 5 ? ' · ' + (i + 1) : ''),
      source: tracks[i % 5]![1],
      state: 'published',
      nextIndex: 1,
      attribution: i % 2 ? 'Rae M.' : 'Mirai Studio',
      mediaType: 'audio/wav',
      byteCount: bytes.length,
      sha256,
      license: i % 2 ? 'CC0-1.0' : 'CC-BY-4.0',
      bpm: 64 + i * 2,
      channels: 1,
      sampleRate: 8000,
      duration: 12,
      loopMode: 'loop',
      loopStartFrame: 16000,
      loopEndFrame: 80000,
    })),
  );
  const music = async <K extends keyof MusicRequest>(op: K, input: MusicRequest[K]) => {
    const items = await records;
    const first = items[0]!;
    let response: MusicResponse[keyof MusicResponse];
    if (op === 'list' && 'queue' in input) {
      response =
        input.queue === 'published'
          ? input.cursor
            ? { items: items.slice(20), next: null }
            : { items: items.slice(0, 20), next: 'remaining' }
          : { items: [{ ...first, state: 'pending' }], next: null };
    } else if (op === 'read') response = { index: 0, base64: bytes.toBase64(), sha256: first.sha256 };
    else if (op === 'resolve') response = { items: items.slice(0, 4) };
    else if (op === 'review' && 'approve' in input)
      response = { ...first, state: input.approve ? 'published' : 'rejected' };
    else if (op === 'withdraw') response = { ...first, state: 'withdrawn' };
    else throw new Error('No uploads in the example');
    return response as MusicResponse[K];
  };
  return {
    music,
    async search(input) {
      if (!input.cursor) return { hits: [], nextCursor: 'later' };
      return {
        hits: (await records).slice(0, 4).map((item, i) => ({
          subjectId: item.versionId,
          type: 'rezics:AssetVersion',
          title: item.title,
          excerpt: item.source,
          postId: uuid(300 + i),
          revisionId: uuid(400 + i),
          matchedBy: 'about' as const,
          language: 'en',
        })),
        nextCursor: null,
      };
    },
  };
}
function Visit({ children }: { children: (access: MusicAccess) => ReactNode }) {
  const [query] = useState(() => new QueryClient());
  const [access] = useState(example);
  return (
    <QueryClientProvider client={query}>
      <MusicDockProvider>
        <main className="mx-auto max-w-4xl p-4">{children(access)}</main>
      </MusicDockProvider>
    </QueryClientProvider>
  );
}

const meta = { title: 'Discover/Open music', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Listening: Story = {
  render: () => <Visit>{(access) => <ChoicesPage music access={access} studio />}</Visit>,
};
export const Introductions: Story = {
  render: () => <Visit>{(access) => <ChoicesPage music={false} access={access} />}</Visit>,
};
export const Publishing: Story = {
  render: () => (
    <Visit>
      {(access) => (
        <MusicStudio
          access={access}
          canCreate
          create={async () => {
            throw new Error('No writes in the example');
          }}
          upload
          review
          view
        />
      )}
    </Visit>
  ),
};
