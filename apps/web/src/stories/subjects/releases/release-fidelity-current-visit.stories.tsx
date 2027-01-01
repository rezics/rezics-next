import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, within } from 'storybook/test';
import { ROOT_NAMESPACE_ID } from '@rezics/operations/paths';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { PathLanding } from '../../../paths/landing';
import { pathHref } from '../../../paths/address';
import { AppShell } from '../../../shell/shell';
import { releaseEntryHref, releaseVisitFromHash } from '../../../features/catalogue/release-fidelity/navigation';
import { ReleaseFidelityPage, type ReleaseFidelityTransport } from '../../../features/catalogue/release-fidelity/view';
import { releaseVisitExample, visitContext, visitRelease } from './release-fidelity-examples';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { candidateContext } from '../../../subject/candidates';
import { getLocale } from '../../../paraglide/runtime';
import { subjectHref } from '../../../subject/subject-href';
import { subjectVisitReturn } from '../../../features/pages/subject-visit-navigation';
import { projectBuildsHref, type ProjectReleaseData } from '../../../open-source-market/project-release-data';
import { PageStory, PatternStory } from '../../page';
import { m } from '../../../paraglide/messages.js';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';

const packageId = 'example.harbor';
const selectedBuild: ProjectReleaseData = {
  title: 'Lantern Bay',
  publisher: 'Harbor Studio',
  release: {
    packageId,
    id: '0195d177-1570-7b21-972f-32553810ba12',
    version: '1.2.0',
    compatibility: { kind: 'native-game' },
    requires: [],
    provenance: { repository: 'https://github.com/example/lantern-bay', commit: 'af17'.repeat(10), license: 'MIT' },
    artifacts: [
      {
        platform: 'win32',
        arch: 'x64',
        size: 2097152,
        sha256: 'a13f0d2c'.repeat(8),
        url: 'https://example.invalid/windows.zip',
        payload: { url: 'https://example.invalid/windows.zip.index', size: 840, sha256: 'b'.repeat(64) },
      },
      {
        platform: 'linux',
        arch: 'arm64',
        size: 1048576,
        sha256: '371fea6b'.repeat(8),
        url: 'https://example.invalid/linux.zip',
      },
    ],
  },
};
const releases = [
  { id: selectedBuild.release.id, version: selectedBuild.release.version },
  { id: '0195d177-1570-7b21-9c2f-32553810ba12', version: '1.2.0' },
  { id: 'harbor-stable', version: '1.1.0' },
];

