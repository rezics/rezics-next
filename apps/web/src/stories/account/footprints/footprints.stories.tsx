import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { chooseSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, screen, userEvent, waitFor, within } from 'storybook/test';
import { footprintStoryBookId, footprintStoryGameId, prepareFootprints } from '../../../kernel/fake/footprints';
import { fieldnotes, prepareSoftwareShowcase } from '../../../kernel/fake/software-showcase';
import accounts from '../../../kernel/recorded/accounts.json';
import { subjectHref } from '../../../subject/subject-href';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { sessionQuery } from '../../../session/query';
import { PageStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Account/Footprints',
  id: 'pages-account-footprints',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The installed private Footprints page with a synthetic Storybook account and constructed Kernel responses. The timeline separates user-recorded and Launcher process time. The recovery examples use the real read and revisioned edit actions.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const timelineFixture = prepareFootprints('timeline');
const partialFixture = prepareFootprints('partial');
const emptyFixture = prepareFootprints('empty');
const readRecoveryFixture = prepareFootprints('read-retry');
const correctionRecoveryFixture = recordFixture('correction-retry');

function usageFixture() {
  const closeSoftware = prepareSoftwareShowcase({ suitability: 'show' });
  const closeFootprints = prepareFootprints('usage')();
  return () => {
    closeFootprints();
    closeSoftware();
  };
}

export const FromSoftware: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Open Subject views and actions, then Usage footprints. Choose the laptop and switch Software to Platform. Recover from the empty result by moving Fieldnotes to Activity subject.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={accounts.accounts[0]!.id}
      audienceFixture="software"
      path={subjectHref(fieldnotes, getLocale()).href}
      credentialMode="session"
      prepareFixture={usageFixture}
    />
  ),
};

function recordFixture(...scenario: Parameters<typeof prepareFootprints>) {
  return () => {
    const release = prepareStoryServerRequests();
    const close = prepareFootprints(...scenario)();
    return () => {
      close();
      release();
    };
  };
}

const importFixture = recordFixture('launcher');
export const LauncherFile: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Review a local version 1 JSONL export. The first save loses its reply. Retry with the original selection. The synthetic origin b1359000-3333-4052-8384-000000000003 returns a corrected duration.',
      },
    },
  },
  render: () => (
    <PageStory visitor="Signed In" path="/my/footprints" credentialMode="session" prepareFixture={importFixture} />
  ),
};

export const SecondVolume: Story = {
  render: LauncherFile.render,
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByText(m.footprint_import_launcher()));
    const lines = Array.from({ length: 13 }, (_, i) =>
      JSON.stringify({
        originId: 'b1359000-3333-4052-8384-' + String(i + 101).padStart(12, '0'),
        targetId: '0193d000-0000-7000-8000-000000000001',
        startedAt: new Date(Date.UTC(2026, 10, i + 1, 10)).toISOString(),
        endedAt: new Date(Date.UTC(2026, 10, i + 1, 11)).toISOString(),
        durationSeconds: 3600,
      }),
    );
    const file = new File(['{"format":"rezics-launcher-footprints","version":1}\n', lines.join('\n')], 'runs-2.jsonl', {
      type: 'application/x-ndjson',
    });
    await userEvent.upload(canvas.getByLabelText(m.footprint_choose_export()), file);
    await userEvent.click(await canvas.findByRole('button', { name: m.footprint_lookup_titles() }));
    await userEvent.click(await canvas.findByText(m.footprint_run_choose()));
    await userEvent.click(canvas.getByText(m.footprint_volume_review(), { exact: false }));
    await waitFor(() => expect(canvas.getByText(m.footprint_volume_scope())).toBeVisible());
  },
};

const comparisonFixture = recordFixture('launcher', 'compare');
export const CompareSessions: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Review the Switch sessions in a version 1 export. For run IDs b1359000-3333-4052-8384-000000000003 through 005, compare a move to Windows, a missing record and two failed reads. Keep a later row checked while inspecting the others.',
      },
    },
  },
  render: () => (
    <PageStory visitor="Signed In" path="/my/footprints" credentialMode="session" prepareFixture={comparisonFixture} />
  ),
};

const inspectionFixture = recordFixture('launcher', 'inspect');
export const InterruptedReview: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Select two Switch sessions. The first reply, first target inspection and first timeline refresh fail independently. Retry each read or save separately. Older records continue on page two.',
      },
    },
  },
  render: () => (
    <PageStory visitor="Signed In" path="/my/footprints" credentialMode="session" prepareFixture={inspectionFixture} />
  ),
};

