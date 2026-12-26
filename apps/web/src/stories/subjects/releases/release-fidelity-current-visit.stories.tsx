import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, within } from 'storybook/test';
import { ROOT_NAMESPACE_ID } from '@rezics/operations/paths';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { PathLanding } from '../../../paths/landing';
import { pathHref } from '../../../paths/address';
import { AppShell } from '../../../shell/shell';
import { releaseEntryHref } from '../../../features/catalogue/release-fidelity/navigation';
import { ReleaseFidelityPage, type ReleaseFidelityTransport } from '../../../features/catalogue/release-fidelity/view';
import { releaseVisitExample, visitContext, visitRelease } from '../../../features/catalogue/release-fidelity/examples';
import { candidateContext } from '../../../subject/candidates';
import { getLocale } from '../../../paraglide/runtime';
import { subjectHref } from '../../../subject/subject-href';
import { subjectVisitReturn } from '../../../features/pages/subject-visit-navigation';
import { ProjectRelease } from '../../../open-source-market/project-release';
import { projectReleaseHref, type ProjectReleaseData } from '../../../open-source-market/project-release-data';
import { PatternStory } from '../../page';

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
  launcher,
  correction = 'admitted',
}: {
  context?: 'selected' | 'global';
  state?: 'current' | 'empty' | 'concealed' | 'withheld' | 'unavailable' | 'destination-unavailable';
  launcher?: 'unavailable' | 'selected';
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
          acquisition={
            launcher && selected === candidateContext ? (
              <ProjectRelease
                context={{ subjectId: visitRelease, subjectType: 'wd:Q20631656', locale }}
                data={launcher === 'selected' ? selectedBuild : undefined}
                alternatives={
                  launcher === 'selected'
                    ? []
                    : releases.map(({ id, version }) => ({
                        id,
                        version,
                        href: projectReleaseHref(
                          subjectHref({ id: visitRelease, label: 'Lantern Bay · 1.2.0 · Windows · 日本語' }, locale),
                          { packageId, releaseId: id },
                          new URLSearchParams({ context: selected }).toString(),
                        ),
                      }))
                }
              />
            ) : undefined
          }
        />
      ),
    };
  }, [launcher, locale, origin, selected, state, correction]);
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

export const UnavailableLauncherRelease: Story = {
  args: { context: 'global', launcher: 'unavailable' },
  play: checkReleaseChoices,
};

export const SelectedLauncherRelease: Story = { args: { context: 'global', launcher: 'selected' } };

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
