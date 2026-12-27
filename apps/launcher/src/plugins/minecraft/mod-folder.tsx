import { FabricRequirements } from './fabric-requirements';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { LauncherApi, MinecraftModFolder, MinecraftModFolderFile } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { FolderOpen, TriangleAlert } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Failure, Pending, useAction } from '../../renderer/actions';
import { ManualModReview } from './manual-mod-review';

type ManualChange = Awaited<ReturnType<LauncherApi['setMinecraftManualModEnabled']>>;

const ownerLabel = { launcher: 'Launcher', pack: 'Modpack', manual: 'Manual file' } as const;
const stateLabel = { active: 'Active', disabled: 'Disabled', ignored: 'Ignored by Fabric' } as const;

export function MinecraftModFolderPanel({
  target,
  folder,
  error,
  pending,
  running,
  rescan,
  open,
  setEnabled,
  visibleFiles,
  openMods,
  hasManaged,
}: {
  target: string;
  folder: MinecraftModFolder | null | undefined;
  error: string | undefined;
  pending: boolean;
  running: boolean;
  rescan: () => void;
  open: () => Promise<void>;
  setEnabled: (name: string, enabled: boolean, revision: string, undo?: true) => Promise<ManualChange>;
  visibleFiles?: MinecraftModFolderFile[] | undefined;
  openMods?: (() => void) | undefined;
  hasManaged?: boolean | undefined;
}) {
  const action = useAction();
  const rescanButton = useRef<HTMLButtonElement>(null);
  const [last, setLast] = useState<{ change: ManualChange; undone: boolean }>();
  const scan = !pending && !error ? folder : undefined;
  const local = scan?.files.filter(({ owner }) => owner !== 'launcher') ?? [];
  const files = visibleFiles ?? local;
  const managed = (scan?.files.length ?? 0) - local.length;
  const byName = new Map(folder?.files.map((file) => [file.name, file]));

  const busy = running || pending || action.pending || !!error;
  function change(name: string, enabled: boolean, revision: string, undone = false) {
    return action.run(async () => {
      try {
        const result = undone
          ? await setEnabled(name, enabled, revision, true)
          : await setEnabled(name, enabled, revision);
        setLast({ change: result, undone });
      } finally {
        rescanButton.current?.focus();
        rescan();
      }
    });
  }

  function toggle(file: MinecraftModFolderFile | undefined, undo = false) {
    if (file?.owner !== 'manual' || file.status === 'linked' || file.state === 'ignored' || !file.revision) return null;
    const { name, revision } = file;
    const enabled = file.state === 'disabled';
    return (
      <ManualModReview
        key={revision}
        file={file}
        byName={byName}
        target={target}
        disabled={busy}
        undo={undo}
        apply={() => void change(name, enabled, revision, undo)}
      />
    );
  }
  const receipt = folder?.lastChange;
  const undo = receipt && folder?.files.find((file) => file.revision === receipt.revision);
  const changed = undo ? { name: undo.name, enabled: undo.state === 'active' } : last?.change;
  const stale = !undo && !pending && !error && last && !last.undone;

  return (
    <section className="stack" aria-labelledby="mod-folder-heading">
      <header className="grid min-w-0 gap-2">
        <h2 id="mod-folder-heading">Mods folder</h2>
        {pending && <Pending>Checking mod files…</Pending>}
        <Failure error={error} />
        {scan && (
          <div className="muted" role="status">
            {!scan.exists ? (
              <p>This instance has no mods folder.{!hasManaged && ' Installing a mod creates it.'}</p>
            ) : !scan.files.length ? (
              <p>No .jar or .jar.disabled files at the top of this folder.</p>
            ) : (
              <p>
                Top-level JARs, including disabled files · {managed} managed by Launcher · {local.length} pack or manual
              </p>
            )}
            {hasManaged && !managed && <p>Check Installed mods for missing files and repair options.</p>}
            {visibleFiles && files.length < local.length && (
              <p>Clear filters in Installed mods to see all pack and manual files.</p>
            )}
          </div>
        )}
        {openMods && (
          <p className="muted">
            Switch instances, import a JAR or repair managed mods without changing your saved view.
          </p>
        )}
        <div className="actions">
          {openMods && (
            <Button variant="outline" onClick={openMods}>
              Manage mods
            </Button>
          )}
          <Button variant="outline" disabled={!scan?.exists || action.pending} onClick={() => void action.run(open)}>
            <FolderOpen aria-hidden="true" data-icon="inline-start" /> Open mods folder
          </Button>
          <Button
            ref={rescanButton}
            variant="ghost"
            aria-disabled={pending}
            onClick={() => {
              if (!pending) rescan();
            }}
          >
            Rescan files
          </Button>
        </div>
      </header>
      <Failure error={action.error} />
      {changed && (
        <div className="actions">
          <p role="status" className="min-w-0 wrap-anywhere">
            {!undo && last?.undone && 'Undone · '}
            {changed.enabled ? 'Enabled' : 'Disabled'} <bdi>{changed.name}</bdi> in <bdi>{target}</bdi>.
            {undo && receipt && (
              <span className="muted block">
                Last manual change ·{' '}
                {new Date(receipt.changedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
            )}
            {stale &&
              (last.change.undoUnavailable
                ? ' Could not save Undo. Check instance write access.'
                : ' Undo unavailable. Check the current files.')}
          </p>
          {toggle(undo, true)}
        </div>
      )}
      {running && files.some(({ revision }) => revision) && (
        <p className="muted">Close the game to change manual mod files.</p>
      )}
      {!error && folder && folder.duplicates.length > 0 && (
        <Alert>
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>Repeated mod IDs</AlertTitle>
          <AlertDescription className="min-w-0 text-wrap">
            <ul className="grid gap-3 wrap-anywhere" aria-label="Repeated mod IDs">
              {folder.duplicates.map(({ id, files: duplicates }) => (
                <li key={id}>
                  <strong>{id}</strong>
                  <ul className="grid gap-1">
                    {duplicates.map((name) => {
                      const file = byName.get(name);
                      return (
                        <li key={name} className="flex flex-wrap items-center gap-x-2">
                          <code>{name}</code>
                          {file && <span>{ownerLabel[file.owner]}</span>}
                          {toggle(file)}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      {!error && files.length > 0 && visibleFiles && (
        <section className="grid min-w-0 gap-2">
          <h3 className="font-semibold">Pack and manual files ({files.length})</h3>
          {files.some(({ owner }) => owner === 'manual') && (
            <p className="muted">Manual JARs can run code. Only enable files you trust.</p>
          )}
          {files.some(({ owner }) => owner === 'pack') && (
            <p className="muted">Manage modpack files together from Packs.</p>
          )}
          <ul className="rows" aria-label="Pack and manual mod files">
            {files.map((file) => (
              <ModFolderRow key={file.name} file={file} action={toggle(file)} />
            ))}
          </ul>
        </section>
      )}
      {!error && files.length > 0 && !visibleFiles && (
        <div>
          <p>Pack and manual files ({files.length})</p>
          <details>
            <NativeDisclosureSummary moreLabel="Show more" lessLabel="Show less" />
            <ul className="rows mt-2" aria-label="Pack and manual mod files">
              {files.map((file) => (
                <ModFolderRow key={file.name} file={file} action={toggle(file)} />
              ))}
            </ul>
          </details>
        </div>
      )}
    </section>
  );
}

function ModFolderRow({ file, action }: { file: MinecraftModFolderFile; action: ReactNode }) {
  return (
    <li className="row-item">
      <div className="row-content">
        <div className="row-text">
          <strong>{file.status === 'identified' ? file.title : file.name}</strong>
          {file.status === 'identified' && (
            <>
              <code className="muted">{file.name}</code>
              <MetaLine className="muted" items={[file.version, ...file.ids]} />
            </>
          )}
          <div className="actions">
            <Badge variant="outline">{ownerLabel[file.owner]}</Badge>
            <Badge variant="outline">{stateLabel[file.state]}</Badge>
            {file.status !== 'identified' && (
              <span className="muted">
                {file.status === 'linked'
                  ? 'Linked file · replace the link with a regular JAR, then rescan.'
                  : 'Mod metadata unavailable'}
              </span>
            )}
          </div>
        </div>
        {action}
      </div>
      {file.status === 'identified' && file.state !== 'ignored' && <FabricRequirements info={file.fabric} />}
    </li>
  );
}
