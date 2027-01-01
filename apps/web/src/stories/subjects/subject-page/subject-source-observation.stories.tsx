import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import { inspectSourceObservation } from '../../../features/catalogue/source-observation/contract';
import type {
  SourceObservationInspect,
  SourceObservationItem,
  SourceObservationOperation,
  SourceObservationOutcome,
  SourceObservationRequest,
  SourceObservationProvider,
} from '../../../features/catalogue/source-observation/contract';
import { SubjectSourcesPage } from '../../../features/catalogue/subject-sources-page';
import type { SourcesPageData } from '../../../features/catalogue/subject-sources';
import { pageText } from '../../../features/pages/shared';
import { AppShell } from '../../../shell/shell';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';

const subjectId = '00000000-0000-8000-8000-000000000042';
const currentDigest = 'c'.repeat(64);
const selectedDigest = 'a'.repeat(64);
const historyDigest = 'b'.repeat(64);
const clearDigest = 'e'.repeat(64);

function item(digest: string, nativeOrder: string, asOf: string, mean: number, maximum = 10): SourceObservationItem {
  const latest = digest === currentDigest;
  return {
    digest,
    payloadVersion: 1,
    sourceAlias: 'bangumi',
    sourceRecordId: '248001',
    asOf,
    nativeOrder,
    legacy: false,
    provenance: { kind: 'unversioned', digest },
    payload: {
      sourceAlias: 'bangumi',
      sourceRecordId: '248001',
      scale: { min: 0, max: maximum },
      mean,
      count: latest ? 134 : 120,
      asOf,
      licence: 'CC-BY-4.0',
      attribution: 'Illustrative Bangumi source data',
      figures: {
        schemaVersion: 1,
        rank: {
          unit: 'subjects',
          position: latest ? 63 : 79,
          ...(digest === selectedDigest ? {} : { population: latest ? 21870 : 21800 }),
        },
        distribution: {
          unit: 'ratings',
          completeness: 'partial',
          bins: [
            { score: 7, count: 35 },
            { score: 8, count: latest ? 22 : 20 },
            latest ? { score: 10, count: 5 } : { score: 9, count: 0 },
          ],
        },
      },
    },
  };
}

const selected = item(selectedDigest, '17', '2026-10-20', 7.2);
const current = item(currentDigest, '22', '2026-11-01', 7.4);
const history = item(historyDigest, '16', '2026-10-19', 7.1);
const sameDayDigest = 'c'.repeat(30) + '0' + 'c'.repeat(33);
const earlierSameDay = {
  ...current,
  digest: sameDayDigest,
  nativeOrder: '21',
  provenance: { ...current.provenance, digest: sameDayDigest },
  payload: { ...current.payload, attribution: 'Bangumi source archive' },
};
const otherScale = item('f'.repeat(64), '13', '2026-10-15', 71, 100);
const cleared: SourceObservationItem = {
  digest: clearDigest,
  payloadVersion: 1,
  sourceAlias: 'vndb',
  sourceRecordId: 'cleared-record',
  asOf: '2026-11-02',
  nativeOrder: '23',
  legacy: false,
  provenance: { kind: 'unversioned', digest: clearDigest },
  payload: { sourceAlias: 'vndb', sourceRecordId: 'cleared-record', count: 0, asOf: '2026-11-02' },
};

const sourcesPage: SourcesPageData = {
  id: subjectId,
  title: pageText('Example Subject', 'en'),
  typeLabel: pageText('Subject', 'en'),
  href: `/en/subjects/${subjectId}/example`,
  sourcesHref: `/en/subjects/${subjectId}/example/sources?realm=realm-a`,
  fields: [],
  related: {},
  sources: { credit: null, records: [] },
};

type Mode = 'compare' | 'scales' | 'sparse' | 'cleared' | 'missing' | 'retry' | 'conflict' | 'replacement';
type Selection = { source: SourceObservationProvider; digest: string };

function response(
  request: SourceObservationRequest,
  head: SourceObservationItem | null,
  selectedItem: SourceObservationItem | undefined,
  sparse: boolean,
) {
  const digest = head?.digest ?? null;
  return {
    source: request.source,
    head: {
      digest,
      state: head === null ? 'empty' : head.payload.count === 0 ? 'cleared' : 'published',
      observation: head,
    },
    resolution: { put: { expectedObservation: digest }, clear: { expectedObservation: digest } },
    ...(request.digest ? { selectedObservation: selectedItem } : {}),
    ...(request.history || request.cursor
      ? {
          history: {
            items: request.source === 'vndb' ? [] : !sparse ? [history] : request.cursor ? [earlierSameDay] : [],
            nextCursor: request.source === 'vndb' || request.cursor || !sparse ? null : 'opaque-native-cursor',
          },
        }
      : {}),
  };
}

