import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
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
