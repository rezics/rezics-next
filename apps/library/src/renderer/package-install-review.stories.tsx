import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { CatalogInstallReview } from './package-install-review';

type ReviewApi = ComponentProps<typeof CatalogInstallReview>['api'];
type Outcome = 'ready' | 'unavailable' | 'downloading' | 'failed';

const release = { packageId: 'reading-companion', releaseId: '1.4.0' };
const dependency = { packageId: 'reading-tools', releaseId: '2.0.0' };
const revision = '1'.repeat(64);
const sha256 = '36ae'.repeat(16);

function fixtureApi(outcome: Outcome): ReviewApi {
  let first = true;
  let publish: Parameters<ReviewApi['onPackageInstallProgress']>[0] | undefined;
  let installation: { id: string; settle: (installed: boolean) => void } | undefined;
  return {
    async previewCatalogInstall(_, instanceId) {
      if (outcome === 'unavailable' && first) {
        first = false;
        throw new Error('The package catalogue could not be reached.');
      }
      return {
        ...release,
        ...(instanceId && { instanceId }),
        revision,
        changes: [
          {
            ...dependency,
            title: outcome === 'failed' ? 'Reading tools for translated books and signed journals' : 'Reading tools',
            version: '2.0.0',
            ...(outcome !== 'failed' && { installedVersion: '1.8.0', enables: true as const }),
            action: 'replace',
            size: 8192,
            sha256: '29fc'.repeat(16),
            sourceOrigins: ['https://downloads.example.org'],
            requires: [],
          },
          {
            ...release,
            title: 'Reading companion',
            version: '1.4.0',
            action: 'install',
            size: 4096,
            sha256,
            sourceOrigins: ['https://downloads.example.org'],
            requires: [dependency],
          },
        ],
      };
    },
    async installReviewedCatalogPackage(ref, reviewedRevision, id) {
      if (ref.packageId !== release.packageId || ref.releaseId !== release.releaseId || reviewedRevision !== revision) {
        throw new Error('Review the current release before installing.');
      }
      if (outcome === 'failed' && first) {
        first = false;
        throw new Error('The download did not match the reviewed SHA-256. Review the releases again.');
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
  const mod = outcome === 'failed';
  return (
    <main className="content">
      <h1>{mod ? 'Minecraft mods' : 'Extensions'}</h1>
      <section className="section">
        <h2>Reading companion</h2>
        <div className="version-list">
          <h3>Release 1.4.0</h3>
          {result ? (
            <p role="status">{result === 'installed' ? 'Package installed.' : 'Install review closed.'}</p>
          ) : (
            <CatalogInstallReview
              {...release}
              api={api}
              instanceId={mod ? 'mc-forest-02' : undefined}
              target={mod ? 'Forest · Minecraft 1.21.1 · Fabric' : undefined}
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
  title: 'Packages/Install Review',
  id: 'hosts-launcher-package-install-review',
  component: InstallReviewFixture,
  args: { outcome: 'ready' },
  render: ({ outcome }) => <InstallReviewFixture key={outcome} outcome={outcome} />,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Launcher package browser mounts this review before installing an Overlay panel. An in-memory DesktopApi fixture supplies a release plan, a failed catalogue read, a failed mod verification or a cancellable download. It makes no network or filesystem calls.',
      },
    },
  },
} satisfies Meta<typeof InstallReviewFixture>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChangesReady: Story = {
  name: 'Review package updates',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    const changes = await canvas.findByRole('list', { name: 'Package changes' });
    await expect(within(changes).getAllByRole('listitem')).toHaveLength(2);
    const required = within(changes).getByText('Required panel').closest('li');
    await expect(required).toHaveTextContent('Reading tools');
    await expect(required).toHaveTextContent('Replace 1.8.0 with 2.0.0 and enable it');
    await expect(canvas.getByRole('button', { name: 'Confirm install' })).toBeEnabled();
  },
};

export const CatalogueUnavailable: Story = {
  name: 'Retry the package catalogue',
  args: { outcome: 'unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await expect(await canvas.findByRole('alert')).toHaveTextContent('The package catalogue could not be reached.');
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeEnabled();
    await expect(canvas.getByRole('button', { name: 'Confirm install' })).toBeDisabled();
  },
};

export const FailedModInstall: Story = {
  name: 'Review the instance after a failed mod download',
  args: { outcome: 'failed' },
};

export const CancelDownloadWithKeyboard: Story = {
  args: { outcome: 'downloading' },
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await canvas.findByRole('list', { name: 'Package changes' });
    const confirm = canvas.getByRole('button', { name: 'Confirm install' });
    confirm.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('progressbar', { name: 'Package download progress' })).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('button', { name: 'Cancel installation' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText('Installation cancelled. You can retry from this review.')).toBeVisible();
    await expect(confirm).toBeEnabled();
    await expect(confirm).toHaveFocus();
  },
};
