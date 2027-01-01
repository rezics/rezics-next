import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { planReads, platformRegistry } from '@rezics/composition';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import membersRecording from '../../../kernel/recorded/library-collection-members.json';
import { dataComponents, PageData } from '../../../features/pages/data';
import { CompositionRender } from '../../../features/pages/render';
import { layoutComponents, PageRoot, pageDefinitions } from '../../../features/pages/layout';
import { PatternStory } from '../../page';
import {
  memberContinuationAccount,
  memberContinuationDocument,
  memberContinuationInitial,
  memberContinuationTarget,
} from '../../../kernel/fake/composed-member-list';

type State = 'populated' | 'empty' | 'preparing' | 'stale' | 'unavailable' | 'concealed' | 'continuation';
function ComposedMembers({ state = 'populated' }: { state?: State }) {
  const locale = getLocale();
  const account = state === 'continuation' ? memberContinuationAccount : null;
  const document =
    state === 'continuation'
      ? memberContinuationDocument
      : {
          root: { props: {} },
          content: [
            {
              type: 'Members',
              props: {
                id: 'members',
                title: {
                  en: 'Books',
                  'zh-Hans': '书籍',
                  'zh-Hant': '書籍',
                  ja: '本',
                  ko: '책',
                  fr: 'Livres',
                  de: 'Bücher',
                  es: 'Libros',
                },
                source: { kind: 'everything' },
                limit: 12,
                paged: true,
              },
            },
          ],
        };
  const status =
    state === 'preparing'
      ? 202
      : state === 'stale'
        ? 409
        : state === 'unavailable'
          ? 503
          : state === 'concealed'
            ? 404
            : 200;
  const body =
    state === 'continuation'
      ? memberContinuationInitial
      : state === 'populated'
        ? membersRecording
        : state === 'empty'
          ? { members: [], next: null }
          : { code: state };
  const plan = planReads(platformRegistry, document, { subject: null, account });
  return (
    <PatternStory visitor={state === 'concealed' ? 'Signed Out' : 'Signed In'}>
      <div className="w-full p-4 sm:p-8">
        <PageData
          locale={locale}
          document={document}
          pageTarget={state === 'continuation' ? memberContinuationTarget : { route: '/library' }}
          {...(account ? { account } : {})}
          reads={Object.fromEntries(Object.keys(plan.reads).map((key) => [key, { status, body }]))}
          messages={{ unknown: '', none: '', unlabelled: '', sources: '', aliases: '', search: '' }}
        >
          <CompositionRender
            document={document}
            definitions={pageDefinitions}
            components={{ ...layoutComponents, ...dataComponents }}
            root={PageRoot}
          />
        </PageData>
      </div>
    </PatternStory>
  );
}
const meta = {
  title: 'Lists/Member Lists/Composed Members',
  id: 'patterns-composed-member-list',
  component: ComposedMembers,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ComposedMembers>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Populated: Story = {
  args: { state: 'populated' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: /^Snow Country$/ })).toBeVisible();
  },
};
export const Empty: Story = { args: { state: 'empty' } };
export const Preparing: Story = {
  args: { state: 'preparing' },
  play: async ({ canvasElement }) => {
    const list = within(canvasElement);
    await expect(list.getByRole('status')).toHaveTextContent(m.public_read_preparing());
    await userEvent.click(list.getByRole('button', { name: m.search_collection_check_stop() }));
    await expect(list.getByRole('button', { name: m.search_collection_check_start() })).toBeVisible();
  },
};
export const Stale: Story = { args: { state: 'stale' } };
export const Unavailable: Story = { args: { state: 'unavailable' } };
export const Concealed: Story = {
  args: { state: 'concealed' },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-slot="member-list"]')).toBeNull();
  },
};

async function continued(canvasElement: HTMLElement) {
  const list = canvasElement.querySelector<HTMLElement>('[data-slot="member-list"][data-node="members"]')!;
  const view = within(list);
  const trigger = await view.findByRole('button');
  trigger.focus();
  await userEvent.keyboard('{Enter}');
  await expect(
    await view.findByText(
      m.subject_relation_completed_more({ label: view.getByRole('heading', { level: 2 }).textContent!, count: 1 }),
    ),
  ).toBeVisible();
  await expect(list.querySelectorAll('[data-slot="cover-card"]')).toHaveLength(2);
  await expect(view.getByRole('link', { name: /^Snow Country$/ })).toBeVisible();
  await expect(view.getByRole('link', { name: /^The Tale of Genji$/ })).toBeVisible();
  const other = canvasElement.querySelector<HTMLElement>('[data-slot="member-list"][data-node="other-members"]')!;
  await expect(other.querySelectorAll('[data-slot="cover-card"]')).toHaveLength(1);
  await expect(other.querySelector('[aria-live="polite"]')).toHaveTextContent('');
  await expect(trigger).toHaveFocus();
  return list;
}
export const Continued: Story = {
  args: { state: 'continuation' },
  parameters: {
    docs: {
      description: {
        story:
          'Append one new work in source order while keeping the other list independent. The illustrative page repeats rows to exercise deduplication.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    await continued(canvasElement);
  },
};
export const Exhausted: Story = {
  args: { state: 'continuation' },
  parameters: {
    docs: {
      description: {
        story:
          'A duplicate-only page and an empty final page retain both works and announce zero additions. Keyboard focus moves to the end-of-list indicator.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const list = await continued(canvasElement);
    const view = within(list);
    const title = view.getByRole('heading', { level: 2 }).textContent!;
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByRole('button', { name: m.search_collection_check_stop() })).toHaveFocus();
    await expect(list.querySelectorAll('[data-slot="cover-card"]')).toHaveLength(2);
    await expect(view.getByRole('link', { name: /^Snow Country$/ })).toBeVisible();
    await expect(view.getByRole('link', { name: /^The Tale of Genji$/ })).toBeVisible();
    await view.findByText(m.subject_relation_completed_end({ label: title, count: 0 }));
    await expect(list.querySelectorAll('[data-slot="cover-card"]')).toHaveLength(2);
    await expect(view.queryByRole('button')).toBeNull();
    await expect(list.querySelector('[data-slot="member-list-end"]')).toHaveFocus();
  },
};
