import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { bundledRelease } from '@rezics/definitions/bundled';
import { readConfiguredProfileCapabilities } from '../../../../library/configured-profile-controls/capabilities';
import { emptyVisitWork } from '../../../../library/configured-profile-controls/cost';
import { ConfiguredLibraryVisitView } from '../../../../library/configured-profile-controls/view';
import { libraryUnitPresentation } from '../../../../library/profiles';
import { getLocale } from '../../../../paraglide/runtime.js';
import { PatternStory, pagePaths } from '../../../page';

const subject = { id: '0192f3a0-6c1e-7b2a-9d4e-000000000010', type: 'schema:Book', label: 'The Glass House' };

function Example() {
  const [later, setLater] = useState(false);
  const locale = getLocale();
  const capabilities = readConfiguredProfileCapabilities(bundledRelease, subject.type, locale);
  if (capabilities.state !== 'ready' || !capabilities.measure)
    throw new Error('The book profile needs a manual measure');
  const measure = capabilities.measure;
  const unit = libraryUnitPresentation(bundledRelease, subject.type, measure.mode, measure.unit.id, locale);
  const unitLabel = unit?.countForms?.other ?? unit?.label?.text;
  return (
    <PatternStory visitor="Signed In" path={pagePaths['library-progress']}>
      <main className="mx-auto max-w-2xl px-4 py-6">
        <h1 className="text-xl font-semibold">{subject.label}</h1>
        <ConfiguredLibraryVisitView
          visit={{
            state: 'ready',
            identity: null,
            capabilities,
            entry: { meaning: 'absent' },
            progress: later
              ? {
                  meaning: 'recorded',
                  measure,
                  rules: capabilities.measureRules,
                  session: {
                    id: '0192f3a0-6c1e-7b2a-9d4e-000000000011',
                    state: 'active',
                    revision: 3,
                    mode: measure.mode,
                    unit: measure.unit.id,
                    ...(unitLabel ? { unitLabel } : {}),
                    amount: '24',
                    total: '360',
                    meaning: 'known',
                    canEdit: false,
                    canOpen: true,
                    recordingState: 'supported',
                  },
                }
              : { meaning: 'more', next: 'active-page-two', unit: measure.unit.id },
            copies: { items: [], next: null, addKey: '', requestedCursor: null, profile: { kinds: [] } },
            viewer: 'reader',
            csrfToken: null,
            work: emptyVisitWork(),
          }}
          subject={subject}
          release={bundledRelease}
          locale={locale}
          credential=""
          current={() => true}
          returnTo={`/${locale}/subjects/${subject.id}/the-glass-house`}
          copyListAdmitted={false}
          progressListAdmitted
          onCopyPage={() => {}}
          onProgressPage={(position) => setLater(position?.cursor === 'active-page-two')}
          onRefresh={() => setLater(false)}
        />
      </main>
    </PatternStory>
  );
}

const meta = {
  title: 'Library/Progress/Configured Progress',
  id: 'library-progress-configured-progress',
  component: Example,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Example>;
export default meta;
export const MoreActiveSessions: StoryObj<typeof meta> = {};
