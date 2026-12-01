import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { CatalogInstallReview } from '../../../../../launcher/src/renderer/package-install-review';
import launcherStyles from '../../../../../launcher/src/renderer/styles.css?inline';

type ReviewApi = ComponentProps<typeof CatalogInstallReview>['api'];
type Outcome = 'ready' | 'unavailable' | 'downloading';

const release = { packageId: 'reading-companion', releaseId: '1.4.0' };
const dependency = { packageId: 'reading-tools', releaseId: '2.0.0' };
const revision = '1'.repeat(64);
const sha256 = '0'.repeat(64);

function fixtureApi(outcome: Outcome): ReviewApi {
  let publish: Parameters<ReviewApi['onPackageInstallProgress']>[0] | undefined;
  let installation: { id: string; settle: (installed: boolean) => void } | undefined;
  return {
    async previewCatalogInstall() {
      if (outcome === 'unavailable') throw new Error('The package catalogue could not be reached.');
      return {
        ...release,
        revision,
        changes: [
          {
            ...dependency,
            title: 'Reading tools',
            version: '2.0.0',
            installedVersion: '1.8.0',
            action: 'replace',
            size: 8192,
            sha256,
            requires: [],
          },
          {
            ...release,
            title: 'Reading companion',
            version: '1.4.0',
            action: 'install',
            enables: true,
            size: 4096,
            sha256,
            requires: [dependency],
          },
        ],
      };
    },
    async installReviewedCatalogPackage(ref, reviewedRevision, id) {
      if (ref.packageId !== release.packageId || ref.releaseId !== release.releaseId || reviewedRevision !== revision) {
        throw new Error('Review the current release before installing.');
      }
      if (outcome !== 'downloading') return true;
      return new Promise<boolean>((settle) => {
        installation = { id, settle };
        publish?.(id, {
          phase: 'downloading',
          title: 'Reading tools',
          position: 1,
          total: 2,
          bytes: 2048,
          totalBytes: 8192,
        });
      });
    },
    async cancelPackageInstall(id) {
      if (installation?.id !== id) return false;
      installation.settle(false);
      installation = undefined;
      return true;
    },
    onPackageInstallProgress(listener) {
      publish = listener;
      return () => {
        publish = undefined;
      };
    },
  };
}

function InstallReviewFixture({ outcome }: { outcome: Outcome }) {
  const [api] = useState(() => fixtureApi(outcome));
  const [result, setResult] = useState<'installed' | 'closed'>();
  return (
    <main className="content">
      <style>{launcherStyles}</style>
      <h1>Extensions</h1>
      <section className="section">
        <h2>Reading companion</h2>
        <div className="version-list">
          <h3>Release 1.4.0</h3>
          {result ? (
            <p role="status">{result === 'installed' ? 'Extension installed.' : 'Install review closed.'}</p>
          ) : (
            <CatalogInstallReview
              {...release}
              api={api}
              instanceId={undefined}
              locked={false}
              cancel={() => setResult('closed')}
              done={() => setResult('installed')}
            />
          )}
        </div>
      </section>
    </main>
  );
}

const meta = {
  title: 'Hosts/Launcher/Package Install Review',
  component: InstallReviewFixture,
  args: { outcome: 'ready' },
  render: ({ outcome }) => <InstallReviewFixture key={outcome} outcome={outcome} />,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Launcher package browser mounts this review before installing an extension. An in-memory DesktopApi fixture supplies a release plan, a failed catalogue read or a cancellable download. It makes no network or filesystem calls.',
      },
    },
  },
} satisfies Meta<typeof InstallReviewFixture>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChangesReady: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const changes = await canvas.findByRole('list', { name: 'Package changes' });
    await expect(within(changes).getAllByRole('listitem')).toHaveLength(2);
    await expect(changes).toHaveTextContent('1.8.0 → 2.0.0');
    await expect(canvas.getByRole('button', { name: 'Confirm install' })).toBeEnabled();
  },
};

export const CatalogueUnavailable: Story = {
  args: { outcome: 'unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent('The package catalogue could not be reached.');
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeEnabled();
    await expect(canvas.getByRole('button', { name: 'Confirm install' })).toBeDisabled();
  },
};

export const CancelDownloadWithKeyboard: Story = {
  args: { outcome: 'downloading' },
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('list', { name: 'Package changes' });
    const confirm = canvas.getByRole('button', { name: 'Confirm install' });
    confirm.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('progressbar', { name: 'Package download progress' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Cancel installation' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText('Installation cancelled. You can retry from this review.')).toBeVisible();
    await expect(confirm).toBeEnabled();
    await expect(confirm).toHaveFocus();
  },
};
