import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import { ProviderQueueView } from '../../../features/import-review/provider-queue-view';
import type { ProviderQueueRead } from '../../../features/import-review/provider-queue';
import { providerReviewFixture, type ProviderReviewScenario } from '../../../kernel/fake/provider-review-actions';
import { PatternStory } from '../../page';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

function QueueStory({
  scenario = 'ready',
  refreshFailure = false,
}: {
  scenario?: ProviderReviewScenario;
  refreshFailure?: boolean;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => providerReviewFixture(scenario, locale), [scenario, locale]);
  return (
    <PatternStory path="/imports/review" visitor="Signed In">
      <StoryQueue
        key={`${scenario}:${locale}:${refreshFailure}`}
        fixture={fixture}
        scenario={scenario}
        locale={locale}
        refreshFailure={refreshFailure}
      />
    </PatternStory>
  );
}
function StoryQueue({
  fixture,
  scenario,
  locale,
  refreshFailure,
}: {
  fixture: ReturnType<typeof providerReviewFixture>;
  scenario: ProviderReviewScenario;
  locale: string;
  refreshFailure: boolean;
}) {
  const [changed, setChanged] = useState<ProviderQueueRead>();
  const transport = useMemo(() => {
    if (!refreshFailure) return fixture.transport;
    let interrupt = true;
    return {
      ...fixture.transport,
      refresh: async (batch: Parameters<typeof fixture.transport.refresh>[0]) => {
        const result = await fixture.transport.refresh(batch);
        if (!interrupt) return result;
        interrupt = false;
        return { ...result, queue: { ok: false as const, reason: 'unavailable' as const } };
      },
    };
  }, [fixture, refreshFailure]);
  return (
    <>
      {scenario === 'scope-change' && (
        <div className="px-4 pt-4">
          <Button
            onClick={() =>
              setChanged({
                ok: true,
                page: {
                  ...fixture.page,
                  scope: { ...fixture.page.scope, status: 'accepted' },
                  statusLabel: m.candidate_accepted(),
                },
              })
            }
          >
            {m.candidate_reload()}
          </Button>
        </div>
      )}
      <ProviderQueueView
        result={changed ?? fixture.result}
        locale={locale}
        transport={transport}
        onRead={setChanged}
        onRetry={async () => ({ ok: true, page: fixture.page })}
      />
    </>
  );
}
const meta = {
  title: 'Staff/Imports/Review Decisions',
  id: 'patterns-imports-review-decisions',
  component: QueueStory,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
    docs: {
      description: {
        component:
          'The Review Queue covers source and Context choice. This example exercises the installed review list, decision dialog and refresh outcomes with constructed per-candidate responses. Use the locale, theme and viewport toolbar controls.',
      },
    },
  },
} satisfies Meta<typeof QueueStory>;
export default meta;
type Story = StoryObj<typeof meta>;
async function select(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  for (const checkbox of await canvas.findAllByRole('checkbox')) await userEvent.click(checkbox);
  return canvas;
}
async function openConfirmation(canvasElement: HTMLElement, reject = false) {
  const canvas = await select(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: reject ? m.candidate_reject() : m.candidate_accept() }));
  const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
  await waitFor(async () => {
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-open');
  });
  return { canvas, dialog };
}
async function confirm(canvasElement: HTMLElement, reject = false) {
  const { canvas, dialog } = await openConfirmation(canvasElement, reject);
  await userEvent.click(
    within(dialog).getByRole('button', { name: reject ? m.provider_confirm_reject() : m.provider_confirm_accept() }),
  );
  return canvas;
}
export const Ready: Story = {};
export const Evidence: Story = {
  name: 'Inspect Current and Proposed Evidence',
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const label = providerReviewFixture('ready', getLocale()).page.rows[0]!.label;
    const row = (await canvas.findAllByRole('heading', { level: 3, name: label }))[0]!;
    const primary = within(row.closest('li')!).getByRole('link', { name: label });
    await expect(row).toBeVisible();
    expect(primary.getAttribute('href')).toContain('/subjects/');
    expect(primary.contains(canvas.getAllByRole('checkbox')[0]!)).toBe(false);
    expect(canvas.getAllByRole('checkbox')[0]!.closest('a')).toBeNull();
    const item = within(row.closest('li')!);
    expect(item.getByRole('heading', { level: 4, name: m.context_selected_values() })).toBeVisible();
    expect(item.getByRole('heading', { level: 4, name: m.candidate_proposed() })).toBeVisible();
    const disclosure = item.getByText(m.candidate_provenance());
    await userEvent.click(disclosure);
    expect(disclosure.closest('details')).toHaveAttribute('open');
  },
};
export const Selection: Story = {
  name: 'Select the Visible Candidates',
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = await select(canvasElement);
    expect(canvas.getByText(m.provider_selected_count({ count: 2 }))).toBeVisible();
  },
};
export const Confirmation: Story = {
  name: 'Open the Acceptance Confirmation',
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const { dialog } = await openConfirmation(canvasElement);
    expect(dialog.querySelector('[data-slot="list-row-link"]')).toBeNull();
  },
};
export const CancelConfirmation: Story = {
  name: 'Cancel and Keep Selection',
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await openConfirmation(canvasElement);
    await userEvent.click(within(dialog).getByRole('button', { name: m.provider_cancel() }));
    await waitFor(async () => {
      await expect(dialog).not.toBeVisible();
    });
    expect(canvas.getByText(m.provider_selected_count({ count: 2 }))).toBeVisible();
    for (const checkbox of canvas.getAllByRole('checkbox')) expect(checkbox).toBeChecked();
  },
};
export const PartialResults: Story = {
  name: 'Review Partial Acceptance Results',
  tags: ['interaction'],
  args: { scenario: 'partial' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    for (const text of [
      m.provider_accepted(),
      m.provider_stale(),
      m.provider_denied(),
      m.provider_rate_limited(),
      m.prq_uncertain(),
    ])
      expect(await canvas.findByText(text)).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.provider_finish() })).toBeNull();
  },
};
export const RetryOneDecision: Story = {
  name: 'Retry One Uncertain Rejection',
  tags: ['interaction'],
  args: { scenario: 'partial' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement, true);
    const results = within(await canvas.findByRole('region', { name: m.provider_results() }));
    const number = m.rwdecisionretry_number({ number: 5 });
    const jump = await results.findByRole('button', { name: number });
    expect(results.getByText(m.rwdecisionretry_unknown())).toBeVisible();
    jump.focus();
    await userEvent.keyboard('{Enter}');
    const entry = results.getByRole('listitem', { name: number });
    expect(entry).toHaveFocus();
    expect(entry).toHaveTextContent(m.candidate_reject());
    expect(entry).toHaveTextContent(m.prq_uncertain());
    const evidence = within(entry).getByText(m.candidate_provenance());
    await userEvent.click(evidence);
    expect(evidence.closest('details')).toHaveAttribute('open');
    const retry = within(entry).getByRole('button', { name: m.rwdecisionretry_retry({ number: 5 }) });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      expect(entry).toHaveFocus();
      expect(entry).toHaveTextContent(m.provider_rejected());
    });
    expect(evidence.closest('details')).toHaveAttribute('open');
    expect(results.queryByRole('button', { name: number })).toBeNull();
    expect(results.getAllByText(m.provider_rejected())).toHaveLength(2);
    expect(results.getByText(m.provider_stale())).toBeVisible();
    expect(results.getByText(m.provider_rate_limited())).toBeVisible();
    expect(results.getByText(m.provider_denied())).toBeVisible();
    expect(results.getByRole('button', { name: m.provider_finish() })).toBeEnabled();
    await userEvent.click(within(entry).getByRole('button', { name: m.rwdecisionretry_back() }));
    expect(results.getByRole('heading', { name: m.provider_results() })).toHaveFocus();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
