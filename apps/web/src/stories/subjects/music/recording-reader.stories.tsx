import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { pickText } from '@rezics/composition';
import { RecordingOverview } from '../../../features/catalogue/recording-reader/overview';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { artistId } from '../../../kernel/fake/catalogue-album-profile';
import { PatternStory } from '../../page';
import { recordingFixture, recordingId } from './recording-fixture';

function RecordingReaderStory({ admitted = true }: { admitted?: boolean }) {
  const locale = getLocale();
  const { publicRead, loadRelease, path, returnTo } = useMemo(() => {
    const fixture = recordingFixture(locale, admitted);
    if (admitted) {
      const credits = fixture.publicRead.subject.statements['schema:contributor']!;
      const second = structuredClone(credits[0]!);
      second.id = '123e4567-e89b-42d3-a456-426614174001';
      const position = second.qualifiers.find((part) => part.property.id === 'schema:position');
      if (!position) throw new Error('The second credit needs its own position');
      position.value = { type: 'value', content: '2' };
      credits.push(second);
    }
    return fixture;
  }, [admitted, locale]);
  const title = pickText(publicRead.subject.labels, locale);
  return (
    <PatternStory path={path} visitor="Signed Out">
      <AppShell>
        <div className="min-w-0 space-y-5">
          <header className="space-y-2">
            <a className="inline-flex min-h-11 items-center text-sm underline underline-offset-4" href={returnTo}>
              {m.recording_reader_return({}, { locale: locale as never })}
            </a>
            <h1
              lang={title.lang ?? undefined}
              className="text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]"
            >
              {title.text}
            </h1>
          </header>
          <RecordingOverview
            public={publicRead}
            locale={locale}
            returnTo={returnTo}
            currentHref={`/${locale}${path}`}
            bounds={[{ property: 'schema:contributor', loaded: 2, next: 'example-cursor', complete: false }]}
            loadRelease={loadRelease}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Music/Recording Details',
  id: 'pages-catalogue-recording-details',
  component: RecordingReaderStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Recording overview reads the exact bundled definition release through the fixture client. Two credits share a performer. The unsupported example supplies a separate release without MusicRecording.',
      },
    },
  },
} satisfies Meta<typeof RecordingReaderStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function verifyTargets(container: HTMLElement) {
  for (const control of container.querySelectorAll('a, button'))
    await expect(control.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
}

async function inspectQualifiedFact({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const main = await canvas.findByRole('main');
  const reader = within(main);
  const performers = await reader.findAllByRole('link', { name: 'Performer' });
  await expect(performers).toHaveLength(2);
  const credit = performers[0]!.closest<HTMLElement>('[data-recording-statement]');
  if (!credit) throw new Error('The performer must belong to the admitted credit');
  await expect(credit).toHaveTextContent(m.subject_credit_named());
  await expect(credit).toHaveTextContent(m.subject_credit_role());
  await expect(credit).toHaveTextContent(m.subject_credit_order());
  const rows = [...main.querySelectorAll<HTMLElement>('[data-recording-statement]')];
  await expect(rows).toHaveLength(4);
  const date = main.querySelector('time[datetime="2024"]');
  await expect(date).toBeVisible();
  const origin = reader.getByRole('link', { name: m.recording_reader_return() }).getAttribute('href');
  const inspect = within(credit).getByRole('button', { name: m.recording_reader_inspect() });
  inspect.focus();
  await userEvent.keyboard('{Enter}');
  const panel = await reader.findByRole('region', { name: m.recording_reader_fact_inspection() });
  await expect(within(panel).getByRole('heading', { name: m.recording_reader_fact_inspection() })).toBeVisible();
  await expect(document.activeElement).toBe(inspect);
  await expect(panel).toHaveTextContent('Performer');
  await expect(panel).toHaveTextContent('The Harbour Ensemble');
  await userEvent.tab();
  await expect(document.activeElement).toBe(
    within(panel).getByRole('button', { name: m.recording_reader_close_inspection() }),
  );
  await userEvent.keyboard('{Escape}');
  await expect(document.activeElement).toBe(inspect);
  await expect(panel).not.toBeInTheDocument();

  const statements = new Set<string>();
  for (const row of rows) {
    const opener = within(row).getByRole('button', { name: m.recording_reader_inspect() });
    opener.scrollIntoView({ block: 'center', behavior: 'instant' });
    const scroll = window.scrollY;
    await userEvent.click(opener);
    const detail = reader.getByRole('region', { name: m.recording_reader_fact_inspection() });
    await expect(opener.nextElementSibling).toBe(detail);
    await expect(document.activeElement).toBe(opener);
    await expect(window.scrollY).toBe(scroll);
    await expect(reader.getAllByRole('region', { name: m.recording_reader_fact_inspection() })).toHaveLength(1);
    const source = new URL(within(detail).getByRole<HTMLAnchorElement>('link', { name: m.value_why() }).href);
    const statement = row.dataset.recordingStatement!;
    statements.add(statement);
    await expect(source.pathname).toContain(`/subjects/${recordingId}/`);
    await expect(source.pathname).toMatch(/\/value$/);
    await expect(source.searchParams.get('statement')).toBe(statement);
    const via = source.searchParams.get('via');
    if (!via) throw new Error('A value explanation must return to its recording statement');
    const back = new URL(via, window.location.origin);
    await expect(back.hash).toBe(`#recording-statement-${statement}`);
    await expect(back.searchParams.get('via')).toBe(origin);
    if (row.contains(date)) {
      await expect(source.searchParams.get('property')).toBe('schema:datePublished');
      await expect(detail).toHaveTextContent(date!.getAttribute('title')!);
    }
    if (source.searchParams.get('property') === 'schema:contributor') {
      const artist = within(detail).getByRole<HTMLAnchorElement>('link', { name: /The Harbour Ensemble/ });
      await expect(artist.pathname).toContain(`/subjects/${artistId}/`);
      await expect(new URL(artist.href).searchParams.get('via')).toBe(via);
    }
    await verifyTargets(detail);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
    await userEvent.click(within(detail).getByRole('button', { name: m.recording_reader_close_inspection() }));
    await expect(document.activeElement).toBe(opener);
    await expect(detail).not.toBeInTheDocument();
  }
  await expect(statements.size).toBe(rows.length);
  const relations = reader.getByRole<HTMLAnchorElement>('link', { name: m.subject_relations() });
  await expect(relations.pathname).toMatch(/\/relations$/);
  await expect(new URL(relations.href).searchParams.get('via')).toContain(`/subjects/${recordingId}/`);
  await verifyTargets(main);
  await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
}

export const AdmittedExample: Story = {
  args: { admitted: true },
  play: inspectQualifiedFact,
};
export const CurrentReleaseUnsupported: Story = {
  args: { admitted: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.recording_reader_unsupported());
    await expect(canvas.queryByRole('button', { name: m.recording_reader_inspect() })).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.value_why() })).toBeNull();
    await expect(canvas.getByRole('link', { name: m.subject_details() })).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.subject_relations() })).toBeVisible();
  },
};
