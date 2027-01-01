import { SettingsWorkspacePage } from '../../../routes/-settings-workspace';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { readSettingsPage } from '../../../settings/actions';
import type { SettingsPage } from '../../../settings/preferences';
import { settingsContent } from '../../../settings/adapters/presentation';
import type { ManagedWatch, StopWatch, WatchKind, WatchManagementIO } from '../../../settings/watch-native';
import { m } from '../../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

type View =
  | 'populated'
  | 'inaccessible'
  | 'failed'
  | 'uncertain'
  | 'returned'
  | 'keyboard-returned'
  | 'continuation'
  | 'large';
const meta = {
  title: 'Account/Preferences/Settings Watches',
  id: 'pages-account-settings-watches',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function previewWatch(
  kind: WatchKind,
  row: { subscriptionId: string; revision: number; target: ManagedWatch['target'] },
): ManagedWatch {
  return {
    kind,
    createdAt: '2026-11-03T10:00:00.000Z',
    command: { watchId: row.subscriptionId, kind, expectedRevision: row.revision },
    remove: 'available',
    ...row,
  };
}

const largeWatchCount = 243;
const publicationPlace = {
  placeId: '0192f3a0-6c1e-7b2a-9d4e-000000000100',
  title: 'The Evening Reading Room',
};
const publicationPath = `/realms/${publicationPlace.placeId}`;
const watchTitles = [
  'Reader notes from the harbour',
  'Collected recommendations for a very long weekend under increasingly difficult weather conditions',
  '短篇小說讀書會',
  'この春に読んだ本',
];
const watchTitle = (index: number) => `${watchTitles[index % watchTitles.length]} · ${index + 1}`;

/** Connected fixtures illustrate Settings watch states without claiming native or rendered acceptance. */
function Preview({ view, attempts }: { view: View; attempts: StopWatch[] }) {
  const [page, setPage] = useState<SettingsPage | null>(null);
  const removed = useRef(new Set<string>());
  useState(() => {
    if ((view !== 'returned' && view !== 'keyboard-returned') || typeof globalThis.window === 'undefined') return;
    const current = window.location;
    window.history.replaceState(
      {
        ...(window.history.state && typeof window.history.state === 'object' ? window.history.state : {}),
        __rezicsSettingsWatchReturn: {
          version: 1,
          origin: current.origin,
          pathname: current.pathname,
          hash: current.hash,
          locale: getLocale(),
          receipt: {
            locator: {
              current: { kind: 'publication', cursor: 'returned-window' },
              previous: [{ kind: 'publication', cursor: null }],
            },
            identity: { subscriptionId: 'private-publication', kind: 'publication', revision: 5 },
            focusRequested: view === 'keyboard-returned',
          },
        },
      },
      '',
      current.href,
    );
  });
  const [io] = useState<WatchManagementIO>(() => ({
    read: async ({ accountId, kind, cursor, limit }) => {
      const envelope = { viewer: { state: 'current', accountId }, actions: { remove: 'available' } } as const;
      if (view === 'failed') throw new Error('Illustrative read failure');
      if ((view === 'returned' || view === 'keyboard-returned') && cursor !== 'returned-window')
        return { kind: 'unavailable', problem: { status: null, code: 'return_window_not_selected' } };
      if (view === 'large') {
        const offset = cursor === null ? 0 : Number(/^watches:(\d+)$/u.exec(cursor)?.[1]);
        if (!Number.isSafeInteger(offset) || offset >= largeWatchCount)
          return { kind: 'unavailable', problem: { status: 400, code: 'invalid_cursor' } };
        const end = Math.min(offset + limit, kind === 'thread' ? largeWatchCount : 0);
        const watches = Array.from({ length: end - offset }, (_, position) => {
          const index = offset + position;
          return previewWatch(kind, {
            subscriptionId: `large-watch-${index + 1}`,
            revision: 1 + (index % 7),
            target:
              index % 17 === 13
                ? null
                : { title: watchTitle(index), href: `/${getLocale()}/threads/example-${index + 1}` },
          });
        }).filter((row) => !removed.current.has(row.subscriptionId));
        return {
          kind: 'page',
          page: { ...envelope, next: kind === 'thread' && end < largeWatchCount ? `watches:${end}` : null, watches },
        };
      }
      if (view === 'continuation') {
        const rows = [
          previewWatch('thread', {
            subscriptionId: 'continuation-first',
            revision: 1,
            target: { title: 'First watched thread', href: '/en/threads/first' },
          }),
          previewWatch('thread', {
            subscriptionId: 'continuation-last',
            revision: 1,
            target: { title: 'Last watched thread', href: '/en/threads/last' },
          }),
        ];
        const watches = cursor === null ? rows.filter((row) => !removed.current.has(row.subscriptionId)) : [];
        return {
          kind: 'page',
          page: { ...envelope, next: cursor === null && watches.length > 0 ? 'later-window' : null, watches },
        };
      }
      const concealed = view === 'inaccessible' || view === 'uncertain';
      return {
        kind: 'page',
        page: {
          ...envelope,
          next: view === 'returned' || view === 'keyboard-returned' ? 'returned-next' : null,
          watches: concealed
            ? kind === 'thread'
              ? [previewWatch(kind, { subscriptionId: 'private-unavailable', revision: 7, target: null })]
              : []
            : kind === 'thread'
              ? [
                  previewWatch(kind, {
                    subscriptionId: 'private-thread',
                    revision: 4,
                    target: { title: 'Reading together: autumn discoveries', href: '/en/threads/preview' },
                  }),
                ]
              : [
                  previewWatch(kind, {
                    subscriptionId: 'private-publication',
                    revision: 5,
                    target: {
                      title: 'Books and reading',
                      href: localizeHref(publicationPath),
                      place: publicationPlace,
                    },
                  }),
                ],
        },
      };
    },
    stop: async (attempt) => {
      attempts.push(attempt);
      if (view === 'continuation' || view === 'large') {
        removed.current.add(attempt.watchId);
        return { kind: 'removed' };
      }
      return view === 'uncertain' ? { kind: 'uncertain', problem: { status: 503, code: null } } : { kind: 'removed' };
    },
  }));
  useEffect(() => {
    void readSettingsPage().then(setPage);
  }, []);
  return page ? (
    <SettingsWorkspacePage page={page} csrfToken={null} watchesIO={io} content={settingsContent} />
  ) : (
    <p role="status">{m.settings_watches_loading()}</p>
  );
}

function story(view: View): Story {
  const attempts: StopWatch[] = [];
  return {
    render: () => (
      <PatternStory visitor="Signed In" path="/settings#watches">
        <AppShell>
          <Preview view={view} attempts={attempts} />
        </AppShell>
      </PatternStory>
    ),
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      await canvas.findByRole('heading', { name: m.settings_watches_heading() });
      if (view === 'continuation') {
        const firstStop = canvas.getByRole('button', { name: m.settings_watches_stop() });
        firstStop.focus();
        await userEvent.keyboard('{Enter}');
        const lastStop = canvas.getByRole('button', { name: m.settings_watches_stop() });
        await expect(lastStop).toHaveFocus();
        lastStop.focus();
        await userEvent.keyboard('{Enter}');
        await expect(canvas.getByRole('heading', { name: m.settings_watches_heading() })).toHaveFocus();
        const next = canvas.getByRole('button', { name: m.subject_connections_page_status({ page: 2 }) });
        next.focus();
        await userEvent.keyboard('{Enter}');
        await canvas.findByText(m.settings_watches_end());
        await expect(canvas.getByRole('heading', { name: m.settings_watches_heading() })).toHaveFocus();
        const previous = canvas.getByRole('button', { name: m.subject_connections_page_status({ page: 1 }) });
        previous.focus();
        await userEvent.keyboard('{Enter}');
        await canvas.findByText(m.settings_watches_empty());
        await expect(canvas.getByRole('heading', { name: m.settings_watches_heading() })).toHaveFocus();
        await expect(attempts).toHaveLength(2);
      } else if (view === 'failed') {
        await canvas.findByText(m.settings_watches_failed_text());
      } else if (view === 'inaccessible') {
        await canvas.findByText(m.settings_watches_access_lost());
        await expect(canvas.getByRole('button', { name: m.settings_watches_stop() })).toBeEnabled();
      } else if (view === 'uncertain') {
        await userEvent.click((await canvas.findAllByRole('button', { name: m.settings_watches_stop() }))[0]!);
        await canvas.findByText(m.settings_watches_uncertain_text());
        const retry = canvas.getByRole('button', { name: m.settings_watches_retry_original() });
        await waitFor(() => expect(retry).toBeEnabled());
        await userEvent.click(retry);
        await canvas.findByText(m.settings_watches_uncertain_text());
        await expect(attempts).toHaveLength(2);
        await expect(attempts[1]).toBe(attempts[0]);
      } else if (view === 'returned' || view === 'keyboard-returned') {
        await canvas.findByText(m.settings_watches_returned());
        const stop = canvas.getByRole('button', { name: new RegExp(`^${m.settings_watches_stop()}`) });
        await expect(canvas.getByRole('link', { name: /^Books and reading/ })).toHaveAttribute(
          'href',
          localizeHref(publicationPath),
        );
        await expect(
          canvas.getByRole('button', { name: m.subject_connections_page_status({ page: 1 }) }),
        ).toBeEnabled();
        if (view === 'keyboard-returned') await expect(stop).toHaveFocus();
      } else if (view === 'large') {
        await canvas.findByRole('link', { name: watchTitle(0) });
        await expect(canvas.getAllByRole('button', { name: m.settings_watches_stop() })).toHaveLength(20);
        await expect(
          canvas.getByRole('button', { name: m.subject_connections_page_status({ page: 2 }) }),
        ).toBeEnabled();
      } else {
        await canvas.findByRole('link', { name: 'Reading together: autumn discoveries' });
        await canvas.findByRole('searchbox', { name: m.rwsettingsearch_label() });
        await expect(canvas.getByRole('main').querySelector('[data-settings-sections]')).toBeNull();
      }
    },
  };
}