function CurrentVisit({
  context = 'selected',
  state = 'current',
  origin = 'unavailable',
  correction = 'admitted',
}: {
  context?: 'selected' | 'global';
  state?: 'current' | 'empty' | 'concealed' | 'withheld' | 'unavailable' | 'destination-unavailable';
  correction?: 'admitted' | 'denied' | 'changed';
  origin?: 'available' | 'unavailable';
}) {
  const locale = getLocale();
  const selected = context === 'selected' ? visitContext : candidateContext;
  const { content, path } = useMemo(() => {
    const example = releaseVisitExample(selected, 'wd:Q20631656', locale, true);
    if (state === 'withheld') example.withhold();
    if (state === 'unavailable') example.unavailable();
    if (state === 'empty') example.remove();
    if (state === 'concealed') example.conceal();
    if (state === 'destination-unavailable') example.failTarget();
    let changed = correction === 'changed';
    const transport: ReleaseFidelityTransport = {
      read: example.read,
      facts: {
        read: () => {
          if (changed) {
            example.subject.revision += 1;
            changed = false;
          }
          return example.readFacts(correction !== 'denied');
        },
        propose: async () => ({ ok: false, reason: 'uncertain' }),
      },
      relation: () => ({
        read: async () => ({ ok: false, reason: 'unavailable' }),
        propose: async () => ({ ok: false, reason: 'unavailable' }),
        confirm: async () => ({ ok: false, reason: 'unavailable' }),
      }),
      review: () => ({}) as never,
    };
    const returnTo =
      origin === 'available'
        ? subjectVisitReturn(
            `${subjectHref({ id: visitRelease, label: 'Lantern Bay' }, locale).href}?${new URLSearchParams({ context: selected })}`,
            locale,
          )
        : undefined;
    return {
      path: releaseEntryHref({ id: visitRelease, label: 'Lantern Bay', locale, context: selected, via: returnTo }),
      content: (
        <ReleaseFidelityPage
          id={visitRelease}
          context={selected}
          locale={locale}
          transport={transport}
          search={async () => []}
          returnTo={returnTo}
        />
      ),
    };
  }, [locale, origin, selected, state, correction]);
  return (
    <PatternStory path={path} visitor="Signed In">
      <AppShell>{content}</AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Releases/Release Context Visit',
  id: 'pages-catalogue-release-current-visit',
  component: CurrentVisit,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof CurrentVisit>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SelectedContext: Story = {};
export const SelectedContextWithPublicOrigin: Story = { args: { origin: 'available' } };

// Use the installed route for both reads. Only Global has a published month.
function prepareCorrectionVisit() {
  const release = prepareStoryServerRequests();
  const selected = releaseVisitExample(visitContext, 'wd:Q20631656', getLocale(), true);
  delete selected.subject.statements['schema:datePublished'];
  const global = releaseVisitExample(candidateContext, 'wd:Q20631656', getLocale(), true);
  const selectedRead = selected.transport().fetch;
  const globalRead = global.transport(true).fetch;
  const previous = globalThis.fetch;
  const fetcher = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const path = '/v1/subjects/' + visitRelease;
    if (
      url.origin === storyKernelOrigin &&
      ([path, path + '/relations', path + '/links', '/v1/viewerActions'].includes(url.pathname) ||
        url.pathname.startsWith('/v1/definitions/'))
    ) {
      const request = new Request(input instanceof Request ? input.clone() : input, init);
      const context = url.searchParams.get('context');
      if (request.method === 'GET' || url.pathname === '/v1/viewerActions') {
        if (context === visitContext) return selectedRead(request);
        if (context === null || context === candidateContext) return globalRead(request);
      }
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    release();
  };
}

const releaseTitle = 'Lantern Bay · 1.2.0 · Windows · 日本語';
export const CheckInGlobal: Story = {
  name: 'Check a release date in Global and return to the selected context',
  render: () => (
    <PageStory
      visitor="Signed In"
      prepareSessionOnEntry
      accountId={catalogueContributor}
      prepareFixture={prepareCorrectionVisit}
      path={releaseEntryHref({ id: visitRelease, label: releaseTitle, locale: getLocale(), context: visitContext })}
    />
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await canvas.findByText(m.release_fidelity_date_context());
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('next') }));
    await canvas.findByRole('button', { name: visitedPageName('previous') });
    const link = await canvas.findByRole('link', {
      name: (name) => name.includes(m.release_fidelity_global_facts()) && name.includes(releaseTitle),
    });
    const url = new URL(link.getAttribute('href')!, location.origin);
    await expect(url.pathname).toContain('/subjects/' + visitRelease + '/');
    await expect(url.searchParams.get('context')).toBe(candidateContext);
    const via = new URL(url.searchParams.get('via')!, url);
    await expect(releaseVisitFromHash(via.hash)).toMatchObject({
      id: visitRelease,
      context: visitContext,
      cursor: 'later',
    });
    await userEvent.click(link);
    const back = await canvas.findByRole('link', { name: m.release_fidelity_global_return() });
    await expect(back.getAttribute('href')).toBe(url.searchParams.get('via'));
    await expect(await canvas.findByRole('link', { name: releaseTitle })).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="release-date"] time[datetime="2024-05"]')).toBeVisible();
    const correction = await canvas.findByText(m.release_fidelity_current_edit(), { selector: 'summary' });
    await expect(correction.closest('details')).not.toHaveAttribute('open');
    await expect(canvas.queryByText(m.candidate_choose_field())).toBeNull();
    await userEvent.click(correction);
    await canvas.findByText(m.candidate_choose_field());
    await userEvent.click(back);
    await canvas.findByText(m.release_fidelity_date_context());
    // A fresh return restores the same window without fabricating a previous-page stack.
    await expect(await canvas.findByRole('link', { name: 'Lantern Bay · 1.0.0 · macOS · 日本語' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.release_fidelity_restart() })).toBeEnabled();
    await expect(canvas.queryByText(m.release_fidelity_current_edit(), { selector: 'summary' })).toBeNull();
  },
};

export const GlobalDestinations: Story = { args: { context: 'global' } };
export const CorrectionDenied: Story = { args: { context: 'global', correction: 'denied' } };
export const ChangedRevision: Story = { args: { context: 'global', correction: 'changed' } };
export const EmptyStream: Story = { args: { state: 'empty' } };
export const ConcealedTargets: Story = { args: { state: 'concealed' } };
export const DestinationUnavailable: Story = { args: { state: 'destination-unavailable' } };

export const WithheldStream: Story = { args: { state: 'withheld' } };
export const UnavailableStream: Story = { args: { state: 'unavailable' } };

