import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect } from 'react';
import { expect, within } from 'storybook/test';
import { Workspace } from '../../../browser/src/workspace/Workspace';
import { ReaderDrafts } from '../../../browser/src/workspace/ReaderDrafts';
import { useLibrary } from '../../../browser/src/workspace/library';
import type { Task } from '../../../browser/src/workspace/Agents';
import { endpoint } from '../../../browser/src/agent/ollama';
import css from '../../../browser/src/workspace/style.css?inline';
import { useRecord } from './record';
import { changes, windowFixture } from './window-fixture';

function simulatedHost(receipt: (message: string) => void, requests: boolean, busy: boolean) {
  const close = windowFixture(false, receipt, false, undefined, false, { busy });
  const originalFetch = window.fetch;
  const onMessage = changes<{ method: string }>();
  const onAdded = changes<{ origins: string[] }>();
  const onRemoved = changes<{ origins: string[] }>();
  const timers: number[] = [];
  const grants = new Set<string>();
  const text = 'Summer catalogue\nThe reading room opens on 12 July. Registration closes on 8 July.';
  const ferry = 'The weekend ferry leaves North Pier at 09:00. Walk from the pier to the reading room in 15 minutes.';
  const now = Date.now();
  const expires = now + 285000;
  const ago = (seconds: number, text: string) => ({ at: now - seconds * 1000, text });
  const tasks: Task[] = [
    {
      id: 'ferry',
      kind: 'read',
      number: 4,
      expires,
      url: 'https://harbor.example.invalid/ferries/weekend',
      origin: 'https://harbor.example.invalid',
      status: 'review',
      generation: 3,
      tabId: 12,
      events: [
        ago(15, 'Requested a single page'),
        ago(10, 'Opening the approved page for local review'),
        ago(8, 'Captured a new excerpt for review'),
      ],
      preview: ferry,
    },
    {
      id: 'summer',
      kind: 'read',
      number: 3,
      expires: expires - 60000,
      url: 'https://books.example.invalid/summer',
      origin: 'https://books.example.invalid',
      status: 'waiting',
      generation: 1,
      events: [ago(60, 'Requested a single page')],
    },
    {
      id: 'links',
      kind: 'save_sources',
      number: 2,
      expires: expires - 120000,
      urls: ['https://books.example.invalid/summer', 'https://harbor.example.invalid/ferries/weekend'],
      status: 'waiting',
      generation: 1,
      events: [ago(120, 'Proposed links for local review')],
    },
    {
      id: 'archive',
      kind: 'read',
      number: 1,
      expires: expires - 300000,
      origin: 'https://archive.example.invalid',
      status: 'stopped',
      generation: 2,
      events: [ago(300, 'Requested a single page'), ago(15, 'Approval expired')],
    },
  ];
  if (requests) grants.add('https://harbor.example.invalid/*');
  else tasks.length = 0;
  let connected = requests;
  function transition(task: Task, next: Task['status'], event: string) {
    task.status = next;
    task.generation++;
    task.events.push({ at: Date.now(), text: event });
    if (next !== 'review') delete task.preview;
    if (next === 'complete' || next === 'stopped') {
      if (task.kind === 'read') delete task.url;
      if (task.kind === 'save_sources') delete task.urls;
    }
    onMessage.emit({ method: 'tasks.changed' });
  }
  const pendingTasks = () => tasks.filter((task) => !['complete', 'stopped'].includes(task.status));
  for (const task of pendingTasks()) {
    timers.push(
      window.setTimeout(() => {
        if (pendingTasks().includes(task)) transition(task, 'stopped', 'Approval expired');
      }, task.expires - now),
    );
  }
  type Command = { method: string; details?: boolean; id?: string; generation?: number };
  async function sendMessage({ method, details, id, generation }: Command) {
    const pending = pendingTasks();
    if (method === 'tasks.list') {
      return {
        connected,
        waiting: pending.filter((task) => task.status !== 'active').length,
        tasks: details ? structuredClone(tasks) : [],
      };
    }
    if (method === 'tasks.disconnect' || method === 'tasks.connect') {
      connected = method === 'tasks.connect';
      if (!connected) pending.forEach((task) => transition(task, 'stopped', 'Disconnected by user'));
      return { ok: true };
    }
    const task = pending.find((candidate) => candidate.id === id);
    if (!task || generation !== task.generation) return { ok: false, error: 'Review this request again.' };
    if (method === 'tasks.stop')
      transition(task, 'stopped', task.status === 'waiting' ? 'Declined by user' : 'Stopped by user');
    if (method === 'tasks.pause') transition(task, 'paused', 'Paused by user');
    if (method === 'tasks.takeOver') {
      transition(task, 'paused', 'Took over the tab and discarded any preview');
      receipt('Opened the source tab. Return to Agents and resume for a new preview.');
    }
    if (method === 'tasks.approve' || method === 'tasks.resume') {
      task.tabId ??= 13;
      transition(
        task,
        'active',
        method === 'tasks.approve' ? 'Opened the approved page' : 'Resumed on the approved page',
      );
      const version = task.generation;
      timers.push(
        window.setTimeout(() => {
          if (task.generation !== version) return;
          task.preview = task.id === 'ferry' ? 'Updated schedule · The weekend ferry now leaves at 09:30.' : text;
          transition(task, 'review', 'Captured a new excerpt for review');
        }, 800),
      );
    }
    if (method === 'tasks.share') transition(task, 'complete', 'Shared the reviewed text');
    return { ok: true };
  }
  Object.assign(chrome.runtime, {
    getManifest: () => ({ permissions: ['nativeMessaging'] }),
    connectNative: () => {
      throw new Error('Preview only');
    },
    onMessage,
    sendMessage,
  });
  const queryTabs = chrome.tabs.query;
  const query = async () => (await queryTabs({ currentWindow: true })).map((tab) => ({ ...tab, status: 'complete' }));
  Object.assign(chrome.tabs, {
    query,
    get: async (id: number) => (await query()).find((tab) => tab.id === id),
    onActivated: changes(),
  });
  Object.assign(chrome.permissions, {
    onAdded,
    onRemoved,
    getAll: async () => ({ origins: [...grants] }),
    contains: async ({ origins }: { origins: string[] }) => origins.every((origin) => grants.has(origin)),
    request: async ({ origins }: { origins: string[] }) => {
      origins.forEach((origin) => grants.add(origin));
      onAdded.emit({ origins });
      return true;
    },
    remove: async ({ origins }: { origins: string[] }) => {
      origins.forEach((origin) => grants.delete(origin));
      onRemoved.emit({ origins });
      for (const task of pendingTasks()) {
        if (task.kind === 'read' && origins.includes(task.origin + '/*'))
          transition(task, 'stopped', 'Site access revoked');
      }
      return true;
    },
  });
  Object.assign(chrome, {
    scripting: {
      executeScript: async ({ args: [url, recheck] }: { args: [string, boolean] }) => {
        if (url !== 'https://books.example.invalid/summer') return [];
        return [{ frameId: 0, documentId: 'summer', result: recheck || text }];
      },
    },
  });
  async function previewFetch(url: RequestInfo | URL, options?: RequestInit) {
    if (String(url) === endpoint + '/api/tags') return Response.json({ models: [{ name: 'reading-room' }] });
    if (String(url) === endpoint + '/api/chat')
      return Response.json({
        message: { role: 'assistant', content: 'Register by 8 July. The reading room opens on 12 July. [1]' },
        done: true,
      });
    return originalFetch(url, options);
  }
  Object.assign(window, { fetch: previewFetch });
  return () => {
    timers.forEach((id) => window.clearTimeout(id));
    window.fetch = originalFetch;
    close();
  };
}

