import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import type { PrivateFileSnapshot } from '@rezics/client';
import { Input } from '@rezics/ui/shadcn/input';
import type { ProfileIndex, ProfileSelection } from '../shared/profiles-cloud';
import { useGameText } from './game-text';
import { trashProjection, privateSaveKind } from '../shared/saves-cloud';
import { Identifier } from './identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useState } from 'react';
import { saveKindNames } from '../shared/saves-cloud';
import { Failure, Pending, useAction, useRemote } from './actions';
import type { CloudProps } from './cloud-props';
import { SaveUsageLine, trashForecast } from './saves';
import { ConfirmAction } from './confirm-action';

function summary(row: PrivateFileSnapshot) {
  return [
    saveKindNames[row.kind],
    'Backup made ' + new Date(row.savedAt).toLocaleString(),
    'Upload started ' + new Date(row.createdAt).toLocaleString(),
    'Device ' + row.sourceDevice,
    row.gameVersion ? 'Game ' + row.gameVersion : 'Version unknown',
    'Generation ' + row.generation,
    row.state,
    row.bytes.toLocaleString() + ' bytes',
  ];
}

function backupPeers(rows: PrivateFileSnapshot[]) {
  return identityPeers(rows, (row) => row.snapshotId, summary);
}

function Backup({ row, peers }: { row: PrivateFileSnapshot; peers: readonly string[] | undefined }) {
  const [kind, time, ...meta] = summary(row);
  return (
    <>
      <strong>
        {kind} · {time} {peers && <Identifier value={row.snapshotId} peers={peers} label="Backup" />}
      </strong>
      <span className="muted">{meta.join(' · ')}</span>
      <NativeDisclosure label="Verify backup">
        <div className="mt-2 grid gap-1 text-sm">
          <p>
            Profile <Identifier value={row.profileId} full label="Profile" />
          </p>
          <p>
            Backup <Identifier value={row.snapshotId} full label="Backup" />
          </p>
          {row.worldId && (
            <p>
              World <Identifier value={row.worldId} full label="World" />
            </p>
          )}
          <p>
            SHA-256 <Identifier value={row.sha256} full label="SHA-256" />
          </p>
        </div>
      </NativeDisclosure>
    </>
  );
}

