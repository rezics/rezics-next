import type { Meta, StoryObj } from '@storybook/react-vite';
import { getLocale } from '../../../paraglide/runtime';
import { subjectViewHref } from '../../../subject/subject-href';
import { softwareReleaseExample } from '../../../features/catalogue/software-releases/example';
import {
  currentSoftwareRelease,
  projectSoftwareReleaseHistory,
  softwareVersion,
  type SoftwareCurrent,
} from '../../../features/catalogue/software-releases/model';
import {
  SoftwareApplicationFacts,
  SoftwareReleaseFacts,
  SoftwareReleaseHistory,
} from '../../../features/catalogue/software-releases/view';
import { PatternStory } from '../../page';

function SoftwareReleaseStory({
  scenario = 'application',
}: {
  scenario?: 'application' | 'history' | 'historical' | 'sparse' | 'unavailable';
}) {
  const locale = getLocale();
  const example = softwareReleaseExample(locale);
  const { application, newer, older, sparse } = example;
  const app = { id: application.subject.id, label: application.subject.labels.en! };
  const historyHref = subjectViewHref(app, locale, 'releases');
  const forRelease = scenario === 'historical' || scenario === 'sparse';
  const selected = scenario === 'historical' ? older : scenario === 'sparse' ? sparse : application;
  const fields = example.fields(selected);
  const returnTo =
    subjectViewHref({ id: selected.subject.id, label: selected.subject.labels.en! }, locale, 'overview') +
    '#subject-heading';
  const currentStatement = application.subject.statements[currentSoftwareRelease]![0]!;
  const versionStatement = newer.subject.statements[softwareVersion]![0]!;
  const current: SoftwareCurrent = {
    state: 'current',
    release: { id: newer.subject.id, label: newer.subject.labels.en!, lang: 'en' },
    designation: {
      id: currentStatement.id,
      value: currentStatement.value,
      sources: [{ hash: currentStatement.references[0]!.hash, url: 'https://drift-ledger.example/stable' }],
    },
    version: { id: versionStatement.id, value: versionStatement.value, sources: [] },
  };
  const history = projectSoftwareReleaseHistory(example.history, {
    definitions: example.definitions,
    application: app.id,
    status: scenario === 'unavailable' ? 503 : 200,
  });
  return (
    <PatternStory path={`/subjects/${selected.subject.id}`} visitor="Signed Out">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-8">
        <h1 className="text-3xl font-semibold">{selected.subject.labels.en}</h1>
        {fields &&
          (forRelease ? (
            <SoftwareReleaseFacts returnTo={returnTo} fields={fields} locale={locale} />
          ) : scenario === 'application' ? (
            <SoftwareApplicationFacts
              returnTo={returnTo}
              fields={fields}
              current={current}
              historyHref={historyHref}
              locale={locale}
            />
          ) : (
            <>
              <h2 className="text-xl font-semibold">{fields.labels.history.text}</h2>
              <SoftwareReleaseHistory
                history={history}
                current={current}
                currentLabel={fields.labels.current}
                firstHref={historyHref + '?node=software-releases'}
                locale={locale}
              />
            </>
          ))}
      </main>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Software/Release History',
  id: 'pages-subjects-software-release-history',
  component: SoftwareReleaseStory,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof SoftwareReleaseStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const CurrentApplicationLicense: Story = {};
export const ReleaseHistory: Story = { args: { scenario: 'history' } };
export const HistoricalLicense: Story = { args: { scenario: 'historical' } };
export const SparseRelease: Story = { args: { scenario: 'sparse' } };
export const HistoryUnavailable: Story = { args: { scenario: 'unavailable' } };
