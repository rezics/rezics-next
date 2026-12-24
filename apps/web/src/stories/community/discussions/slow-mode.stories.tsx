import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import { documentText, fromPlainText } from '@rezics/document';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { sessionQuery } from '../../../session/query';
import { PostComposer } from '../../../threads/composer';
import {
  SlowModePortProvider,
  SlowModeSetting,
  type SlowModePolicy,
  type SlowModePort,
  type SlowModeRead,
} from '../../../threads/slow-mode';
import { PatternStory } from '../../page';

const meta = {
  title: 'Community/Discussions/Slow Mode Policy',
  id: 'pages-community-discussion-slow-mode',
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        slowMode390: { name: '390 × 844', styles: { width: '390px', height: '844px' } },
        slowMode1280: { name: '1280 × 900', styles: { width: '1280px', height: '900px' } },
      },
    },
    docs: {
      description: {
        component: 'Illustrative publication-place slow mode in the shared settings control and discussion composer.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const minutes = (count: number) =>
  new Intl.NumberFormat(getLocale(), { style: 'unit', unit: 'minute', unitDisplay: 'long' }).format(count);
const draft = fromPlainText(
  'The last train arrives before dawn. Why does the station clock still show midnight?',
  'blocks',
);
const longDraft = fromPlainText(
  [
    'The map in the front of my copy shows two rivers. On the endpapers they meet just east of the railway bridge. In the drawing on page 42 the second river has vanished.',
    'At first I thought the illustrator had changed the map for the second printing. Then I noticed the hands on the station clock. Each time we see it from the platform, it shows a different hour. From the train, it always shows midnight.',
    'On the walk back to the village the porter points to a path along the old riverbed. Is that the road marked with a dotted line near the orchard? My copy has a tear right there.',
    'I’d love to compare the endpapers in the hardback. In particular, does the path continue past the signal box, and is there still a ferry crossing at the bottom of the page?',
  ].join('\n\n'),
  'blocks',
);

function policy(
  intervalSeconds: SlowModePolicy['intervalSeconds'],
  nextEligibleAt: string | null = null,
  options: { canChange?: boolean; exempt?: boolean; admissionState?: SlowModePolicy['admissionState'] } = {},
): Extract<SlowModeRead, { kind: 'available' }> {
  const admissionState = options.admissionState ?? (nextEligibleAt ? 'interval' : 'ready');
  return {
    kind: 'available',
    policy: {
      intervalSeconds,
      retryAt: nextEligibleAt,
      nextEligibleAt,
      canChange: options.canChange ?? true,
      exempt: options.exempt ?? false,
      admissionState,
      retryAfterSeconds: admissionState === 'pending' ? 1 : 0,
    },
  };
}

function Host({ port, children }: { port: SlowModePort; children: ReactNode }) {
  // The composer binds its draft to the session present on its first render.
  useSuspenseQuery(sessionQuery);
  return <SlowModePortProvider port={port}>{children}</SlowModePortProvider>;
}

function Journey({
  initial,
  refuse,
  unknown,
  body = draft,
}: {
  initial: SlowModeRead;
  refuse?: 'cooldown' | 'once';
  unknown?: boolean;
  body?: typeof draft;
}) {
  // A replacement port ends the visit. Keep this board mounted across its own policy change.
  const board = useRef(initial);
  const interrupted = useRef<{ idempotencyKey: string; intervalSeconds: number } | null>(null);
  const [posted, setPosted] = useState<{ title: string; body: typeof draft }>();
  const blockedUntil = useRef<number | null>(null);
  const port = useMemo<SlowModePort>(
    () => ({
      read: async () => board.current,
      change: async ({ intervalSeconds, idempotencyKey }) => {
        if (unknown && !interrupted.current) {
          interrupted.current = { idempotencyKey, intervalSeconds };
          return { kind: 'unknown' };
        }
        const attempt = interrupted.current;
        if (attempt && (attempt.idempotencyKey !== idempotencyKey || attempt.intervalSeconds !== intervalSeconds))
          return { kind: 'unavailable' };
        interrupted.current = null;
        const current = board.current;
        if (current.kind !== 'available') return { kind: 'unavailable' };
        const next = policy(intervalSeconds, current.policy.nextEligibleAt);
        board.current = next;
        return { kind: 'applied', policy: next.policy };
      },
    }),
    [unknown],
  );
  return (
    <PatternStory visitor="Signed In">
      <Host port={port}>
        <main className="mx-auto grid w-full min-w-0 max-w-4xl gap-6 p-4 sm:p-8">
          <SlowModeSetting boardId={PAGE_GLOBAL_CONTEXT} />
          {posted ? (
            <article className="space-y-4 wrap-anywhere">
              <h1 className="text-xl font-semibold">{posted.title}</h1>
              <p className="whitespace-pre-wrap">{documentText(posted.body)}</p>
            </article>
          ) : (
            <section className="min-w-0 space-y-4">
              <h1 className="text-xl font-semibold">{m.thread_new_heading()}</h1>
              <PostComposer<{ title: string; body: typeof draft }>
                titleRequired
                openingScope={{ placeId: PAGE_GLOBAL_CONTEXT }}
                opening={{
                  options: null,
                  delivery: m.thread_write_send(),
                  context: m.thread_new_heading(),
                  admitted: true,
                  hasPollDraft: false,
                  recovery: { kind: 'publication', placeId: PAGE_GLOBAL_CONTEXT, postKind: 'discussion', subjects: [] },
                }}
                initialKey="0192f3a0-6c1e-7b2a-9d4e-000000000092"
                initialBody={body}
                onSubmit={async ({ title, body }) => {
                  const now = Date.now();
                  if (refuse && blockedUntil.current === null) {
                    blockedUntil.current = now + (refuse === 'once' ? 1000 : 30000);
                    return { ok: false, reason: 'rate-limited', retryAfter: refuse === 'once' ? 1 : 30 };
                  }
                  const current = board.current;
                  const pending = current.kind === 'available' && current.policy.admissionState === 'pending';
                  const deadline =
                    blockedUntil.current ??
                    (current.kind === 'available' && current.policy.nextEligibleAt
                      ? Date.parse(current.policy.nextEligibleAt)
                      : 0);
                  if (pending || now < deadline) {
                    return {
                      ok: false,
                      reason: 'rate-limited',
                      retryAfter: pending ? 1 : Math.ceil((deadline - now) / 1000),
                    };
                  }
                  return { ok: true, value: { title, body } };
                }}
                onSuccess={setPosted}
              />
            </section>
          )}
        </main>
      </Host>
    </PatternStory>
  );
}

export const NewlyChangedPolicy: Story = {
  tags: ['interaction'],
  name: 'Newly changed policy',
  render: () => <Journey initial={policy(0)} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.slow_mode_setting_legend());
    await userEvent.click(await view.findByText(minutes(1)));
    await userEvent.click(await view.findByRole('button', { name: m.slow_mode_apply() }));
    await view.findByText(m.slow_mode_saved());
    await view.findByText(m.slow_mode_interval_label({ label: minutes(1) }));
  },
};

