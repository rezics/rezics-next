import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within, waitFor } from 'storybook/test';
import { useEffect, useMemo, useState } from 'react';
import {
  catalogueFileReaderVisit,
  type CatalogueFileReaderVisit,
} from '../../../features/catalogue/catalogue-file-reader/model';
import { CatalogueFileDetail } from '../../../features/catalogue/catalogue-file-reader/reader';
import { catalogueFileProfileFixture, catalogueFile } from '../../../kernel/fake/catalogue-file-profile';
import { AppShell } from '../../../shell/shell';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { fieldnotesFile, prepareSoftwareShowcase } from '../../../kernel/fake/software-showcase';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory, pageReady, PatternStory } from '../../page';

function CatalogueFileDetailStory({
  unsupported = false,
  longValue = false,
  empty = false,
}: {
  unsupported?: boolean;
  longValue?: boolean;
  empty?: boolean;
}) {
  const locale = getLocale();
  const fixture = useMemo(
    () => catalogueFileProfileFixture(unsupported ? 'unreleased' : 'ready', locale),
    [locale, unsupported],
  );
  const [visit, setVisit] = useState<CatalogueFileReaderVisit>();
  useEffect(() => {
    let live = true;
    void fixture.read(unsupported ? undefined : 'forward:schema:encodesCreativeWork').then((result) => {
      if (!live || !result.ok) return;
      const publicRead = structuredClone(result.public);
      if (longValue) {
        const codec = publicRead.subject.statements['rezics:codec']?.[0];
        if (codec) codec.value = { type: 'value', content: `unknown-codec-${'x'.repeat(96)}` };
      }
      if (empty) {
        publicRead.subject.statements = {};
        publicRead.subject.sourceRecords = [];
      }
      const stream = result.stream;
      const relationPages =
        stream && !empty
          ? [
              {
                property: stream.property,
                direction: stream.direction,
                rows: result.rows.map((row) => ({
                  property: stream.property,
                  subject: row.holder,
                  statement: row.statement,
                  summary: row.summary,
                  related: row.related,
                })),
                complete: result.next === null,
              },
            ]
          : [];
      setVisit(
        catalogueFileReaderVisit({
          locale,
          public: publicRead,
          release: result.release,
          digest: result.digest,
          relationPages,
        }),
      );
    });
    return () => {
      live = false;
    };
  }, [empty, fixture, locale, longValue, unsupported]);
  if (!visit) {
    return (
      <PatternStory path={`/subjects/${catalogueFile}/episode-file`} visitor="Signed Out">
        <AppShell>
          <div className="mx-auto max-w-4xl p-6" role="status">
            {m.candidate_loading()}
          </div>
        </AppShell>
      </PatternStory>
    );
  }
  return (
    <PatternStory path={`/subjects/${catalogueFile}/episode-file`} visitor="Signed Out">
      <AppShell>
        <div className="mx-auto max-w-4xl p-4 sm:p-6">
          <CatalogueFileDetail
            visit={visit}
            currentHref={`/${locale}/subjects/${catalogueFile}/episode-file`}
            recoverCurrentPage={async () => {}}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Sources/Catalogue File Details',
  tags: ['api-owner'],
  id: 'pages-subjects-catalogue-file-details',
  component: CatalogueFileDetailStory,
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Illustrative ordinary-reader states built from a bounded supplied catalogue sample. The sample establishes neither native availability nor rendered acceptance.',
      },
    },
  },
} satisfies Meta<typeof CatalogueFileDetailStory>;
export default meta;
type Story = StoryObj<typeof meta>;
const inspectByKeyboard: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const [trigger] = await canvas.findAllByRole('button', { name: m.catalogue_file_inspect_association() });
  trigger!.focus();
  await userEvent.keyboard('{Enter}');
  const heading = await canvas.findByRole('heading', { name: m.catalogue_file_inspection_title() });
  await waitFor(() => expect(heading).toHaveFocus());
  const close = canvas.getByRole('button', { name: m.catalogue_file_inspection_close() });
  close.focus();
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(trigger).toHaveFocus());
};

export const AdmittedFile: Story = {};
export const UnsupportedFileType: Story = {
  args: { unsupported: true },
};
export const LongMetadataAndKeyboardInspection: Story = {
  args: { longValue: true },
  play: inspectByKeyboard,
};
export const AdmittedEmptyPage: Story = {
  args: { empty: true },
};

export const ZipFileSize: Story = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      path={subjectHref(fieldnotesFile, getLocale()).href}
      visitor="Signed Out"
      prepareFixture={() => prepareSoftwareShowcase()}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('heading', { level: 1, name: fieldnotesFile.label });
    const size = new Intl.NumberFormat(getLocale(), { style: 'unit', unit: 'byte', unitDisplay: 'long' }).format(
      12582912,
    );
    const value = await canvas.findByText(size, { normalizer: (text) => text.trim() });
    const row = value.closest<HTMLElement>('[data-property="wdt:P3575"]')!;
    await expect(row).not.toHaveTextContent('Q8799');
    await userEvent.click(within(row).getByRole('button', { name: m.catalogue_file_inspect_assertion() }));
    const panel = await canvas.findByRole('region', { name: m.catalogue_file_inspection_title() });
    await expect(within(panel).getByText(size, { normalizer: (text) => text.trim() })).toBeVisible();
  },
};