async function checkReleaseChoices({ canvasElement }: { canvasElement: HTMLElement }) {
  const canvas = within(canvasElement);
  const ids = releases.filter(({ version }) => version === '1.2.0').map(({ id }) => id);
  for (const id of ids) {
    const link = await canvas.findByRole('link', { name: '1.2.0 · ' + shortenIdentifier(id, ids) });
    const query = new URL(link.getAttribute('href')!, document.baseURI).searchParams;
    await expect(query.get('launcherPackage')).toBe(packageId);
    await expect(query.get('launcherRelease')).toBe(id);
  }
  await expect(canvas.getByRole('link', { name: '1.1.0' })).toBeVisible();
}

function prepareBuilds() {
  const release = prepareCorrectionVisit();
  const previous = globalThis.fetch;
  const project = {
    id: packageId,
    title: selectedBuild.title,
    publisher: selectedBuild.publisher,
    kind: 'native-game',
    subjectId: visitRelease,
    summary: '',
  };
  const fetcher = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const packages = '/v1/launcher/packages';
    const path = packages + '/' + packageId;
    if (url.origin === storyKernelOrigin && url.pathname.startsWith(packages)) {
      if (url.pathname === packages && url.searchParams.get('subjectId') === visitRelease)
        return url.searchParams.get('cursor') === 'projects'
          ? Response.json({ items: [project], nextCursor: null })
          : Response.json({ items: [], nextCursor: 'projects' });
      if (url.pathname === path) return Response.json(project);
      if (url.pathname === path + '/releases') {
        if (url.searchParams.get('cursor') === 'older')
          return Response.json({ items: [selectedBuild.release], nextCursor: null });
        const items = Array.from({ length: 25 }, (_, i) => ({
          ...selectedBuild.release,
          id: 'build-' + (26 - i),
          artifacts: [selectedBuild.release.artifacts[0]],
        }));
        return Response.json({ items, nextCursor: 'older' });
      }
      if (url.pathname === path + '/releases/' + selectedBuild.release.id) return Response.json(selectedBuild.release);
      return Response.json({ code: 'not_found' }, { status: 404 });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    release();
  };
}

function buildAddress(launcherRelease: string, target?: string) {
  return projectBuildsHref(subjectHref({ id: visitRelease, label: releaseTitle }, getLocale()), {
    launcherPackage: packageId,
    launcherRelease,
    target,
  });
}

export const UnavailableLauncherRelease: Story = {
  render: () => (
    <PageStory visitor="Signed Out" prepareFixture={prepareBuilds} path={buildAddress('withdrawn', 'Linux arm64')} />
  ),
  play: async ({ canvas }) => {
    const link = await canvas.findByRole('link', { name: selectedBuild.release.version }, { timeout: 8000 });
    await expect(canvas.getByText(m.launcher_builds_count({ matches: 1, count: 1 }))).toBeVisible();
    const address = new URL(link.getAttribute('href')!, document.baseURI);
    await expect(address.searchParams.get('launcherRelease')).toBe(selectedBuild.release.id);
    await expect(address.searchParams.get('after')).toBe('older');
    await expect(address.searchParams.get('target')).toBe('Linux arm64');
  },
};

export const SelectedLauncherRelease: Story = {
  parameters: { admitted: ['launcher_release_handoff'] },
  render: () => (
    <PageStory
      visitor="Signed In"
      prepareSessionOnEntry
      accountId={catalogueContributor}
      prepareFixture={prepareBuilds}
      path={buildAddress(selectedBuild.release.id)}
    />
  ),
};

export const GamePackages: Story = {
  play: async ({ canvas }) => {
    const link = await canvas.findByRole('link', { name: selectedBuild.title }, { timeout: 8000 });
    await expect(new URL(link.getAttribute('href')!, document.baseURI).searchParams.get('launcherPackage')).toBe(
      packageId,
    );
  },
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareFixture={prepareBuilds}
      path={projectBuildsHref(subjectHref({ id: visitRelease, label: releaseTitle }, getLocale()))}
    />
  ),
};

export const LauncherPackagePath: Story = {
  render: () => {
    const path = 'lantern-bay';
    const { title, publisher } = selectedBuild;
    return (
      <PatternStory path={pathHref(getLocale(), path)} visitor="Signed Out">
        <AppShell>
          <PathLanding
            address={{ path }}
            after={undefined}
            data={{
              viewer: null,
              kind: 'package',
              binding: {
                namespaceId: ROOT_NAMESPACE_ID,
                path,
                primary: true,
                revision: 1,
                target: { family: 'launcher-package', id: packageId },
              },
              project: { id: packageId, title, publisher, kind: 'native-game', subjectId: visitRelease, summary: '' },
              releases,
              next: null,
            }}
          />
        </AppShell>
      </PatternStory>
    );
  },
  play: checkReleaseChoices,
};