export const OvernightActivity: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/my/footprints?targetId=${fieldnotes.id}&fromDay=2026-11-23&beforeDay=2026-11-24`}
      credentialMode="session"
      prepareFixture={usageFixture}
    />
  ),
};

export const Timeline: Story = {
  render: () => (
    <PageStory visitor="Signed In" path="/my/footprints" credentialMode="session" prepareFixture={timelineFixture} />
  ),
  play: async ({ canvas }) => {
    const timeline = within(await canvas.findByRole('region', { name: m.footprint_timeline() }));
    await expect(timeline.getAllByRole('link')[0]).toHaveAttribute(
      'href',
      `/${getLocale()}/subjects/${footprintStoryBookId}`,
    );
    const filters = canvas.getByRole('button', { name: m.footprint_filters() });
    await userEvent.click(filters);
    const panel = within(await screen.findByRole('dialog', { name: m.footprint_filters() }));
    const before = await panel.findByLabelText(m.footprint_before());
    await fireEvent.change(panel.getByLabelText(m.footprint_from()), { target: { value: '2026-11-24' } });
    await fireEvent.change(before, { target: { value: '2026-11-23' } });
    await userEvent.click(panel.getByRole('button', { name: m.footprint_filter() }));
    await expect(panel.getByRole('alert')).toHaveTextContent(m.footprint_date_order());
    await expect(before).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(filters).toHaveFocus());
    const row = within(timeline.getAllByRole('listitem')[1]!);
    const remove = row.getByRole('button', { name: m.footprint_delete() });
    await userEvent.click(remove);
    const prompt = await screen.findByRole('alertdialog', { name: m.footprint_confirm() });
    const cancel = within(prompt).getByRole('button', { name: m.footprint_cancel() });
    await waitFor(() => expect(cancel).toHaveFocus());
    await userEvent.click(cancel);
    await waitFor(() => expect(remove).toHaveFocus());
    await expect(timeline.getAllByRole('listitem')).toHaveLength(20);
  },
};

export const MissingTotals: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/my/footprints?fromDay=2026-11-21"
      credentialMode="session"
      prepareFixture={partialFixture}
    />
  ),
};

let switchOwner: (() => void) | undefined;
function observeSession({ queryClient }: PageStoryContext) {
  switchOwner = () =>
    queryClient.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      subject: 'another-reader',
      csrfToken: 'another-session',
    });
  return () => {
    switchOwner = undefined;
  };
}

export const SwitchWhileEditing: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/my/footprints"
      credentialMode="session"
      prepareFixture={timelineFixture}
      onReady={observeSession}
    />
  ),
  play: async ({ canvas }) => {
    const timeline = await canvas.findByRole('region', { name: m.footprint_timeline() });
    await userEvent.click(within(timeline).getAllByRole('button', { name: m.footprint_edit() })[0]!);
    const editor = await screen.findByRole('dialog', { name: m.footprint_edit() });
    switchOwner?.();
    await expect(await canvas.findByText(m.footprint_unavailable())).toBeVisible();
    await expect(editor).not.toBeInTheDocument();
    await expect(timeline).not.toBeInTheDocument();
  },
};

export const Empty: Story = {
  render: () => (
    <PageStory visitor="Signed In" path="/my/footprints" credentialMode="session" prepareFixture={emptyFixture} />
  ),
  play: async ({ canvas }) => {
    const timeline = within(await canvas.findByRole('region', { name: m.footprint_timeline() }));
    await expect(timeline.getByRole('status')).toHaveTextContent(m.footprint_empty());
    await expect(canvas.queryByRole('region', { name: m.footprint_all_time() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.footprint_add() }));
    const editor = within(await screen.findByRole('dialog', { name: m.footprint_add() }));
    await waitFor(() => expect(editor.getByRole('heading', { name: m.footprint_add() })).toHaveFocus());
    await userEvent.click(editor.getByRole('button', { name: m.footprint_cancel() }));
    await waitFor(() => expect(canvas.getByRole('button', { name: m.footprint_add() })).toHaveFocus());
  },
};

export const RetryRead: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/my/footprints"
      credentialMode="session"
      prepareFixture={readRecoveryFixture}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.footprint_unavailable())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.footprint_retry() }));
    const timeline = within(await canvas.findByRole('region', { name: m.footprint_timeline() }));
    await expect(timeline.getByText(m.footprint_unknown_duration())).toBeVisible();
    await userEvent.click(canvas.getByText(m.footprint_all_time()));
    const totals = within(canvas.getByRole('region', { name: m.footprint_all_time() }));
    await expect(totals.getByText(m.footprint_reported())).toBeVisible();
    await expect(totals.getByText(m.footprint_process())).toBeVisible();
  },
};

export const ChangedCorrection: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/my/footprints?targetId=${footprintStoryBookId}`}
      credentialMode="session"
      prepareFixture={recordFixture('stale-record')}
    />
  ),
};

