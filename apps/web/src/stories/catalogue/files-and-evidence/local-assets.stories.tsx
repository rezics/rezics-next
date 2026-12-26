import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { incompleteModel, localModels } from './local-models';
import { CatalogueFileCreateSession } from '../../../features/catalogue/catalogue-file-create-session';
import { CatalogueCreatePage } from '../../../features/catalogue/create-subject-layout';
import { allowedCreateAuthority } from '../../../features/catalogue/identity-intake';
import { CatalogueFileSources } from '../../../features/catalogue/catalogue-file-sources';
import { catalogueFileProfileFixture, withFileLocations } from '../../../kernel/fake/catalogue-file-profile';
import { AppShell } from '../../../shell/shell';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, PatternStory } from '../../page';

const meta = {
  title: 'Catalogue/Files and Evidence/Local assets',

  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const InspectModel: Story = {
  name: 'Inspect a local glTF lighthouse',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=model" />,
  play: ({ canvasElement }) => chooseModels(canvasElement),
};

export const CompareModels: Story = {
  ...InspectModel,
  name: 'Compare a glTF lighthouse and an OBJ sailboat',
  parameters: {
    docs: {
      description: {
        story:
          'Two original local files selected through the ordinary pickers. Orbit either model, switch views or replace the second file. On a phone, use Go to B and Go to A to switch views. Close pane B leaves the lighthouse open.',
      },
    },
  },
  play: ({ canvasElement }) => chooseModels(canvasElement, 'sailboat'),
};

export const SecondModelUnavailable: Story = {
  ...InspectModel,
  name: 'Replace an unreadable second model',
  parameters: {
    docs: {
      description: {
        story:
          'The lighthouse stays in A. Replace incomplete.gltf in B using another local model, or close B to keep working on A.',
      },
    },
  },
  play: ({ canvasElement }) => chooseModels(canvasElement, 'incomplete'),
};

async function chooseModels(canvasElement: HTMLElement, next?: 'sailboat' | 'incomplete') {
  const page = within(canvasElement);
  const [lighthouse, sailboat] = localModels();
  const first = await page.findByLabelText(m.asset_tool_file(), {}, { timeout: 15_000 });
  await userEvent.upload(first, lighthouse);
  if (!next) return;
  await userEvent.click(await page.findByRole('button', { name: m.asset_tool_compare() }));
  const second = within(await page.findByRole('region', { name: m.asset_tool_model() + ' B' }));
  await userEvent.upload(
    second.getByLabelText(m.asset_tool_file()),
    next === 'sailboat' ? sailboat : incompleteModel(),
  );
}

export const CompareImages: Story = {
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=image" />,
};

function FileLocations() {
  const locale = getLocale();
  const { subject, release } = useMemo(() => {
    const fixture = catalogueFileProfileFixture('ready', locale);
    return { subject: withFileLocations(fixture.publicRead).subject, release: fixture.release };
  }, [locale]);
  return (
    <PatternStory path={`/subjects/${subject.id}/lantern`} visitor="Signed Out">
      <AppShell>
        <div className="mx-auto max-w-3xl p-4 sm:p-8">
          <CatalogueFileSources subject={subject} definitions={release} locale={locale} />
        </div>
      </AppShell>
    </PatternStory>
  );
}

export const CompareLocalFile: Story = { render: () => <FileLocations /> };

function FileDraft() {
  const locale = getLocale();
  const initial = useMemo(() => {
    const { release, digest } = catalogueFileProfileFixture('ready', locale);
    return { ok: true as const, release, digest };
  }, [locale]);
  return (
    <PatternStory path="/catalogue/file" visitor="Signed In">
      <AppShell>
        <CatalogueCreatePage locale={locale}>
          <CatalogueFileCreateSession
            locale={locale}
            initial={initial}
            transport={{
              eligibility: async () => allowedCreateAuthority,
              submit: async () => ({ ok: false, reason: 'unavailable' }),
              read: async () => ({ state: 'unavailable' }),
            }}
          />
        </CatalogueCreatePage>
      </AppShell>
    </PatternStory>
  );
}

export const FileCreationUnavailable: Story = { render: () => <FileDraft /> };