function ObservationStory({ mode }: { mode: Mode }) {
  const attempts = useRef(0);
  const pending = useRef<((outcome: SourceObservationOutcome) => void) | null>(null);
  const [selection, setSelection] = useState<Selection>(() =>
    mode === 'cleared'
      ? { source: 'vndb', digest: clearDigest }
      : { source: 'bangumi', digest: mode === 'scales' ? otherScale.digest : selectedDigest },
  );
  const locale = getLocale();
  const inspect = useCallback<SourceObservationInspect>(
    async (request) => {
      if (mode === 'replacement' && request.source === 'bangumi')
        return new Promise<SourceObservationOutcome>((resolve) => {
          pending.current = resolve;
        });
      const operation: SourceObservationOperation = async (input) => {
        if (mode === 'missing' && input.digest) return { status: 404 };
        if (mode === 'conflict' && attempts.current++ === 0) return { status: 409 };
        if (mode === 'retry' && attempts.current++ === 0) return { status: 503 };
        const head = input.source === 'vndb' ? cleared : current;
        const selectedItem = [cleared, selected, otherScale, history, earlierSameDay].find(
          (entry) => entry.digest === input.digest,
        );
        return { status: 200, data: response(input, head, selectedItem, mode === 'sparse') };
      };
      return inspectSourceObservation(operation, request);
    },
    [mode],
  );
  useEffect(() => {
    if (selection.source === 'vndb' && pending.current) {
      pending.current({
        kind: 'ready',
        inspection: {
          source: 'bangumi',
          head: { digest: current.digest, state: 'published', observation: current },
        },
      });
      pending.current = null;
    }
  }, [selection.source]);
  const observation = {
    ...selection,
    visitKey: JSON.stringify([subjectId, selection.source, selection.digest, mode]),
    inspect,
  };
  const path = `/en/subjects/${subjectId}/example/sources?realm=realm-a&provider=${selection.source}&digest=${selection.digest}`;

  return (
    <PatternStory path={path} visitor="Signed In">
      <AppShell>
        <div className="mx-auto min-w-0 max-w-4xl p-4 sm:p-8">
          {mode === 'replacement' && selection.source === 'bangumi' && (
            <Button className="mb-4" onClick={() => setSelection({ source: 'vndb', digest: clearDigest })}>
              Replace provider while the read is pending
            </Button>
          )}
          <SubjectSourcesPage result={{ kind: 'ready', page: sourcesPage }} locale={locale} observation={observation} />
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Subject Page/Provider Observation',
  id: 'pages-subjects-provider-observation',
  component: ObservationStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Native-shaped response examples pass through the Web admission adapter and the existing Subject Sources panel. They are illustrative and do not establish generated-client delivery, importer authorization, or native acceptance.',
      },
    },
  },
} satisfies Meta<typeof ObservationStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const CurrentComparedWithSelected: Story = {
  args: { mode: 'compare' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const back = await canvas.findByRole('link', { name: m.source_observation_back() });
    expect(back.getAttribute('href')).toBe(
      `/en/subjects/${subjectId}/example/sources?realm=realm-a#subject-sources-heading`,
    );
    expect(canvas.getByRole('heading', { name: m.subject_sources() }).getAttribute('id')).toBe(
      'subject-sources-heading',
    );
    const table = within(await canvas.findByRole('table', { name: /Bangumi.*248001/ }));
    const population = table.getByText(m.rwsourcechange_population()).closest('tr')!;
    expect(population).toHaveTextContent(m.rwsourcechange_unknown());
    expect(population).not.toHaveAttribute('data-different');
    expect(table.getByText(m.rwsourcechange_mean()).closest('tr')).toHaveAttribute('data-different');
    await userEvent.click(canvas.getByRole('button', { name: m.source_observation_history() }));
    expect(canvas.getByRole('heading', { name: m.source_observation_history() })).toHaveFocus();
    const choice = await canvas.findByRole('button', {
      name: m.source_observation_select({ record: history.sourceRecordId, date: history.asOf }),
    });
    choice.focus();
    await userEvent.keyboard('{Enter}');
    expect(canvas.getByRole('heading', { name: m.source_observation_title() })).toHaveFocus();
    expect(canvas.getByRole('link', { name: m.rwsourcechange_return() })).toHaveAttribute(
      'href',
      `${sourcesPage.sourcesHref}&provider=bangumi&digest=${selectedDigest}`,
    );
    expect(canvas.getByRole('link', { name: m.rwsourcechange_open() })).toHaveAttribute(
      'href',
      `${sourcesPage.sourcesHref}&provider=bangumi&digest=${historyDigest}`,
    );
  },
};
export const DifferentScales: Story = {
  args: { mode: 'scales' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(await canvas.findByText(m.rwsourcechange_incompatible())).toBeVisible();
    const table = within(canvas.getByRole('table', { name: /Bangumi.*248001/ }));
    expect(table.getByText(m.rwsourcechange_scale()).closest('tr')).toHaveAttribute('data-different');
    expect(table.getByText(m.rwsourcechange_mean()).closest('tr')).not.toHaveAttribute('data-different');
  },
};
export const SparseHistoryContinues: Story = {
  args: { mode: 'sparse' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.source_observation_load_history() }));
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="source-observation-history-page"] li')).toBeVisible(),
    );
  },
};
export const ClearedZero: Story = { args: { mode: 'cleared' } };
export const ExactObservationConcealed: Story = { args: { mode: 'missing' } };
export const UnavailableReadCanRetry: Story = { args: { mode: 'retry' } };
export const ChangedSourceCanRetry: Story = { args: { mode: 'conflict' } };
export const PendingReadRetiredOnProviderReplacement: Story = { args: { mode: 'replacement' } };
