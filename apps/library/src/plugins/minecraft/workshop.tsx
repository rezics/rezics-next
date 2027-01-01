import type {
  CatalogRelease,
  InstalledPackage,
  Instance,
  MinecraftModFolder,
  MinecraftSelection,
} from '@rezics/launcher-contract';
import { minecraftLoaderVersion } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Failure, Pending, useAction } from '../../renderer/actions';
import { ConfirmAction } from '../../renderer/confirm-action';
import { CatalogInstallReview } from '../../renderer/package-install-review';
import type { PackagesApi } from '../../renderer/packages';
import { ModUpdates } from './mod-updates';
import { WorkshopDraft } from './workshop-draft';

type Subscription = { packageId: string; releaseId: string; title: string; version: string; gameVersion: string };
type Pin = { id: string; name: string; revision: string; createdAt: string };
type Preferences = { subscriptions: Subscription[]; pin?: Pin };
type Settings = { preferences: Preferences; write: (next: Preferences) => void; error?: string | undefined };
const Context = createContext<Settings | undefined>(undefined);
const maxSubscriptions = 128;
const empty: Preferences = { subscriptions: [] };

function read(key: string): Preferences {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw || raw.length > 256 * 1024) return empty;
    const value = JSON.parse(raw) as Preferences;
    const { subscriptions, pin } = value;
    if (
      !Array.isArray(subscriptions) ||
      subscriptions.length > maxSubscriptions ||
      subscriptions.some(
        (row) =>
          !row ||
          ![row.title, row.packageId, row.releaseId, row.version, row.gameVersion].every(
            (v) => typeof v === 'string' && v.length > 0 && v.length <= 160,
          ),
      ) ||
      new Set(subscriptions.map((row) => row.packageId)).size !== subscriptions.length
    )
      return empty;
    if (
      pin &&
      !(
        typeof pin.name === 'string' &&
        typeof pin.createdAt === 'string' &&
        Number.isFinite(Date.parse(pin.createdAt)) &&
        /^game-[\w-]{1,115}$/u.test(pin.id) &&
        /^[a-f0-9]{64}$/u.test(pin.revision)
      )
    )
      return { subscriptions };
    return value;
  } catch {
    return empty;
  }
}

export function WorkshopProvider({ instanceId, children }: { instanceId: string; children: ReactNode }) {
  const key = 'rezics.library.workshop.' + instanceId;
  const [preferences, setPreferences] = useState(() => read(key));
  const [error, setError] = useState<string>();
  function write(next: Preferences) {
    try {
      const raw = JSON.stringify(next);
      if (raw.length > 256 * 1024) throw new Error();
      window.localStorage.setItem(key, raw);
      setPreferences(next);
      setError(undefined);
    } catch {
      setError('Library could not save these local preferences. Check device storage. Your game files are unchanged.');
    }
  }
  return <Context.Provider value={{ preferences, write, error }}>{children}</Context.Provider>;
}

