import { expect, test } from 'bun:test';
import { createKernelClient, type SubjectRead } from '@rezics/client';
import {
  planReads,
  platformRegistry,
  resolveCatalogueSubjectView,
  type PresentationProfile,
} from '@rezics/composition';
import profile from '@rezics/composition/profiles/platform.json' with { type: 'json' };
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { gameRequirementsExample } from '../src/stories/subjects/games/system-requirements-examples';
import { softwareReleaseExample } from '../src/stories/subjects/software/software-release-example';
import { readSoftwareCurrentRelease } from '../src/features/catalogue/software-releases/model';
import type { SubjectPageData } from '../src/features/pages/page-model';
import { subjectPageMessages } from '../src/features/pages/route-support';
import { SubjectViewPage as SubjectViewPageContent } from '../src/features/pages/subject-frame';
import { SubjectPage as SubjectPageContent } from '../src/features/pages/subject';
import { subjectTabs } from '../src/features/pages/views';
import { subjectViewHref } from '../src/subject/subject-href';
import { withPageVisitHost } from './helpers/subject-render';

const SubjectViewPage = withPageVisitHost(SubjectViewPageContent);
const SubjectPage = withPageVisitHost(SubjectPageContent);

type View = 'gallery' | 'requirements' | 'releases';

function page(body: SubjectRead, view: View | 'overview', links?: unknown): SubjectPageData {
  const { id, type } = body.subject;
  const { resolved, views } = resolveCatalogueSubjectView(profile as PresentationProfile, bundledRelease, type, view)!;
  const plan = planReads(platformRegistry, resolved.document, { subject: id });
  return {
    subject: id,
    profile: 'fixture',
    document: resolved.document,
    template: { scope: resolved.scope, key: resolved.key },
    views,
    catalogue: { type, state: 'released', digest: bundledDigest, definitions: bundledRelease },
    reads: Object.fromEntries(
      Object.entries(plan.reads).map(([key, read]) => [
        key,
        { status: 200, body: read.kind === 'subject' ? body : links },
      ]),
    ),
  };
}

function markup(page: SubjectPageData, href: string, view: View) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <SubjectViewPage
        page={page}
        currentHref={href}
        frame={null}
        label={view}
        locale="en"
        view={view}
        messages={subjectPageMessages('en')}
        renderJsonLd={false}
      />
    </QueryClientProvider>,
  );
}

test('the server-rendered Gallery opens the exact video before any delivery is available', () => {
  const { work } = gameRequirementsExample();
  const video = 'rezics:galleryVideo';
  const id = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
  work.related[id] = { type: 'rezics:VideoWork', labels: { en: 'Launch trailer' } };
  work.subject.statements[video] = [
    {
      id: '7d4360c6-45a1-4811-959a-7b634386a0e5',
      property: { id: video, data_type: 'wikibase-item' },
      value: { type: 'value', content: id },
      rank: 'normal',
      qualifiers: [],
      references: [],
      rezics: { release: bundledDigest },
    },
  ] as SubjectRead['subject']['statements'][string];
  expect(subjectTabs(page(work, 'overview')).some(({ view }) => view === 'gallery')).toBeTrue();
  const current = subjectViewHref({ id: work.subject.id, label: work.subject.labels.en! }, 'en', 'gallery');
  const html = markup(page(work, 'gallery'), current, 'gallery');
  expect(html).toContain('data-slot="gallery"');
  expect(html).toContain('/en/subjects/' + id + '/launch-trailer?via=');
  expect(html).toContain(encodeURIComponent(current + '#media-7d4360c6-45a1-4811-959a-7b634386a0e5'));
  expect(html).not.toContain('<iframe');
});

test('requirements uses the current composition window and links to the exact release requirements', () => {
  const { work, exact, body } = gameRequirementsExample();
  const current = subjectViewHref({ id: work.subject.id, label: work.subject.labels.en! }, 'en', 'requirements');
  const works = markup(page(work, 'requirements', body), current, 'requirements');
  const release = body.links.find((row) => row.subject === exact.subject.id)!.summary!;
  const destination = subjectViewHref({ id: release.id, label: release.label!.value }, 'en', 'requirements');
  expect(works).toContain(`${destination}?via=`);
  expect(works).toContain('Harbour standalone release');
  const exactRequirements = markup(page(exact, 'requirements'), destination, 'requirements');
  expect(exactRequirements).toContain('data-slot="game-release-requirements"');
  expect(exactRequirements).toContain('8 GiB');
});

test('software history keeps its opaque cursor on the current Subject view and its admitted relation node', () => {
  const { application, history } = softwareReleaseExample();
  const current = subjectViewHref({ id: application.subject.id, label: 'Drift Ledger' }, 'en', 'releases');
  const html = markup(page(application, 'releases', { ...history, next: 'fixture-next' }), current, 'releases');
  expect(html).toContain('data-slot="software-release-history"');
  expect(html).toContain('Drift Ledger Tidepool');
  expect(html).toContain(`${current}?node=software-releases&amp;cursor=fixture-next`);
});

function render(current: SubjectPageData) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <SubjectPage page={current} locale="en" messages={subjectPageMessages('en')} renderJsonLd={false} />
    </QueryClientProvider>,
  );
}

test('the overview shows the public benchmark method and scopes results to an exact release', () => {
  const { sparse } = softwareReleaseExample();
  const benchmark: SubjectRead = {
    ...sparse,
    subject: {
      ...sparse.subject,
      type: 'rezics:Benchmark',
      labels: { en: 'Harbor latency' },
      statements: {
        'rezics:benchmarkMethod': [
          {
            id: '7d4360c6-45a1-4811-959a-7b634386a0e5',
            property: { id: 'rezics:benchmarkMethod', data_type: 'monolingualtext' },
            value: { type: 'value', content: { language: 'en', text: 'Read a block after each cache reset.' } },
            rank: 'normal',
            qualifiers: [],
            references: [],
            rezics: { release: bundledDigest, revision: 1 },
          },
        ],
      },
    },
  };
  const overview = render(page(benchmark, 'overview'));
  expect(overview).toContain('Read a block after each cache reset.');
  expect(overview).toContain(`href="/en/benchmarks?subjectId=${benchmark.subject.id}"`);
  const model = (type: string) =>
    render(page({ ...sparse, subject: { ...sparse.subject, type, labels: { en: 'Drift' } } }, 'overview'));
  expect(model('rezics:AIModelRelease')).toContain(`href="/en/benchmarks?releaseId=${sparse.subject.id}"`);
  expect(model('rezics:AIModel')).not.toContain('/benchmarks?');
});

test('the application Overview and an exact old release render each owner’s own cited license', async () => {
  const { application, older, newer } = softwareReleaseExample();
  const client = createKernelClient('https://kernel.example', {
    fetch: (async () => Response.json(newer)) as typeof fetch,
  });
  const app = page(application, 'overview');
  app.softwareCurrent = await readSoftwareCurrentRelease(client, application, bundledRelease, 'en');
  const overview = render(app);
  expect(overview).toContain('data-slot="software-application-facts"');
  expect(overview).toContain('/drift-ledger/releases');
  expect(overview).toContain('Drift Ledger Estuary');
  expect(overview).toContain('Apache-2.0');
  const release = render(page(older, 'overview'));
  expect(release).toContain('data-slot="software-release-facts"');
  expect(release).toContain('2025.11-stable');
  expect(release).toContain('MIT');
  expect(release).not.toContain('Apache-2.0');
});