export function ProfileRecovery({
  inspect,
  instance,
  index,
  review,
}: {
  inspect(): Promise<{ snapshots: PrivateFileSnapshot[] }>;
  instance: NonNullable<CloudProps['instance']>;
  index: ProfileIndex;
  review(input: ProfileSelection): void;
}) {
  const [open, setOpen] = useState(false);
  const inventory = useRemote(
    useCallback(async () => {
      if (!open) return;
      const { snapshots } = await inspect();
      return snapshots.toSorted((a, b) => b.savedAt.localeCompare(a.savedAt));
    }, [inspect, open]),
  );
  const backups = inventory.error || inventory.pending ? undefined : inventory.data;
  const [query, setQuery] = useState('');
  const [selected, select] = useState('');
  const [name, setName] = useState(instance.name.slice(0, 80));
  const [edition, setEdition] = useState('');
  const [patch, setPatch] = useState('');
  const linked = index.links.find((row) => row.instanceId === instance.id)?.profileId;
  const reserved = new Set([
    ...index.profiles.map((row) => row.id),
    ...index.links.filter((row) => row.instanceId !== instance.id).map((row) => row.profileId),
  ]);
  const kind = privateSaveKind(instance);
  const eligible = backups?.filter(
    (row) =>
      row.kind === kind &&
      row.nativeScope === (index.nativeScope ?? null) &&
      !reserved.has(row.profileId) &&
      (!linked || linked === row.profileId),
  );
  const needle = query.trim().toLowerCase();
  const matches =
    eligible?.filter((row) =>
      [...summary(row), row.profileId, row.snapshotId, row.worldId].some((value) =>
        value?.toLowerCase().includes(needle),
      ),
    ) ?? [];
  const peers = backupPeers(matches);
  const onlyLinked = linked && eligible?.length === 1 ? eligible[0] : undefined;
  const choice = onlyLinked ?? matches.find((row) => row.snapshotId === selected);
  return (
    <NativeDisclosure
      name={'profile-label-' + instance.id}
      label="Recover a profile from a cloud backup"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <div className="mt-3 grid min-w-0 gap-3">
        <p className="muted">
          {linked
            ? 'Only backups for this installation’s missing profile are shown.'
            : 'Choose a backup from the same game and edition.'}{' '}
          Recovery links the profile to <bdi>{instance.name}</bdi> and leaves save files untouched.
        </p>
        {open && inventory.pending && <Pending>Finding backups…</Pending>}
        <Failure error={inventory.error} retry={inventory.reload} />
        {!choice && (
          <>
            {eligible && !eligible.length && <p role="status">No eligible backups found.</p>}
            {!!eligible?.length && (
              <>
                <Input
                  type="search"
                  aria-label="Filter backups"
                  placeholder="Date, profile or backup reference"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    select('');
                  }}
                />
                {!matches.length && <p role="status">No matching backups.</p>}
                <div className="grid max-h-96 gap-2 overflow-auto">
                  {matches.map((row) => (
                    <div key={row.snapshotId} className="grid min-w-0 gap-2 rounded-lg border p-3 wrap-anywhere">
                      <Backup row={row} peers={peers.get(row.snapshotId)} />
                      <Button
                        variant="outline"
                        size="sm"
                        className="justify-self-start"
                        aria-label={
                          'Choose backup · ' +
                          summary(row).join(' · ') +
                          (peers.has(row.snapshotId)
                            ? ' · ' + shortenIdentifier(row.snapshotId, peers.get(row.snapshotId))
                            : '')
                        }
                        onClick={() => select(row.snapshotId)}
                      >
                        Choose backup
                      </Button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        {choice && (
          <>
            <div className="grid min-w-0 gap-2 rounded-lg border p-3 wrap-anywhere">
              <Backup row={choice} peers={peers.get(choice.snapshotId)} />
              {!onlyLinked && (
                <Button variant="outline" size="sm" className="justify-self-start" onClick={() => select('')}>
                  Change backup
                </Button>
              )}
            </div>
            <label>
              Recovered profile name
              <Input maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label>
              Edition
              <Input maxLength={80} value={edition} onChange={(event) => setEdition(event.target.value)} />
            </label>
            <label>
              Patch
              <Input maxLength={80} value={patch} onChange={(event) => setPatch(event.target.value)} />
            </label>
            <Button
              disabled={!name.trim()}
              onClick={() =>
                review({
                  kind: 'profile',
                  id: choice.profileId,
                  instanceId: instance.id,
                  draft: { label: name, edition, patch },
                })
              }
            >
              Review recovery
            </Button>
          </>
        )}
      </div>
    </NativeDisclosure>
  );
}

export function StorageInventory({ api, back }: Pick<CloudProps, 'api'> & { back?: () => void }) {
  const t = useGameText();
  const read = useRemote(api.inspectAccountStorage);
  const inventory = read.pending || read.error ? undefined : read.data;
  const action = useAction();
  const [removed, setRemoved] = useState(false);
  const peers = backupPeers(inventory?.snapshots ?? []);
  return (
    <section aria-label="Account storage" className="grid min-w-0 gap-3">
      <div className="section-heading">
        <h2>Account storage</h2>
        {back && (
          <Button variant="outline" disabled={action.pending} onClick={back}>
            Back to game backups
          </Button>
        )}
      </div>
      {removed && <p role="status">Cloud copy moved to Trash.</p>}
      {read.pending && <Pending>Checking account backups…</Pending>}
      <Failure error={read.error && 'Could not load account backups. ' + read.error} retry={read.reload} />
      <p className="muted">
        This includes backups for games no longer installed. For a missing profile, select the installation and choose
        Recover a profile from a cloud backup in Game profiles.
      </p>
      <Failure error={action.error} />
      {inventory && (inventory.reservedFiles > 0 || inventory.usedFiles > 0) && (
        <p className="muted">
          To keep a copy, download it from the linked game and choose Export. Moving a backup to Trash or clearing it
          releases no slots immediately. Clearing ends recovery. Space returns after permanent removal.
        </p>
      )}
      {inventory && (
        <>
          <p role="status" className="text-balance">
            {inventory.snapshots.length} {inventory.snapshots.length === 1 ? 'backup' : 'backups'} ·{' '}
            <SaveUsageLine usage={inventory} />
          </p>
          {inventory.snapshots.map((row) => (
            <div key={row.snapshotId} className="grid gap-2 rounded-lg border p-3 wrap-anywhere">
              <Backup row={row} peers={peers.get(row.snapshotId)} />
              <div className="actions">
                <ConfirmAction
                  destructive
                  label="Move cloud copy to Trash"
                  title="Remove this account backup?"
                  description={
                    summary(row).join(' · ') +
                    ' · ' +
                    shortenIdentifier(row.snapshotId, peers.get(row.snapshotId)) +
                    ' will move to account Trash for 30 days. Local files stay on this computer. ' +
                    trashForecast(trashProjection(inventory, row.bytes), row.bytes, t)
                  }
                  disabled={action.pending}
                  confirm={() =>
                    action.run(async () => {
                      setRemoved(false);
                      try {
                        await api.removeAccountSave(inventory.review, row.snapshotId);
                        setRemoved(true);
                      } finally {
                        read.reload();
                      }
                    })
                  }
                />
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