export const RetryPartialResults: Story = {
  name: 'Retry Unresolved Candidates',
  tags: ['interaction'],
  args: { scenario: 'partial' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    const retry = await canvas.findByRole('button', { name: m.provider_retry_failed() });
    await waitFor(() => expect(retry).toBeEnabled());
    await userEvent.click(retry);
    await waitFor(() => expect(canvas.getAllByText(m.provider_accepted())).toHaveLength(3));
  },
};
export const ScopeChange: Story = {
  name: 'Changing Scope Clears Selection',
  tags: ['interaction'],
  args: { scenario: 'scope-change' },
  play: async ({ canvasElement }) => {
    const canvas = await select(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.candidate_reload() }));
    expect(canvas.getByText(m.provider_selected_count({ count: 0 }))).toBeVisible();
    for (const checkbox of canvas.getAllByRole('checkbox')) expect(checkbox).not.toBeChecked();
  },
};
export const Accepted: Story = {
  name: 'Accept Selected Candidates',
  tags: ['interaction'],
  args: { scenario: 'success' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    expect(await canvas.findAllByText(m.provider_accepted())).toHaveLength(2);
    expect(canvas.queryByRole('button', { name: m.provider_retry_failed() })).toBeNull();
  },
};
export const Rejected: Story = {
  name: 'Reject Selected Candidates',
  tags: ['interaction'],
  args: { scenario: 'success' },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement, true);
    expect(await canvas.findAllByText(m.provider_rejected())).toHaveLength(2);
  },
};
export const Loading: Story = { args: { scenario: 'loading' } };
export const Empty: Story = { args: { scenario: 'empty' } };
export const Denied: Story = { args: { scenario: 'denied' } };
export const Invalid: Story = { args: { scenario: 'invalid' } };
export const UnavailableRetry: Story = {
  name: 'Recover an Unavailable Read',
  tags: ['interaction'],
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.provider_refresh() }));
    expect(await canvas.findAllByRole('checkbox')).toHaveLength(2);
  },
};
export const RefreshFailure: Story = {
  name: 'Decision Saved with Refresh Unavailable',
  tags: ['interaction'],
  args: { refreshFailure: true },
  play: async ({ canvasElement }) => {
    const canvas = await confirm(canvasElement);
    expect(await canvas.findByText(m.provider_refresh_failed())).toBeVisible();
    expect(await canvas.findAllByText(m.provider_accepted())).toHaveLength(2);
    await userEvent.click(canvas.getByRole('button', { name: m.provider_refresh() }));
    await waitFor(() => expect(canvas.queryByText(m.provider_refresh_failed())).toBeNull());
    expect(canvas.getAllByText(m.provider_accepted())).toHaveLength(2);
    expect(canvas.queryByRole('button', { name: m.provider_retry_failed() })).toBeNull();
  },
};