let restore: (() => void) | undefined;
function AgentWindow({ requests, busy = false }: { requests: boolean; busy?: boolean }) {
  const receipt = useRecord();
  useEffect(() => {
    restore?.();
    const close = simulatedHost(receipt, requests, busy);
    restore = close;
    return () =>
      queueMicrotask(() => {
        if (restore !== close) return;
        close();
        restore = undefined;
      });
  }, [receipt, requests, busy]);
  const { library, error } = useLibrary();
  if (!library) return error;
  const space = library.spaces.find((space) => space.id === library.current)!;
  return (
    <div className="bg-background text-sm text-foreground">
      <style>{css}</style>
      <ReaderDrafts spaces={library.spaces}>
        <Workspace space={space} spaces={library.spaces} />
      </ReaderDrafts>
    </div>
  );
}

const meta = {
  title: 'Workspace/Agents',
  component: AgentWindow,
  args: { requests: true },
  argTypes: { requests: { control: false }, busy: { control: false } },
  parameters: {
    docs: {
      description: {
        component:
          'Open Agents in the workspace. Inspect the ferry request, take over and resume to see the updated departure. The other requests stay pending. Preview Summer catalogue, find models and send the question to the simulated reader. Save the answer as a note with the existing Reading list reference. This preview simulates tabs, permissions, MCP and local answers. Saving reviewed links needs the installed browser.',
      },
    },
  },
} satisfies Meta<typeof AgentWindow>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ConcurrentRequests: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /3 agent tasks need review/ }));
    await canvas.findByRole('button', { name: 'Review text' });
  },
};
export const ResumeAfterTakeover: Story = {
  play: async (context) => {
    await ConcurrentRequests.play!(context);
    const { canvas, userEvent, canvasElement } = context;
    const ferry = within(canvas.getByRole('article', { name: 'Request 4' }));
    await userEvent.click(ferry.getByRole('button', { name: 'Take over' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Dismiss preview action' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Open for review' }));
    await userEvent.click(await ferry.findByRole('button', { name: 'Resume' }));
    await userEvent.click(await ferry.findByRole('button', { name: 'Review text' }, { timeout: 4000 }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await within(dialog).findByText(/Updated schedule/);
  },
};
export const ReadingRoom: Story = {
  args: { requests: false },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Agents' }));
    await userEvent.click(await canvas.findByRole('combobox', { name: 'Open page 1' }));
    await userEvent.click(await body.findByRole('option', { name: 'https://books.example.invalid/summer' }));
    const question = canvas.getByRole('textbox', { name: 'Question 1' });
    await userEvent.clear(question);
    await userEvent.type(question, 'When is the last day to register?');
  },
};

/** Select a late station, then find the same tab by address in a second source slot. */
export const FieldStations: Story = {
  args: { requests: false, busy: true },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Agents' }));
    await userEvent.click(await canvas.findByRole('button', { name: /^Open page 1/ }));
    await userEvent.type(await body.findByRole('searchbox', { name: 'Search open pages' }), 'Station 97');
    await userEvent.click(body.getByRole('button', { name: /Station 97/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Add page' }));
    await userEvent.click(canvas.getByRole('button', { name: /^Open page 2/ }));
    await userEvent.type(await body.findByRole('searchbox', { name: 'Search open pages' }), '/stations/97');
    await expect(body.getByRole('button', { name: /Station 97.*Selected as page 1/ })).toBeDisabled();
  },
};
export const AnswerToNote: Story = {
  args: { requests: false },
  play: async (context) => {
    await ReadingRoom.play!(context);
    const { canvas, canvasElement, userEvent } = context;
    await userEvent.click(canvas.getByRole('button', { name: 'Preview text' }));
    await canvas.findByText('Review excerpt');
    await userEvent.click(canvas.getByRole('button', { name: 'Find models' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Send to reading-room' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Save as note' }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await userEvent.type(dialog.getByRole('textbox', { name: 'Title' }), 'Summer reading registration');
  },
};