export const RetryCorrection: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/my/footprints?targetId=${footprintStoryBookId}`}
      credentialMode="session"
      prepareFixture={correctionRecoveryFixture}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const timeline = within(await canvas.findByRole('region', { name: m.footprint_timeline() }));
    await userEvent.click(timeline.getByRole('button', { name: m.footprint_edit() }));
    const form = within(await screen.findByRole('dialog', { name: m.footprint_edit() }));
    await waitFor(() => expect(form.getByRole('heading', { name: m.footprint_edit() })).toHaveFocus());
    const minutes = form.getByRole('spinbutton', { name: m.footprint_review_minutes() });
    await expect(minutes).toHaveValue(30);
    await userEvent.clear(minutes);
    await userEvent.type(minutes, '45');
    await userEvent.click(form.getByRole('button', { name: m.footprint_save() }));

    const failure = within(await form.findByRole('alert'));
    await expect(failure.getByText(m.footprint_failed_retryable())).toBeVisible();
    const newDuration = m.footprint_duration({ hours: '0', minutes: '45', seconds: '0' });
    await expect(await failure.findByText(newDuration, { exact: false })).toBeVisible();
    await expect(canvas.queryByText(m.rwfootlocate_saved())).toBeNull();
    await expect(minutes).toHaveValue(45);
    await userEvent.click(failure.getByRole('button', { name: m.footprint_retry() }));
    await waitFor(() => {
      const updatedTimeline = within(canvas.getByRole('region', { name: m.footprint_timeline() }));
      expect(updatedTimeline.getByText(newDuration, { exact: false })).toBeVisible();
      expect(updatedTimeline.getByRole('button', { name: m.footprint_edit() })).toHaveFocus();
      expect(updatedTimeline.getByText(m.rwfootlocate_saved())).toBeVisible();
    });
    const totals = within(canvas.getByRole('region', { name: m.footprint_all_time() }));
    await expect(totals.getByText(newDuration)).toBeVisible();
    await expect(canvas.queryByRole('alert')).not.toBeInTheDocument();
  },
};

export const StaleTotal: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path={'/my/footprints?targetId=' + footprintStoryGameId}
      credentialMode="session"
      prepareFixture={prepareFootprints('stale-total')}
    />
  ),
  play: async ({ canvas }) => {
    const region = within(await canvas.findByRole('region', { name: m.footprint_provider_totals() }));
    await userEvent.click(region.getByRole('button', { name: m.footprint_delete() }));
    const dialog = within(await screen.findByRole('alertdialog'));
    await userEvent.click(dialog.getByRole('button', { name: m.rw_personal_confirm() }));
    await expect(await region.findByRole('alert')).toHaveTextContent('100');
    await waitFor(() => expect(region.getByRole('listitem')).toHaveTextContent('96'));
    await expect(region.getByRole('button', { name: m.footprint_delete() })).toBeEnabled();
  },
};

export const IndependentPages: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path={'/my/footprints?targetId=' + footprintStoryGameId}
      credentialMode="session"
      prepareFixture={prepareFootprints('paged-target')}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const region = (name: string) => within(canvas.getByRole('region', { name }));
    const timeline = () => region(m.footprint_timeline());
    const providers = () => region(m.footprint_provider_totals());
    const activityNext = [m.search_window_next(), m.library_window_number({ page: 2 }), m.footprint_timeline()].join(
      ' · ',
    );
    const activityBack = [
      m.search_window_previous(),
      m.library_window_number({ page: 1 }),
      m.footprint_timeline(),
    ].join(' · ');
    const totalsNext = [
      m.search_window_next(),
      m.library_window_number({ page: 2 }),
      m.footprint_provider_totals(),
    ].join(' · ');
    const totalsBack = [
      m.search_window_previous(),
      m.library_window_number({ page: 1 }),
      m.footprint_provider_totals(),
    ].join(' · ');
    await canvas.findByRole('region', { name: m.footprint_timeline() });
    await userEvent.click(providers().getByRole('button', { name: totalsNext }));
    await canvas.findByText(/Old console/);
    const next = timeline().getByRole('button', { name: activityNext });
    next.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('button', { name: activityBack });
    await waitFor(() => expect(timeline().getByRole('heading', { name: m.footprint_timeline() })).toHaveFocus());
    await expect(providers().getByRole('button', { name: totalsBack })).toBeVisible();
    await expect(providers().getByText(/Old console/)).toBeVisible();
    await userEvent.click(providers().getByRole('button', { name: totalsBack }));
    await canvas.findByText(/Desktop player/);
    await userEvent.click(timeline().getByRole('button', { name: activityBack }));
    await canvas.findByRole('button', { name: activityNext });
    await expect(providers().getByRole('button', { name: totalsNext })).toBeVisible();
  },
};

export const LocateOlderCorrection: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/my/footprints?cursor=earlier"
      credentialMode="session"
      prepareFixture={timelineFixture}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const timeline = within(await canvas.findByRole('region', { name: m.footprint_timeline() }));
    const edit = timeline.getByRole('button', { name: m.footprint_edit() });
    await expect(
      timeline.getByRole('button', { name: [m.library_collections_first_page(), m.footprint_timeline()].join(' · ') }),
    ).toBeVisible();
    edit.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('button', { name: m.footprint_cancel() }));
    await waitFor(() => expect(edit).toHaveFocus());
    await expect(canvas.queryByText(m.rwfootlocate_saved())).toBeNull();
    await userEvent.keyboard('{Enter}');
    const form = within(await screen.findByRole('dialog', { name: m.footprint_edit() }));
    await chooseSelectValue(form.getByRole('combobox', { name: m.footprint_time_type() }), 'day');
    await fireEvent.change(form.getByLabelText(m.footprint_day()), { target: { value: '2026-11-22' } });
    await userEvent.clear(form.getByRole('spinbutton', { name: m.footprint_seconds() }));
    await userEvent.type(form.getByRole('spinbutton', { name: m.footprint_seconds() }), '1200');
    await userEvent.click(form.getByRole('button', { name: m.footprint_save() }));
    const locate = await canvas.findByRole('button', { name: m.rwfootlocate_show() });
    const updated = within(canvas.getByRole('region', { name: m.footprint_timeline() }));
    await expect(
      updated.queryByRole('button', { name: [m.library_collections_first_page(), m.footprint_timeline()].join(' · ') }),
    ).toBeNull();
    await expect(updated.queryByText(m.footprint_undated())).toBeNull();
    const duration = m.footprint_duration({ hours: '0', minutes: '20', seconds: '0' });
    const row = within(updated.getByText(duration).closest('li')!);
    const corrected = row.getByRole('button', { name: m.footprint_edit() });
    await waitFor(() => expect(corrected).toHaveFocus());
    await expect(corrected).toHaveAccessibleDescription(m.rwfootlocate_saved());
    locate.focus();
    await userEvent.keyboard('{Enter}');
    await expect(corrected).toHaveFocus();
  },
};

export const CorrectionLeavesDateWindow: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/my/footprints?fromDay=2026-11-24&beforeDay=2026-11-25"
      credentialMode="session"
      prepareFixture={timelineFixture}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const timeline = within(await canvas.findByRole('region', { name: m.footprint_timeline() }));
    await userEvent.click(timeline.getByRole('button', { name: m.footprint_edit() }));
    const form = within(await screen.findByRole('dialog', { name: m.footprint_edit() }));
    await fireEvent.change(form.getByLabelText(m.footprint_day()), { target: { value: '2026-11-23' } });
    await userEvent.click(form.getByRole('button', { name: m.footprint_save() }));
    await expect(await canvas.findByText(m.rwfootlocate_missing())).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('heading', { name: m.footprint_timeline() })).toHaveFocus());
    await expect(canvas.queryByRole('button', { name: m.rwfootlocate_show() })).toBeNull();
    await expect(canvas.getByRole('button', { name: m.rw_personal_clear() })).toBeVisible();
    await expect(canvas.getByText(m.footprint_no_matches())).toBeVisible();
  },
};

export const ClearDateFilter: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/my/footprints?fromDay=2026-11-25&beforeDay=2026-11-27"
      credentialMode="session"
      prepareFixture={timelineFixture}
    />
  ),
  play: async ({ canvas }) => {
    const timeline = within(await canvas.findByRole('region', { name: m.footprint_timeline() }));
    await expect(timeline.getByText(m.footprint_no_matches())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.rw_personal_clear() }));
    await expect(
      await canvas.findByRole('button', {
        name: [m.search_window_next(), m.library_window_number({ page: 2 }), m.footprint_timeline()].join(' · '),
      }),
    ).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.rw_personal_clear() })).toBeNull();
  },
};
