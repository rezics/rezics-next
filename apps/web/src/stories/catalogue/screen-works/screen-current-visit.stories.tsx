import { useMemo, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ScreenCurrentVisitRecovery } from '../../../features/catalogue/screen-profile-session';
import { ScreenProfileReader } from '../../../features/catalogue/screen-profile-reader';
import { ScreenReadingBoundary } from '../../../features/pages/data';
import {
  screenCurrentGlobalHref,
  screenCurrentReturnHref,
  screenCurrentSourceAddress,
  type ScreenCurrentVisit,
} from '../../../features/catalogue/screen-current-visit';
import { screenProfileFixture } from '../../../kernel/fake/catalogue-screen-profile';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import definitions from '../../../kernel/recorded/definitions-release.json';
import type { Release } from '@rezics/definitions';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';

type ScreenVisitStoryState =
  | 'selected-reading'
  | 'duplicate-evidence'
  | 'unsupported-context'
  | 'selected-credit'
  | 'unavailable-selection'
  | 'classification-handoff'
  | 'recorded-success-read-recovery'
  | 'cancelled-return-focus';

const subjectId = '00000000-0000-4000-8000-000000000901';
const realmId = '00000000-0000-4000-8000-000000000902';
const editorialContext = '00000000-0000-4000-8000-000000000903';

function ScreenCurrentVisitStory({ state = 'selected-reading' }: { state?: ScreenVisitStoryState }) {
  const locale = getLocale();
  const [retried, setRetried] = useState(false);
  const fixture = useMemo(() => screenProfileFixture('partial', locale, true), [locale]);
  const reading = fixture.facts.date.publicRead;
  const release = definitions.release as Release;
  const credit = state === 'selected-credit' || state === 'unavailable-selection';
  const readOnly = state === 'unsupported-context' || credit;
  const property = credit ? 'schema:director' : 'schema:datePublished';
  if (credit) {
    const director = '00000000-0000-4000-8000-000000000905';
    reading.related = { [director]: { type: 'schema:Person', labels: { en: 'Aya Mori' } } };
    reading.subject.statements = {
      [property]: [
        {
          id: '00000000-0000-4000-8000-000000000906',
          rank: 'normal',
          property: { id: property, data_type: 'wikibase-item' },
          value: { type: 'value', content: director },
          qualifiers: [],
          references: [
            {
              hash: 'film-credits',
              parts: [
                {
                  property: { id: 'schema:url', data_type: 'url' },
                  value: { type: 'value', content: 'https://archive.example/observatory/credits' },
                },
              ],
            },
          ],
          rezics: { release: definitions.digest, revision: 1 },
        },
      ],
    };
  }
  const statements = reading.subject.statements[property] ?? [];
  const selected = statements[0];
  const duplicateId = '00000000-0000-4000-8000-000000000904';
  if (state === 'duplicate-evidence' && selected && !statements.some((statement) => statement.id === duplicateId)) {
    reading.subject.statements[property] = [...statements, { ...structuredClone(selected), id: duplicateId }];
  }
  reading.subject.id = subjectId;
  reading.subject.context = readOnly ? editorialContext : PAGE_GLOBAL_CONTEXT;
  const occurrence =
    state === 'duplicate-evidence' && selected
      ? { holder: subjectId, property, statement: duplicateId }
      : selected
        ? { holder: subjectId, property, statement: selected.id }
        : undefined;
  const visit: ScreenCurrentVisit = {
    version: 1,
    subject: subjectId,
    type: 'schema:Movie',
    context: reading.subject.context,
    realm: realmId,
    locale,
    definition: definitions.digest,
    source: `/${locale}/subjects/${subjectId}/the-observatory?realm=${realmId}`,
    ...(occurrence ? { occurrence } : {}),
  };
  const inspection = occurrence;
  const returnHref = screenCurrentReturnHref(visit);
  const globalHref = screenCurrentGlobalHref(`/${locale}/subjects/${subjectId}/the-observatory/screen`);
  const sourceAddress = screenCurrentSourceAddress(
    `/${locale}/subjects/${subjectId}/the-observatory`,
    `?realm=${realmId}`,
    '',
    locale,
    subjectId,
  );
  const currentVisit = { ...visit, ...(sourceAddress ? { source: sourceAddress } : {}) };

  return (
    <PatternStory path={`/subjects/${subjectId}/the-observatory/screen`} visitor="Signed In">
      <AppShell>
        {state === 'recorded-success-read-recovery' || (state === 'unavailable-selection' && !retried) ? (
          <ScreenCurrentVisitRecovery
            locale={locale}
            message="unavailable"
            globalHref={globalHref}
            {...(credit ? { returnHref, retry: () => setRetried(true) } : {})}
          />
        ) : (
          <div className="mx-auto w-full max-w-4xl min-w-0 space-y-6 px-4 py-8 sm:px-6">
            {state === 'classification-handoff' ? (
              <p role="status">{m.classification_create_created_identity({ label: 'Night', type: 'Concept' })}</p>
            ) : null}
            {state === 'cancelled-return-focus' ? (
              <p className="text-sm text-muted-foreground">
                Pointer or keyboard interaction cancels the pending return focus.
              </p>
            ) : null}
            <ScreenReadingBoundary>
              <ScreenProfileReader
                locale={locale}
                public={reading}
                release={release}
                currentVisit={currentVisit}
                {...(inspection ? { inspection } : {})}
                {...(readOnly ? { unsupportedCorrection: true, globalHref } : {})}
                {...(returnHref ? { returnHref } : {})}
                visitIdentity={`screen-current-visit:${state}`}
                returnNotice={
                  state === 'duplicate-evidence' &&
                  !reading.subject.statements[property]?.some((item) => item.id === occurrence?.statement)
                }
              />
            </ScreenReadingBoundary>
          </div>
        )}
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Catalogue/Screen Works/Screen Correction Visit',
  id: 'pages-catalogue-screen-correction-visit',
  component: ScreenCurrentVisitStory,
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
          'Typed Screen visit states for the selected native reading, exact duplicate-value evidence, unsupported correction Context, classification handoff coexistence, recorded success followed by read recovery, and cancelled return focus. Use locale, viewport and theme globals.',
      },
    },
  },
} satisfies Meta<typeof ScreenCurrentVisitStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SelectedReading: Story = { args: { state: 'selected-reading' } };
export const DuplicateValueEvidence: Story = { args: { state: 'duplicate-evidence' } };
export const UnsupportedCorrectionContext: Story = { args: { state: 'unsupported-context' } };
export const SelectedCredit: Story = { args: { state: 'selected-credit' } };
export const UnavailableSelection: Story = { args: { state: 'unavailable-selection' } };
export const ClassificationHandoffCoexistence: Story = { args: { state: 'classification-handoff' } };
export const RecordedSuccessReadRecovery: Story = { args: { state: 'recorded-success-read-recovery' } };
export const CancelledReturnFocus: Story = { args: { state: 'cancelled-return-focus' } };
