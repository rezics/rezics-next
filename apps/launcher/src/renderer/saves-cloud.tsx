import { isVisualNovelSaveRoot, type Instance, type RestorePreview, type Snapshot } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useCallback, useState } from 'react';
import type { SaveAction, SaveReview, StoredSave } from '../shared/saves-cloud';
import { Failure, Pending, useAction, useRemote } from './actions';
import type { CloudProps } from './cloud-props';
import { formatSize, RestoreReview, saveFolderNames, SnapshotDetails } from './saves';

function details(save: StoredSave) {
  const scope = save.worldId ? 'World ' + (save.worldName ?? save.worldId.slice(0, 10)) : 'Visual novel';
  return [
    scope,
    new Date(save.createdAt).toLocaleString(),
    formatSize(save.bytes),
    'SHA-256 ' + save.sha256.slice(0, 12),
  ];
}

function TransferReview({
  review,
  instance,
  disabled,
  apply,
  cancel,
}: {
  review: SaveReview;
  instance: Instance;
  disabled: boolean;
  apply(parentId: string | null): void;
  cancel(): void;
}) {
  const [parent, setParent] = useState<string | null>(null);
  const remove = review.action === 'delete';
  const upload = review.action === 'upload' ? review : undefined;
  const chooseBase = upload && !upload.matching && upload.parents.length > 0;
  const options = [
    { value: 'separate', label: 'Keep as a separate variant' },
    ...(upload?.parents ?? []).map((s) => ({
      value: s.snapshotId,
      label: 'Continue #' + s.generation + ' · ' + new Date(s.createdAt).toLocaleString(),
    })),
  ];
  return (
    <div className="version-list stack wrap-anywhere" aria-label="Cloud backup review">
      <h3>{remove ? 'Delete cloud copy?' : upload ? 'Review upload' : 'Review download'}</h3>
      <MetaLine items={[instance.name, 'Profile ' + review.profileId]} />
      {review.action === 'upload' ? (
        <>
          <SnapshotDetails snapshot={review.local} />
          <ul>
            {review.roots.map((root) => (
              <li key={root.id}>
                {isVisualNovelSaveRoot(root.id) ? saveFolderNames[root.id] : 'World ' + review.local.selection?.id}
                {' · '}
                {root.files} files · {formatSize(root.bytes)}
              </li>
            ))}
          </ul>
          <MetaLine items={[formatSize(review.bytes) + ' to transfer', 'SHA-256 ' + review.sha256.slice(0, 12)]} />
          <p>All files in these backup folders go to your private storage. Labels, pins and mod lists stay here.</p>
          {review.matching?.state === 'complete' && <p>Already saved as #{review.matching.generation}.</p>}
          {review.matching?.state === 'uploading' && (
            <p>
              Resume #{review.matching.generation} with {review.matching.nextChunk} chunks already received.
            </p>
          )}
          {chooseBase && (
            <>
              <p>
                Choose the copy you continued playing, or keep this save separate. All previous copies stay available.
              </p>
              <Select items={options} value={parent} onValueChange={setParent} disabled={disabled}>
                <SelectTrigger aria-label="Earlier cloud backup">
                  <SelectValue placeholder="Choose earlier copy or separate variant" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {options.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </>
          )}
        </>
      ) : (
        <>
          <MetaLine items={['#' + review.remote.generation, ...details(review.remote)]} />
          <p>
            {remove
              ? 'Permanently remove this generation from private storage. Other generations, local backups and live saves stay in place.'
              : 'Verify this copy and add it to local Save history. Preview the destinations separately before replacing live saves.'}
          </p>
        </>
      )}
      <div className="actions">
        {upload?.matching?.state !== 'complete' && (
          <Button
            variant={remove ? 'destructive' : 'default'}
            disabled={disabled || Boolean(chooseBase && !parent)}
            onClick={() => apply(parent === 'separate' ? null : parent)}
          >
            {remove
              ? 'Delete cloud copy'
              : upload
                ? upload.matching
                  ? 'Resume upload'
                  : 'Upload backup'
                : 'Download to Save history'}
          </Button>
        )}
        <Button variant="outline" disabled={disabled} onClick={cancel}>
          Close
        </Button>
      </div>
    </div>
  );
}

function Backups({ api, instance, openGame, refresh }: CloudProps & { instance: Instance }) {
  const instanceId = instance.id;
  const inventory = useRemote(useCallback(() => api.listCloudSaves(instanceId), [api, instanceId]));
  const data = inventory.data;
  const [review, setReview] = useState<SaveReview>();
  const [status, setStatus] = useState('');
  const [imported, setImported] = useState<Snapshot>();
  const [preview, setPreview] = useState<RestorePreview>();
  const [world, setWorld] = useState<string | null>(null);
  const [limit, setLimit] = useState(10);
  const action = useAction();
  const disabled = action.pending || inventory.pending;
  const minecraft = instance.kind === 'minecraft';
  const worlds = (data?.worlds ?? []).map((w) => ({ value: w.id, label: w.name }));

  function begin(kind: SaveAction, id: string) {
    if (!data) return;
    void action.run(async () => {
      setStatus('');
      setPreview(undefined);
      setReview(await api.previewCloudSave(instanceId, data.profileId, kind, id));
    });
  }

  function apply(parentId: string | null) {
    if (!review) return;
    void action.run(async () => {
      try {
        const result = await api.applyCloudSave(review.ticket, parentId);
        if (result) {
          setImported(result);
          setStatus('Added to Save history. Live saves are unchanged.');
          refresh();
        } else setStatus(review.action === 'delete' ? 'Cloud copy removed.' : 'Backup uploaded.');
      } finally {
        setReview(undefined);
        inventory.reload();
      }
    });
  }

  async function restore(from: RestorePreview) {
    if (!from.review) return;
    await api.restoreSnapshot(instanceId, from.snapshot.id, from.minecraftVersionRisk, from.review);
    setPreview(undefined);
    setStatus('Backup restored. Any replaced saves are in Save history.');
    inventory.reload();
    refresh();
  }

  return (
    <>
      {inventory.pending && <Pending>Checking backups…</Pending>}
      <Failure error={inventory.error} retry={inventory.reload} />
      <Failure error={action.error} />
      {action.pending && <Pending>Working on this backup… Check Tasks for transfer progress.</Pending>}
      {status && <p role="status">{status}</p>}
      {review ? (
        <TransferReview
          key={review.ticket}
          review={review}
          instance={instance}
          disabled={disabled}
          apply={apply}
          cancel={() => setReview(undefined)}
        />
      ) : (
        imported && (
          <div className="stack">
            <SnapshotDetails snapshot={imported} />
            {preview ? (
              <RestoreReview
                api={api}
                instanceId={instanceId}
                instanceName={instance.name}
                minecraft={minecraft}
                preview={preview}
                savesBusy={false}
                action={action}
                setPreview={setPreview}
                restore={restore}
              />
            ) : (
              <div className="actions">
                <Button
                  disabled={disabled}
                  onClick={() =>
                    void action.run(async () => setPreview(await api.previewRestore(instanceId, imported.id)))
                  }
                >
                  Preview restore
                </Button>
                <Button variant="ghost" disabled={disabled} onClick={() => setImported(undefined)}>
                  Keep in history
                </Button>
              </div>
            )}
          </div>
        )
      )}
      {data && !review && !preview && !inventory.error && (
        <>
          <div className="section-heading">
            <div>
              <h3>Private storage</h3>
              <p className="muted">
                {formatSize(data.usedBytes)} of {formatSize(data.quotaBytes)} across this account
              </p>
            </div>
            <Button variant="ghost" disabled={disabled} onClick={inventory.reload}>
              Refresh
            </Button>
          </div>
          <p>Every generation stays until deleted. Review the same backup to resume an interrupted transfer.</p>
          {data.remote.length === 0 && <p className="muted">No cloud backups for this profile yet.</p>}
          {data.remote.some((s) => s.diverged) && (
            <p role="status">
              These saves have diverged. Download each variant separately to compare before restoring.
            </p>
          )}
          <ul className="rows">
            {data.remote.map((save) => {
              const parent = data.remote.find((s) => s.snapshotId === save.parentId);
              return (
                <li className="row-item" key={save.snapshotId}>
                  <div className="section-heading">
                    <div className="row-text wrap-anywhere">
                      <strong>#{save.generation}</strong> {save.diverged && <Badge variant="secondary">Variant</Badge>}
                      {save.state !== 'complete' && (
                        <Badge variant="secondary">
                          {save.state === 'uploading' ? 'Partial upload' : 'Deletion pending'}
                        </Badge>
                      )}
                      <MetaLine className="muted" items={[...details(save), parent && 'From #' + parent.generation]} />
                    </div>
                    <div className="actions">
                      {save.state === 'complete' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={disabled}
                          onClick={() => begin('download', save.snapshotId)}
                        >
                          Review download
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={disabled}
                        onClick={() => begin('delete', save.snapshotId)}
                      >
                        {save.state === 'deleting' ? 'Retry deletion…' : 'Delete…'}
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <h3>Local backups</h3>
          <div className="actions">
            {minecraft && (
              <Select items={worlds} value={world} onValueChange={setWorld} disabled={disabled || !worlds.length}>
                <SelectTrigger aria-label="World to back up">
                  <SelectValue placeholder={worlds.length ? 'Choose a world' : 'No worlds available'} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {worlds.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
            <Button
              variant="outline"
              disabled={disabled || (minecraft && !worlds.some((w) => w.value === world))}
              onClick={() =>
                void action.run(async () => {
                  if (minecraft && !world) return;
                  await api.createSnapshot(
                    instanceId,
                    undefined,
                    minecraft && world ? { kind: 'world', id: world } : undefined,
                  );
                  setStatus('Local backup created. Choose Review upload to send it to private storage.');
                  inventory.reload();
                })
              }
            >
              Create local backup
            </Button>
            <Button variant="ghost" disabled={disabled} onClick={() => openGame(instanceId)}>
              Open game details
            </Button>
          </div>
          {minecraft && <p className="muted">Only single-world backups can be uploaded.</p>}
          {!data.local.length && <p>No eligible backups yet. Close the game and create one to upload.</p>}
          <ul className="rows">
            {data.local.slice(0, limit).map((s) => (
              <li className="row-item" key={s.id}>
                <div className="section-heading">
                  <SnapshotDetails snapshot={s} />
                  <Button variant="outline" size="sm" disabled={disabled} onClick={() => begin('upload', s.id)}>
                    Review upload
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {data.local.length > limit && (
            <Button variant="ghost" onClick={() => setLimit(limit + 20)}>
              Show more backups
            </Button>
          )}
        </>
      )}
    </>
  );
}

export function CloudPanel(props: CloudProps) {
  const { instance } = props;
  return (
    <section className="stack" aria-label="Cloud saves">
      <h2>Cloud saves</h2>
      {instance && instance.kind !== 'local' ? (
        <Backups key={instance.id} {...props} instance={instance} />
      ) : (
        <p>Select a linked visual novel or Minecraft installation to manage its private backups.</p>
      )}
    </section>
  );
}