export const CooldownRefusal: Story = {
  tags: ['interaction'],
  name: 'Cooldown refusal',
  render: () => <Journey initial={policy(30, null, { canChange: false })} refuse="cooldown" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const title = await view.findByLabelText(m.thread_title_label());
    await userEvent.type(title, 'The last train home');
    await userEvent.click(await view.findByRole('button', { name: m.thread_write_send() }));
    await view.findByRole('alert');
    await expect(title).toHaveValue('The last train home');
    await view.findByText(m.slow_mode_guidance());
    await expect(view.getByRole('button', { name: m.thread_write_retry() })).toBeEnabled();
    await expect(view.queryByRole('button', { name: m.thread_write_send() })).not.toBeInTheDocument();
  },
};

export const UnavailableEligibility: Story = {
  name: 'Unavailable eligibility',
  render: () => <Journey initial={{ kind: 'unavailable' }} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.slow_mode_unavailable());
    await expect(view.getByRole('button', { name: m.slow_mode_retry() })).toBeEnabled();
    await expect(canvasElement.querySelector('[data-slot="board-slow-mode"]')).toBeNull();
  },
};

export const ExplicitResubmission: Story = {
  tags: ['interaction'],
  name: 'Explicit resubmission',
  render: () => <Journey initial={policy(30, null, { canChange: false })} refuse="once" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.type(await view.findByLabelText(m.thread_title_label()), 'The station clock at midnight');
    await userEvent.click(await view.findByRole('button', { name: m.thread_write_send() }));
    const retry = await view.findByRole('button', { name: m.thread_write_retry() });
    await view.findByText(m.slow_mode_wait_elapsed(), {}, { timeout: 4000 });
    await userEvent.click(retry);
    await view.findByRole('heading', { name: 'The station clock at midnight' });
    await expect(view.getByText(documentText(draft))).toBeVisible();
  },
};