export const Populated = story('populated');

export const LargeInventory: Story = { ...story('large'), name: `${largeWatchCount} watched threads` };

export const LargeInventoryPaging: Story = {
  ...LargeInventory,
  name: 'Large watch inventory paging',
  tags: ['!dev'],
  play: async (context) => {
    await LargeInventory.play!(context);
    const canvas = within(context.canvasElement);
    canvas.getByRole('button', { name: m.subject_connections_page_status({ page: 2 }) }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('link', { name: watchTitle(20) })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: watchTitle(0) })).toBeNull();
    await expect(canvas.getAllByRole('button', { name: m.settings_watches_stop() })).toHaveLength(20);
    await waitFor(() => expect(canvas.getAllByRole('button', { name: m.settings_watches_stop() })[0]).toHaveFocus());
    await userEvent.click(canvas.getByRole('button', { name: m.subject_connections_page_status({ page: 3 }) }));
    await expect(await canvas.findByRole('link', { name: watchTitle(40) })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.subject_connections_page_status({ page: 1 }) }));
    await expect(await canvas.findByRole('link', { name: watchTitle(0) })).toBeVisible();
  },
};

export const InaccessibleTarget = story('inaccessible');

export const ReturnedLaterWindow = story('returned');

export const KeyboardReturned = story('keyboard-returned');

export const KeyboardContinuation = story('continuation');

export const Failed = story('failed');

export const UncertainUnwatch = story('uncertain');
