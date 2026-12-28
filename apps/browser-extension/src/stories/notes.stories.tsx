import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { useEffect, useState } from 'react';
import { Notes } from '../../../browser/src/workspace/Notes';
import { NewNoteDrafts } from '../../../browser/src/workspace/NewNote';
import { NoteTab } from '../../../browser/src/workspace/NoteTab';
import { saveNote } from '../../../browser/src/workspace/note-library';
import { errorText, useLibrary } from '../../../browser/src/workspace/library';
import { key, readLibrary, type Library } from '../../../browser/src/workspace/store';
import css from '../../../browser/src/workspace/style.css?inline';
import { useRecord } from './record';

const primary = '699f42a3-8fcc-4fa0-bb63-b24cc71177c9';

function fieldwork(): Library {
  return {
    current: 'personal',
    spaces: [
      {
        id: 'personal',
        name: 'Field recordings',
        items: [
          { id: 'index', kind: 'site', name: 'Sound archive', url: 'https://archive.example.org/recordings/dawn' },
          { id: 'track', kind: 'file', name: 'Estuary at first light · take 3.wav' },
          {
            id: 'server',
            kind: 'sftp',
            name: 'Field station',
            host: 'recordings.northern-archive.example.org',
            port: 2222,
          },
          { id: 'logs', kind: 'directory', name: 'Survey logs' },
          { id: 'tides', kind: 'site', name: 'Tide tables', url: 'https://port.example.org/seasons/winter' },
        ],
        notes: [
          {
            id: primary,
            name: 'Dawn chorus at the north pier',
            body: 'The first calls start just before sunrise. At 05:42 a ferry horn covers the second phrase.\n\nCompare the last thirty seconds with the original recording at the field station.',
            references: ['index', 'track', 'server'],
            updated: 100,
          },
          {
            id: '9f9a386a-5283-4ef1-848b-34cd4a56cb7c',
            name: 'Winter survey · comparing the first two hours of daylight at the salt marsh and the north pier',
            body: 'Check tide height against the first sightings in the survey logs.',
            references: ['removed', 'logs'],
            updated: 99,
          },
          ...Array.from({ length: 14 }, (_, index) => ({
            id: crypto.randomUUID(),
            name: 'Listening session ' + (14 - index),
            body: 'Check the wind direction and distance from the water.',
            references: ['logs'],
            updated: 90 - index,
          })),
        ],
      },
    ],
  };
}

function previewWindow(open: (id: string) => void, record: (message: string) => void) {
  let data = fieldwork();
  type Listener = (change: Record<string, { newValue: Library }>) => void;
  const listeners = new Set<Listener>();
  const original = Object.getOwnPropertyDescriptor(window, 'chrome');
  const title = document.title;
  const chrome = {
    runtime: { getURL: (path: string) => path },
    tabs: {
      async create({ url }: { url: string }) {
        if (url.startsWith('index.html#note=')) open(url.slice('index.html#note='.length));
        else record('Open ' + url);
        return { id: 1, url };
      },
    },
    storage: {
      local: {
        onChanged: {
          addListener: (listener: Listener) => listeners.add(listener),
          removeListener: (listener: Listener) => listeners.delete(listener),
        },
        get: async () => ({ [key]: structuredClone(data) }),
        async set(change: Record<string, Library>) {
          data = structuredClone(change[key]!);
          listeners.forEach((listener) => listener({ [key]: { newValue: data } }));
        },
      },
    },
  };
  Object.assign(window, { chrome });
  return () => {
    if (original) Object.defineProperty(window, 'chrome', original);
    else Reflect.deleteProperty(window, 'chrome');
    document.title = title;
  };
}

let restore: (() => void) | undefined;
function Preview({ tab = false }: { tab?: boolean }) {
  const [id, open] = useState<string | undefined>(tab ? primary : undefined);
  const [failure, report] = useState('');
  const record = useRecord();
  useEffect(() => {
    restore?.();
    const cleanup = previewWindow(open, record);
    restore = cleanup;
    return () =>
      queueMicrotask(() => {
        if (restore !== cleanup) return;
        cleanup();
        restore = undefined;
      });
  }, [record]);
  const { library, error } = useLibrary();
  if (!library) return error;
  return (
    <div
      className="min-h-dvh bg-background text-sm text-foreground"
      onClick={(event) => {
        if (event.defaultPrevented) return;
        if (!(event.target instanceof Element) || !event.target.closest('a[href="./index.html?section=knowledge"]'))
          return;
        event.preventDefault();
        open(undefined);
      }}
    >
      <style>{css}</style>
      {id ? (
        <NoteTab key={id} id={id} />
      ) : (
        <main className="work">
          <h1>Notes</h1>
          <NewNoteDrafts space={library.spaces[0]!} spaces={library.spaces}>
            <Notes space={library.spaces[0]!} run={(action) => void action().catch((e) => report(errorText(e)))} />
          </NewNoteDrafts>
          {failure && <p role="alert">{failure}</p>}
        </main>
      )}
    </div>
  );
}

const meta = {
  title: 'Workspace/Notes',
  id: 'workspace-knowledge',
  component: Preview,
  parameters: {
    docs: {
      description: {
        component:
          'Notes stay in this preview. Open a note to collect saved workspace links. Choosing a reference shows the destination without opening it.',
      },
    },
  },
} satisfies Meta<typeof Preview>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Search for “Listening session”, then switch Edited to Title to compare the numbered sessions in order. */
export const ResearchNotes: Story = {};
export const InTab: Story = { args: { tab: true } };
export const ConcurrentEdit: Story = {
  args: { tab: true },
  play: async ({ canvas, userEvent }) => {
    const body = await canvas.findByRole('textbox', { name: 'Note' });
    await userEvent.clear(body);
    await userEvent.type(body, 'Compare the second take.');
    const original = (await readLibrary()).spaces[0]!.notes![0]!;
    await saveNote('personal', { ...original, body: 'A different observation.' }, original);
    await expect(await canvas.findByRole('button', { name: 'Save a copy' })).toBeEnabled();
    await expect(body).toHaveValue('Compare the second take.');
  },
};