export const ManagerControlsCurrentPolicy: Story = {
  tags: ['interaction'],
  name: 'Manager controls a current nonpreset policy',
  render: () => <Journey initial={policy(45)} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const group = await view.findByRole('radiogroup', { name: m.slow_mode_setting_legend() });
    const preset = within(group).getByRole('radio', {
      name: m.slow_mode_interval_seconds({ seconds: 30 }),
    });
    preset.focus();
    await userEvent.keyboard(' ');
    await expect(preset).toBeChecked();
  },
};

export const OrdinaryWriter: Story = {
  name: 'Ordinary writer',
  render: () => <Journey initial={policy(45, null, { canChange: false })} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.slow_mode_interval_label({ label: m.slow_mode_interval_seconds({ seconds: 45 }) }));
    await expect(view.getByLabelText(m.thread_title_label())).toBeEnabled();
    await expect(view.queryByRole('radiogroup', { name: m.slow_mode_setting_legend() })).not.toBeInTheDocument();
  },
};

export const PendingWriter: Story = {
  name: 'Writer with a pending admission',
  render: () => <Journey initial={policy(300, null, { canChange: false, admissionState: 'pending' })} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('button', { name: m.slow_mode_retry() });
    await expect(view.getByText(m.slow_mode_preparing())).toBeVisible();
  },
};

export const MaximumLongInterval: Story = {
  tags: ['interaction'],
  name: 'Maximum interval with a long draft',
  render: () => (
    <Journey
      initial={policy(86400, new Date(Date.now() + 86400_000).toISOString(), { canChange: false })}
      body={longDraft}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const title = await view.findByLabelText(m.thread_title_label());
    await userEvent.type(title, 'Do both rivers appear on the endpapers of the first edition?');
    await view.findByText(
      m.slow_mode_interval_label({
        label: new Intl.NumberFormat(getLocale(), { style: 'unit', unit: 'hour', unitDisplay: 'long' }).format(24),
      }),
    );
    await expect(title).toHaveValue('Do both rivers appear on the endpapers of the first edition?');
  },
};

export const DeniedManager: Story = {
  name: 'Denied setting admission',
  render: () => <Journey initial={{ kind: 'denied' }} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.queryByRole('radiogroup', { name: m.slow_mode_setting_legend() })).not.toBeInTheDocument();
    await expect(view.queryByRole('button', { name: m.slow_mode_apply() })).not.toBeInTheDocument();
  },
};

export const UnknownSettingIntent: Story = {
  tags: ['interaction'],
  name: 'Unknown setting intent',
  render: () => <Journey initial={policy(45)} unknown />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('radiogroup', { name: m.slow_mode_setting_legend() });
    await userEvent.click(view.getByRole('radio', { name: minutes(5) }));
    await userEvent.click(await view.findByRole('button', { name: m.slow_mode_apply() }));
    await expect(await view.findByRole('alert')).toHaveTextContent(m.slow_mode_unknown());
    await userEvent.click(await view.findByRole('button', { name: m.slow_mode_resend() }));
    await view.findByText(m.slow_mode_saved());
    await view.findByText(m.slow_mode_interval_label({ label: minutes(5) }));
  },
};
