import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { fromMarkdown } from '@rezics/document';
import type { SubjectRead } from '@rezics/client';
import { PageData, dataComponents } from '../../../features/pages/data';
import { CompositionRender } from '../../../features/pages/render';
import { pageDefinitions } from '../../../features/pages/layout';
import { sessionQuery } from '../../../session/query';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import recordedSubject from '../../../kernel/recorded/subject.json';

const composition = {
  root: { props: {} },
  content: [{ type: 'Summary', props: { id: 'about' } }],
} satisfies CompositionDocument;
// Split a combined character across marks at the excerpt boundary.
const prefix =
  'When the last ferry of the summer leaves, Nao takes a job at the chart library above the harbour. A retired cartographer has left her two maps of the same village. On the first, a narrow road leads to the shore. On the second, it stops at the school gate. Nao walks the route at low tide, tracing the old stones until they disappear beneath the water. On the back of the map, someone has written the name of a small caf';
const ending = '最後の渡し船。 A blue lamp is still burning in the window.';

/** Finite document variants on a recorded Subject DTO; these stories do not establish native disclosure. */
function suppliedAbout(paragraphs: boolean, spoiler: boolean) {
  const body = structuredClone(recordedSubject) as unknown as SubjectRead;
  const statement = structuredClone(body.subject.statements['schema:abstract']![0]!);
  const snapshot = structuredClone(
    fromMarkdown(
      `${paragraphs ? 'The harbour café opens before sunrise. 👩🏽‍🚀' : `${prefix}é 👩🏽‍🚀`}\n\nThe sign on the door reads שלום.\n\n${ending}\n\n[Field notes](https://example.test/notes) explain >!who drew the second map!<.`,
      'text',
    ),
  );
  if (!paragraphs) {
    snapshot.doc.content![0]!.content = [
      { type: 'text', text: `${prefix}e` },
      { type: 'text', text: '\u0301 👩🏽‍🚀', marks: [{ type: 'bold' }] },
    ];
  }
  const documentId = '0193f000-0000-7000-8000-000000007894';
  const digest = 'c'.repeat(64);
  statement.value = { type: 'value', content: { language: 'en', document: documentId, digest } };
  body.documents = {
    [statement.id]: {
      id: documentId,
      subjectId: body.subject.id,
      candidateId: statement.id,
      revision: 1,
      digest,
      language: 'en',
      source: {
        source: 'unicode-reading',
        external_id: 'notes',
        record_revision: '1',
        digest,
        converter_revision: '1',
        field_group: 'summary',
        references: [],
      },
      rights: { license: 'CC0-1.0', obligations: [], attribution: 'REZICS reading example' },
      availability: 'available',
      body: snapshot,
    },
  };
  statement.qualifiers = spoiler
    ? [
        {
          property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
          value: { type: 'value', content: { amount: '+1', unit: '1' } },
        },
      ]
    : [];
  body.subject.statements = { 'schema:abstract': [statement] };
  body.subject.descriptions = {};
  return body;
}

function AboutReading({ paragraphs = false, spoiler = false }: { paragraphs?: boolean; spoiler?: boolean }) {
  const locale = getLocale();
  const [body] = useState(() => suppliedAbout(paragraphs, spoiler));
  const [client] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
    return client;
  });
  useEffect(() => () => client.clear(), [client]);
  const plan = planReads(platformRegistry, composition, { subject: body.subject.id });
  const reads = Object.fromEntries(Object.keys(plan.reads).map((key) => [key, { status: 200, body }]));
  return (
    <QueryClientProvider client={client}>
      <main lang={locale} className="mx-auto max-w-3xl p-4">
        <h1 className="mb-6 text-2xl font-semibold" lang="en">
          The Two Maps
        </h1>
        <PageData
          locale={locale}
          subject={body.subject.id}
          readingView="overview"
          document={composition}
          reads={reads}
          reader={{ spoilerLevel: 0, suitability: 'blur' }}
          messages={{
            unknown: m.subject_value_unknown(),
            none: m.subject_value_none(),
            unlabelled: m.subject_value_unlabelled(),
            sources: m.subject_sources(),
            details: m.subject_details(),
            aliases: '',
            search: '',
            spoilerShow: m.subject_spoiler_show(),
            documentSpoiler: m.thread_reveal_spoiler(),
          }}
        >
          <CompositionRender document={composition} definitions={pageDefinitions} components={dataComponents} />
        </PageData>
      </main>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Subjects/Reading Patterns/Multilingual introductions',
  id: 'pages-subjects-about-unicode-reading',
  component: AboutReading,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof AboutReading>;
export default meta;
type Story = StoryObj<typeof meta>;

export const UnicodeDocument: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const intro = await canvas.findByText(/small caf…$/);
    await expect(intro).toHaveTextContent('small caf…');
    const toggle = canvasElement.querySelector('summary')!;
    await expect(intro).toBeVisible();
    await userEvent.click(toggle);
    await expect(canvasElement.textContent?.normalize()).toContain('small café 👩🏽‍🚀');
    await expect(canvas.getByText(ending)).toBeVisible();
    await userEvent.click(toggle);
    await expect(intro).toBeVisible();
    await expect(canvas.getByText(ending)).not.toBeVisible();
  },
};

export const TwoParagraphExcerpt: Story = { args: { paragraphs: true } };

export const SpoilerDocument: Story = { args: { spoiler: true } };