export function Subscribe({ title, release }: { title: string; release: CatalogRelease }) {
  const state = useContext(Context);
  if (!state || release.compatibility.kind !== 'minecraft-mod') return null;
  const { preferences, write, error } = state;
  const { subscriptions } = preferences;
  const {
    packageId,
    id: releaseId,
    version,
    compatibility: { gameVersion },
  } = release;
  const exists = subscriptions.find((row) => row.packageId === packageId);
  const selected = exists?.releaseId === releaseId;
  function change() {
    const keep = subscriptions.filter((row) => row.packageId !== packageId);
    write({
      ...preferences,
      subscriptions: selected ? keep : [...keep, { packageId, releaseId, version, gameVersion, title }],
    });
  }
  return (
    <div className="grid justify-items-start gap-1">
      <Button
        size="sm"
        variant="outline"
        disabled={!exists && subscriptions.length >= maxSubscriptions}
        onClick={change}
      >
        {selected ? 'Unsubscribe' : exists ? 'Follow this version' : 'Subscribe'}
      </Button>
      <span className="muted text-xs">
        {!exists && subscriptions.length >= maxSubscriptions
          ? 'Subscription limit reached.'
          : 'Tracks updates on this device. No files change.'}
      </span>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function selectionKey(selection: MinecraftSelection) {
  return [selection.version, selection.loader, minecraftLoaderVersion(selection)];
}

export function setIdentity(selection: MinecraftSelection, items: InstalledPackage[], folder: MinecraftModFolder) {
  if (
    !items.length ||
    items.length > 512 ||
    folder.duplicates.length ||
    folder.files.length !== items.length ||
    folder.files.some((file) => file.owner !== 'launcher' || file.status === 'linked')
  )
    throw new Error('Pin a set of up to 512 Library-managed mods without duplicate IDs, manual or pack files.');
  const files = new Set(folder.files.map((file) => file.name));
  const byId = new Map(items.map((item) => [item.id, item]));
  const mods = items.map((item) => {
    const detail = item.modDetails;
    if (item.fileIssue || !detail || !files.delete(detail.fileName))
      throw new Error('Repair ' + item.title + ' before saving this set.');
    if (item.enabled)
      for (const need of detail.requires) {
        const installed = byId.get(need.id);
        if (!installed?.enabled || (need.releaseId && installed.releaseId !== need.releaseId))
          throw new Error('Missing dependency · ' + need.id + ' ' + (need.releaseId ?? ''));
      }
    return [item.id, item.releaseId, item.version, item.source, item.enabled, detail] as const;
  });
  return JSON.stringify([selectionKey(selection), mods.toSorted(([a], [b]) => (a < b ? -1 : a === b ? 0 : 1))]);
}

async function revisionOf(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

type Props = {
  api: PackagesApi;
  instanceId: string;
  name: string;
  game: MinecraftSelection;
  items: InstalledPackage[];
  folder: MinecraftModFolder | undefined | null;
  locked: boolean;
  online: boolean;
  done: () => void;
  open?: ((instance: Instance) => void) | undefined;
};
export function Workshop(props: Props) {
  const state = useContext(Context);
  if (!state) return null;
  return (
    <NativeDisclosure label="Workshop · subscriptions and pinned setup">
      <WorkshopControls {...props} {...state} />
    </NativeDisclosure>
  );
}

function WorkshopControls({
  api,
  instanceId,
  name,
  game,
  items,
  folder,
  locked,
  online,
  done,
  open,
  preferences,
  write,
  error,
}: Props & Settings) {
  const { subscriptions, pin } = preferences;
  const [review, choose] = useState<Subscription>();
  const [result, setResult] = useState<Instance>();
  const [notice, setNotice] = useState('');
  const action = useAction();
  const busy = locked || action.pending || !!review;
  const followed: InstalledPackage[] = subscriptions
    .filter((row) => row.gameVersion === game.version)
    .map(
      (row) =>
        items.find((item) => item.id === row.packageId) ?? {
          id: row.packageId,
          title: row.title,
          releaseId: row.releaseId,
          version: row.version,
          source: 'rezics',
          enabled: false,
        },
    );
  const inspect = async (id: string, selection: MinecraftSelection) => {
    const [all, files] = await Promise.all([api.listInstalled(id), api.readMinecraftModFolder(id)]);
    return revisionOf(setIdentity(selection, all, files));
  };
  const copy = async (restore: boolean) => {
    setNotice('');
    setResult(undefined);
    const from = restore ? pin?.id : instanceId;
    if (!from) throw new Error('Choose the installation to copy.');
    const source = (await api.listInstances()).find((row) => row.id === from);
    if (!source?.minecraft) throw new Error('Restore the pinned installation from the archive or select another set.');
    const expected = restore ? pin?.revision : folder && (await revisionOf(setIdentity(game, items, folder)));
    if (!expected || (await inspect(from, source.minecraft)) !== expected)
      throw new Error('The loader or mods changed. Review this set again.');
    const copyName =
      (restore ? 'Recovered · ' : 'Pinned · ') + name.slice(0, 90) + ' · ' + new Date().toISOString().slice(0, 10);
    const created = await api.duplicateMinecraft(from, copyName, true);
    if (!created.minecraft || (await inspect(created.id, created.minecraft)) !== expected)
      throw new Error('Check the new installation in Library. Verification failed. The original is unchanged.');
    if (!restore)
      write({
        ...preferences,
        pin: { id: created.id, revision: expected, name: created.name, createdAt: new Date().toISOString() },
      });
    setResult(created);
    setNotice(
      restore
        ? 'Recovered in a separate installation. Your current saves are unchanged.'
        : 'Verified the copied mod files. Keep this installation unchanged to recover later.',
    );
  };
  return (
    <div className="mt-3 grid min-w-0 gap-3 wrap-anywhere">
      <h4>Subscriptions · {subscriptions.length}</h4>
      <p className="muted">
        Subscribe in REZICS Versions. Check updates when ready. Unsubscribing keeps installed files, worlds and your
        creations.
      </p>
      {subscriptions.map((row) => {
        const installed = items.find((item) => item.id === row.packageId);
        const sameGame = game.version === row.gameVersion;
        return (
          <div key={row.packageId} className="grid min-w-0 gap-1 border-b pb-2">
            <strong>
              <bdi>{row.title}</bdi> · {row.version}
            </strong>
            <p className="muted">
              Fabric {row.gameVersion} ·{' '}
              {installed
                ? 'Installed ' + installed.version + (installed.enabled ? '' : ' · Disabled')
                : 'Not installed'}
            </p>
            <div className="actions">
              {online && sameGame && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => choose(row)}>
                  Review subscribed release
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => write({ ...preferences, subscriptions: subscriptions.filter((entry) => entry !== row) })}
              >
                Unsubscribe
              </Button>
            </div>
            {review === row && online && (
              <CatalogInstallReview
                api={api}
                instanceId={instanceId}
                target={name}
                packageId={row.packageId}
                releaseId={row.releaseId}
                locked={locked}
                cancel={() => choose(undefined)}
                done={() => {
                  choose(undefined);
                  done();
                }}
              />
            )}
          </div>
        );
      })}
      {online && !!followed.length && (
        <ModUpdates
          key={JSON.stringify(followed.map((row) => [row.id, row.releaseId, row.enabled]))}
          api={api}
          target={name}
          instanceId={instanceId}
          gameVersion={game.version}
          items={followed}
          locked={busy}
          done={done}
          subscribed
        />
      )}
      <h4>Keep a playable copy</h4>
      <p className="muted">
        Pin the whole installation with its worlds before changing mods. Recovery makes another copy from that point,
        even if a dependency leaves the catalogue. Changes since then stay in the current installation.
      </p>
      {items.length > 512 && (
        <p role="status">This setup exceeds the 512-mod pin limit. Your current installation remains available.</p>
      )}
      {!!items.length && items.length <= 512 && (
        <NativeDisclosure label={'Review ' + items.length + ' installed mods'}>
          <ol className="max-h-64 overflow-auto">
            {items.map((item) => (
              <li className="grid gap-1 border-b py-1 text-sm" key={item.id}>
                <span>
                  {item.title} · {item.version} · {item.enabled ? 'Enabled' : 'Disabled'}
                </span>
                {item.modDetails?.requires.map((need) => (
                  <span key={need.id}>
                    Requires {need.id} {need.releaseId}
                  </span>
                ))}
                <code>{item.modDetails?.integrity.digest}</code>
              </li>
            ))}
          </ol>
        </NativeDisclosure>
      )}
      {pin && (
        <p>
          {pin.name} · {new Date(pin.createdAt).toLocaleString()}
        </p>
      )}
      <div className="actions">
        <ConfirmAction
          label={pin ? 'Pin current setup instead' : 'Pin current setup'}
          title="Copy this installation and its worlds?"
          description={
            'Verify all managed mods and duplicate ' +
            name +
            ' locally. This needs space for a second installation. Previous copies stay in Library.'
          }
          disabled={busy || !folder || !items.length || items.length > 512}
          confirm={() => action.run(() => copy(false))}
        />
        {pin && (
          <ConfirmAction
            label="Recover pinned setup"
            title="Create a separate playable copy?"
            description={'Verify and duplicate ' + pin.name + ' including its worlds. No download or replacement.'}
            disabled={busy}
            confirm={() => action.run(() => copy(true))}
          />
        )}
      </div>
      {action.pending && <Pending>Checking the complete mod set…</Pending>}
      {error && <p role="alert">{error}</p>}
      <Failure error={action.error} />
      {notice && <p role="status">{notice}</p>}
      {result && open && (
        <Button variant="outline" onClick={() => open(result)}>
          Open {result.name}
        </Button>
      )}
      <WorkshopDraft items={items} gameVersion={game.version} />
    </div>
  );
}
