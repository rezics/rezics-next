import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useCallback, useMemo, useRef } from 'react';
import type { RecordingReleaseRead } from '../../../features/catalogue/recording-reader/read';
import { RecordingOverview } from '../../../features/catalogue/recording-reader/overview';
import { pickText } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { recordingFixture } from './recording-fixture';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

type Scenario = 'failed' | 'retired';
const retiredStatement = '123e4567-e89b-42d3-a456-426614174000';

function RecordingReaderRecovery({ scenario = 'failed' }: { scenario?: Scenario }) {
  const locale = getLocale();
  const fixture = useMemo(() => recordingFixture(locale), [locale]);
  const attempt = useRef(0);
  const loadRelease = useCallback(
    async (digest: string): Promise<RecordingReleaseRead> => {
      attempt.current += 1;
      if (scenario === 'failed' && attempt.current === 1) return { ok: false, reason: 'unavailable' };
      return fixture.loadRelease(digest);
    },
    [fixture, scenario],
  );
  const { path, returnTo } = fixture;
  const focus = scenario === 'retired' ? `#recording-statement-${retiredStatement}` : '';
  const currentHref = `/${locale}${path}${focus}`;
  return (
    <PatternStory path={path} visitor="Signed Out">
      <AppShell>
        <div className="min-w-0 space-y-5">
          <h1 className="text-3xl font-semibold">{pickText(fixture.publicRead.subject.labels, locale).text}</h1>
          <RecordingOverview
            locale={locale}
            public={fixture.publicRead}
            bounds={[{ property: 'schema:contributor', loaded: 1, next: 'prepared-cursor', complete: false }]}
            returnTo={returnTo}
            currentHref={currentHref}
            loadRelease={loadRelease}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Music/Recording Recovery',
  id: 'pages-catalogue-recording-details-recovery',
  component: RecordingReaderRecovery,
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Mounted RecordingOverview examples use a prepared immutable release response. They demonstrate current browser behavior without publishing native recording data.',
      },
    },
  },
} satisfies Meta<typeof RecordingReaderRecovery>;
export default meta;
type Story = StoryObj<typeof meta>;

async function recoverRelease({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const retry = await canvas.findByRole('button', { name: m.recording_reader_retry() });
  retry.focus();
  await userEvent.keyboard('{Enter}');
  const main = canvas.getByRole('main');
  const performer = await within(main).findByRole('link', { name: 'Performer' });
  const heading = within(main).getByRole('heading', { level: 2 });
  await expect(document.activeElement).toBe(heading);
  await expect(performer).toBeVisible();
  const row = performer.closest<HTMLElement>('[data-recording-statement]');
  if (!row) throw new Error('The performer must belong to the admitted credit');
  const inspect = within(row).getByRole('button', { name: m.recording_reader_inspect() });
  inspect.focus();
  await userEvent.keyboard('{Enter}');
  await expect(document.activeElement).toBe(inspect);
  const detail = canvas.getByRole('region', { name: m.recording_reader_fact_inspection() });
  await expect(inspect.nextElementSibling).toBe(detail);
  await userEvent.tab();
  await expect(document.activeElement).toBe(
    within(detail).getByRole('button', { name: m.recording_reader_close_inspection() }),
  );
  await userEvent.keyboard('{Escape}');
  await expect(document.activeElement).toBe(inspect);
  await expect(canvas.getByRole('link', { name: m.subject_details() })).toBeVisible();
  await expect(canvas.getByRole('link', { name: m.subject_relations() })).toBeVisible();
  for (const control of main.querySelectorAll('a, button'))
    await expect(control.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
}

async function restartRetiredSelection({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  await canvas.findByText(m.recording_reader_fact_retired());
  await expect(canvas.queryByRole('region', { name: m.recording_reader_fact_inspection() })).toBeNull();
  await userEvent.click(canvas.getByRole('button', { name: m.recording_reader_restart() }));
  await expect(document.activeElement).toBe(canvas.getByRole('heading', { name: m.recording_reader_heading() }));
  await expect(canvas.queryByText(m.recording_reader_fact_retired())).toBeNull();
  await expect(canvas.getByRole('link', { name: m.subject_relations() })).toBeVisible();
}

export const FailedReleaseRecovered: Story = {
  args: { scenario: 'failed' },
  play: recoverRelease,
};

export const RetiredExactSelection: Story = {
  args: { scenario: 'retired' },
  play: restartRetiredSelection,
};
