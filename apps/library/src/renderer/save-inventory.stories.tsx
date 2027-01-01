import type { PrivateFileSnapshot } from '@rezics/client';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ProfileRecovery } from './save-inventory';

function backup(n: number, overrides: Partial<PrivateFileSnapshot> = {}): PrivateFileSnapshot {
  return {
    snapshotId: '018943aa-0' + n + 'ef-4abc-9abc-0123456789ad',
    profileId: '018945ff-0' + n + 'ef-4abc-9abc-0123456789ad',
    kind: 'local-save',
    worldId: null,
    parentId: null,
    savedAt: '2026-01-01T00:00:00.000Z',
    sourceDevice: '123456789abc',
    nativeScope: null,
    gameVersion: null,
    bytes: 68972,
    sha256: String(n).repeat(64),
    nextChunk: 1,
    generation: 3,
    createdAt: '2026-02-12T12:00:00Z',
    state: 'complete',
    ...overrides,
  };
}

function Recovery({ linked }: { linked: boolean }) {
  const [preview, setPreview] = useState('');
  const snapshots = [
    backup(1),
    backup(2),
    backup(3, { state: 'uploading' }),
    backup(4, { kind: 'vn-save' }),
    backup(5),
    backup(6, { nativeScope: 'b'.repeat(64) }),
  ];
  return (
    <div className="mx-auto grid max-w-xl gap-3 p-4">
      <h2>Harbor Pilot · Game profiles</h2>
      <ProfileRecovery
        inspect={async () => ({ snapshots })}
        instance={{ id: 'harbor', name: 'Harbor Pilot', kind: 'local' }}
        index={{
          profiles: [],
          collections: [],
          loaders: [],
          links: [
            { instanceId: 'orchard', profileId: backup(5).profileId },
            ...(linked ? [{ instanceId: 'harbor', profileId: backup(2).profileId }] : []),
          ],
        }}
        review={(input) => {
          if (input.kind === 'profile')
            setPreview(
              'Reviewing ' +
                input.draft?.label +
                ' from backup ' +
                (snapshots.findIndex((row) => row.profileId === input.id) + 1),
            );
        }}
      />
      {preview && <p role="status">{preview}</p>}
    </div>
  );
}

const meta = { title: 'Library/Backup Recovery', component: Recovery, args: { linked: false } } satisfies Meta<
  typeof Recovery
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const MissingProfile: Story = {};
export const SurvivingLink: Story = { args: { linked: true } };
