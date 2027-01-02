import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { audioSamples } from '../stories/support/audio-samples';
import {
  MUSIC_CHUNK_BYTES,
  type MusicRequest,
  type MusicResponse,
  type MusicSubmission,
} from '@rezics/operations/music';
import { CataloguePage } from './catalogue';
import { ChoicesPage } from './choices';
import { MusicDockProvider } from './dock';
import { MusicStudio } from './studio';
import type { MusicAccess } from './transport';

const uuid = (n: number) => '01900000-0000-7000-8000-' + String(n).padStart(12, '0');
function example(retry = false): MusicAccess {
  const items = Array.from({ length: 21 }, (_, i): MusicSubmission => {
    const { url: _url, title, ...sample } = audioSamples[i % audioSamples.length]!;
    return {
      ...sample,
      id: uuid(i),
      versionId: uuid(100 + i),
      recordingId: uuid(200 + i),
      title: title + (i >= audioSamples.length ? ' · ' + (i + 1) : ''),
      state: 'published',
      nextIndex: Math.ceil(sample.byteCount / MUSIC_CHUNK_BYTES),
      mediaType: 'audio/mpeg',
      channels: 2,
      sampleRate: 24000,
      loopMode: 'loop',
      loopStartFrame: 48000,
      loopEndFrame: 240000,
    };
  });
  const music = async <K extends keyof MusicRequest>(op: K, input: MusicRequest[K]) => {
    const first = items[0]!;
    let response: MusicResponse[keyof MusicResponse];
    if (op === 'list' && 'queue' in input) {
      response =
        input.queue === 'published'
          ? input.cursor
            ? { items: items.slice(20), next: null }
            : { items: items.slice(0, 20), next: 'remaining' }
          : { items: [{ ...first, state: 'pending' }], next: null };
    } else if (op === 'read' && 'index' in input) {
      const { id, index } = input;
      const item = items.find((row) => row.id === id);
      const sample = audioSamples.find(({ sha256 }) => sha256 === item?.sha256);
      if (!sample || !Number.isInteger(index) || index < 0 || index * MUSIC_CHUNK_BYTES >= sample.byteCount)
        throw new Error('Unknown audio range');
      const start = index * MUSIC_CHUNK_BYTES;
      const end = Math.min(start + MUSIC_CHUNK_BYTES, sample.byteCount) - 1;
      const result = await fetch(sample.url, {
        headers: { Range: 'bytes=' + start + '-' + end },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(20000),
      });
      if (
        result.status !== 206 ||
        result.headers.get('Content-Range') !== 'bytes ' + start + '-' + end + '/' + sample.byteCount
      )
        throw new Error('Unexpected preview range');
      const bytes = new Uint8Array(await result.arrayBuffer());
      response = { index, base64: bytes.toBase64(), sha256: sample.sha256 };
    } else if (op === 'resolve' && 'versionIds' in input) {
      if (retry) {
        retry = false;
        throw new Error('Interrupted reading');
      }
      response = { items: items.filter((item) => input.versionIds?.includes(item.versionId)) };
    } else if (op === 'resolve') response = { items: items.slice(0, 4) };
    else if (op === 'review' && 'approve' in input)
      response = { ...first, state: input.approve ? 'published' : 'rejected' };
    else if (op === 'withdraw') response = { id: first.id, state: 'trashed' };
    else throw new Error('No uploads in the example');
    return response as MusicResponse[K];
  };
  return {
    music,
    async search(input) {
      if (!input.cursor) return { hits: [], nextCursor: 'later' };
      return {
        hits: items.slice(0, 4).map((item, i) => ({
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
function Visit({ children, retry = false }: { children: (access: MusicAccess) => ReactNode; retry?: boolean }) {
  const [query] = useState(() => new QueryClient());
  const [access] = useState(() => example(retry));
  return (
    <QueryClientProvider client={query}>
      <MusicDockProvider>
        <main className="mx-auto max-w-4xl p-4">{children(access)}</main>
      </MusicDockProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Discover/Open music',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The sample catalogue repeats two CC0 field recordings to demonstrate pagination. Play or download to fetch MP3 ranges from Freesound and verify the recording.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const InterruptedVersion: Story = {
  render: () => (
    <Visit retry>
      {(access) => <CataloguePage access={access} target={{ versionId: uuid(100) }} canSearch />}
    </Visit>
  ),
};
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
