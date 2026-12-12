import {
  defaultMinecraftVersion,
  isEarlierMinecraftRelease,
  minecraftFolderDestination,
  minecraftLoaderNames,
  minecraftLoaderVersion,
  type Instance,
  type MinecraftFolderDesktopApi,
  type MinecraftFolderItem,
  type MinecraftFolderPreview,
} from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { FolderOpen, FolderSearch, ShieldCheck } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Failure, Pending, useAction } from '../renderer/actions';
import { InstanceNameField } from '../renderer/instance-fields';
import { useOnlineCatalogue } from '../renderer/launcher-mode';
import {
  exactSelection,
  isBuiltInSelection,
  MinecraftVersionPicker,
  type MinecraftCatalogueApi,
  type MinecraftSelectionDraft,
} from '../renderer/minecraft-versions';

type Review = MinecraftFolderPreview & { token: string };
type Props = {
  api: MinecraftFolderDesktopApi & MinecraftCatalogueApi;
  done: (instance: Instance) => void;
  cancel: () => void;
};

const bytes = new Intl.NumberFormat(undefined, { style: 'unit', unit: 'byte', unitDisplay: 'long' });
const labels = { world: 'Worlds', mod: 'Mods', config: 'Configuration', resourcepack: 'Resource packs' };
const layouts = { prism: 'Prism', version: 'Version profile', manual: 'Game folder' };
const kinds = Object.keys(labels) as MinecraftFolderItem['kind'][];
const page = 32;

function ItemGroup({
  kind,
  review,
  selected,
  disabled,
  vanilla,
  choose,
}: {
  kind: MinecraftFolderItem['kind'];
  review: Review;
  selected: Set<number>;
  disabled: boolean;
  vanilla: boolean;
  choose: (items: number[], include: boolean) => void;
}) {
  const [count, setCount] = useState(page);
  const prefix = useId();
  const ids = review.items.flatMap((item, id) => (item.kind === kind ? [id] : []));
  if (!ids.length) return null;
  const included = ids.filter((id) => selected.has(id)).length;
  const blocked = kind === 'mod' && vanilla;
  const all = included === ids.length;
  return (
    <section aria-label={labels[kind]} className="grid min-w-0 gap-1 border-t pt-2 text-sm">
      <div className="section-heading">
        <h3 className="font-semibold">
          {labels[kind]} · {included} / {ids.length}
        </h3>
        <Button
          size="sm"
          variant="ghost"
          disabled={disabled || blocked}
          aria-label={(all ? 'Clear ' : 'Select all ') + labels[kind].toLowerCase()}
          onClick={() => choose(ids, !all)}
        >
          {all ? 'Clear' : 'Select all'}
        </Button>
      </div>
      {kind === 'mod' && (
        <p className="muted">
          {blocked ? 'Vanilla cannot load mods.' : 'JARs start disabled. Enable only trusted files in Mods.'}
        </p>
      )}
      {kind === 'world' && (
        <p className="muted">
          Standard world data only. Embedded data packs and scripts stay behind. Check mod dependencies before opening a
          copy.
        </p>
      )}
      {kind === 'config' && (
        <p className="muted">Only copy settings you trust. Mod settings may contain private data.</p>
      )}
      <ul className="grid max-h-56 min-w-0 divide-y overflow-auto pe-2">
        {ids.slice(0, count).map((id) => {
          const item = review.items[id]!;
          return (
            <li key={id} className="min-w-0">
              <Field orientation="horizontal" className="py-2">
                <Checkbox
                  id={prefix + id}
                  aria-label={item.name}
                  checked={selected.has(id)}
                  disabled={disabled || blocked}
                  onCheckedChange={(include) => choose([id], include)}
                />
                <FieldLabel htmlFor={prefix + id} className="min-w-0 cursor-pointer flex-wrap">
                  <bdi className="min-w-0 flex-1">{item.name}</bdi>
                  {kind === 'world' && <span>{item.worldVersion ?? 'Version unknown'}</span>}
                  <span className="muted">{bytes.format(item.files.reduce((sum, file) => sum + file.bytes, 0))}</span>
                </FieldLabel>
              </Field>
            </li>
          );
        })}
      </ul>
      {count < ids.length && (
        <Button variant="outline" size="sm" onClick={() => setCount(count + page)}>
          Show more {labels[kind].toLowerCase()}
        </Button>
      )}
    </section>
  );
}

function FolderReview({
  api,
  review,
  done,
  cancel,
  changeFolder,
  stop,
}: Props & {
  review: Review;
  changeFolder: () => void;
  stop: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(review.name);
  const [selected, setSelected] = useState(new Set<number>());
  const [draft, setDraft] = useState<MinecraftSelectionDraft>({ version: defaultMinecraftVersion, loader: 'vanilla' });
  const [confirmed, setConfirmed] = useState(false);
  const [versionConfirmed, setVersionConfirmed] = useState(false);
  const [details, showDetails] = useState(false);
  const [visibleFiles, setVisibleFiles] = useState(page);
  const action = useAction();
  const catalogue = useOnlineCatalogue();
  const selection = review.selection ?? exactSelection(draft);
  const requiresCatalogue =
    selection && !isBuiltInSelection({ ...selection, loaderVersion: minecraftLoaderVersion(selection) });
  const active = review.items.filter((_, index) => selected.has(index));
  const files = active.flatMap((item) => item.files);
  const newer =
    selection &&
    active.filter((item) => item.worldVersion && isEarlierMinecraftRelease(selection.version, item.worldVersion));
  const needsConfirmation = !!newer?.length;
  const enabled =
    selection &&
    (review.selection || versionConfirmed) &&
    name.trim() &&
    files.length > 0 &&
    (!requiresCatalogue || catalogue.visible) &&
    (!needsConfirmation || confirmed);

  function choose(ids: number[], include: boolean) {
    const next = new Set(selected);
    for (const index of ids) {
      if (include) next.add(index);
      else next.delete(index);
    }
    setSelected(next);
    setVisibleFiles(page);
    setConfirmed(false);
  }

  function apply() {
    if (!selection || !enabled) return;
    void action.run(async () => {
      const result = await api.importMinecraftFolder(review.token, {
        name: name.trim(),
        selection,
        items: [...selected],
        confirmNewerWorlds: confirmed,
        allowCatalogue: catalogue.visible,
      });
      if (result) done(result);
      else changeFolder();
    });
  }

  return (
    <div className="grid min-w-0 gap-4">
      <div className="mc-review">
        <FolderSearch aria-hidden="true" />
        <div>
          <strong>
            {layouts[review.layout]} · <bdi>{review.name}</bdi>
          </strong>
          {review.selection && (
            <p>
              Minecraft {review.selection.version} · {minecraftLoaderNames[review.selection.loader]}{' '}
              {minecraftLoaderVersion(review.selection)}
            </p>
          )}
          {requiresCatalogue && <p>Launcher must verify this exact release and loader online before copying.</p>}
          {review.selection &&
            requiresCatalogue &&
            !catalogue.visible &&
            (catalogue.open ? (
              <Button size="sm" variant="outline" disabled={action.pending} onClick={catalogue.open}>
                Allow online verification
              </Button>
            ) : (
              <p>Reconnect to import this instance.</p>
            ))}
        </div>
      </div>
      {!review.selection && (
        <>
          <p className="text-sm">
            No exact game and loader pair was detected. Match the original instance before copying.
          </p>
          <MinecraftVersionPicker
            api={api}
            id={id}
            value={draft}
            disabled={action.pending}
            catalogue={catalogue}
            change={(value) => {
              setDraft(value);
              setVersionConfirmed(false);
              setConfirmed(false);
              if (value.loader === 'vanilla')
                choose(
                  review.items.flatMap((item, index) => (item.kind === 'mod' ? [index] : [])),
                  false,
                );
            }}
          />
          <Field orientation="horizontal">
            <Checkbox
              id={id + '-match'}
              aria-label="Confirm matching version"
              disabled={!selection || action.pending}
              checked={versionConfirmed}
              onCheckedChange={setVersionConfirmed}
            />
            <FieldLabel htmlFor={id + '-match'}>This version and loader match my instance</FieldLabel>
          </Field>
        </>
      )}
      <InstanceNameField id={id + '-name'} value={name} change={setName} disabled={action.pending} />
      <div>
        <h2 className="font-semibold">Choose what to copy</h2>
        <p className="muted">
          Only listed files can be copied.{' '}
          {review.skipped > 0 && <>{review.skipped} unsupported or private entries skipped in the game data folders.</>}
        </p>
      </div>
      {kinds.map((kind) => (
        <ItemGroup
          key={kind}
          kind={kind}
          review={review}
          selected={selected}
          disabled={action.pending}
          vanilla={(selection ?? draft).loader === 'vanilla'}
          choose={choose}
        />
      ))}
      {needsConfirmation && (
        <>
          <p role="alert">
            Some worlds were saved after Minecraft {selection?.version}. Opening them in an older version can damage the
            copy.
          </p>
          <Field orientation="horizontal">
            <Checkbox
              id={id + '-newer'}
              aria-label="Confirm newer worlds"
              disabled={action.pending}
              checked={confirmed}
              onCheckedChange={setConfirmed}
            />
            <FieldLabel htmlFor={id + '-newer'}>
              Copy {newer.length} newer {newer.length === 1 ? 'world' : 'worlds'} anyway
            </FieldLabel>
          </Field>
        </>
      )}
      <div className="mc-review">
        <ShieldCheck aria-hidden="true" />
        <div>
          <strong>
            {files.length} {files.length === 1 ? 'file' : 'files'} selected ·{' '}
            {bytes.format(files.reduce((sum, file) => sum + file.bytes, 0))}
          </strong>
          <p>A new instance uses managed Java. Install game files separately after import.</p>
          {!!files.length && (
            <NativeDisclosure
              label="Review paths and SHA-256"
              onToggle={(event) => showDetails(event.currentTarget.open)}
            >
              {details && (
                <ul className="grid max-h-48 gap-2 overflow-auto pe-2">
                  {files.slice(0, visibleFiles).map((file) => {
                    const target = minecraftFolderDestination(file.path);
                    return (
                      <li key={file.path}>
                        <bdi>{file.path}</bdi>
                        {target !== file.path && (
                          <>
                            {' '}
                            → <bdi>{target}</bdi>
                          </>
                        )}{' '}
                        · {bytes.format(file.bytes)}
                        <code className="block select-text text-xs">{file.sha256}</code>
                      </li>
                    );
                  })}
                </ul>
              )}
              {details && files.length > visibleFiles && (
                <Button variant="ghost" size="sm" onClick={() => setVisibleFiles(visibleFiles + page)}>
                  Show more paths
                </Button>
              )}
            </NativeDisclosure>
          )}
        </div>
      </div>
      <Failure error={action.error} />
      {action.pending && <Pending>Verifying and copying selected files…</Pending>}
      <div className="actions">
        <Button disabled={!enabled || action.pending} onClick={apply}>
          Import as new instance
        </Button>
        {action.pending ? (
          <Button variant="outline" onClick={stop}>
            Stop import
          </Button>
        ) : (
          <>
            <Button variant="outline" onClick={changeFolder}>
              Choose another folder
            </Button>
            <Button variant="ghost" onClick={cancel}>
              Cancel
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export function MinecraftFolderImport({ api, done, cancel }: Props) {
  const title = useId();
  const request = useRef<string | undefined>(undefined);
  const [review, setReview] = useState<Review>();
  const action = useAction();
  const stop = () => {
    if (request.current) void api.cancelMinecraftFolder(request.current).catch(() => {});
    request.current = undefined;
  };
  useEffect(
    () => () => {
      if (request.current) void api.cancelMinecraftFolder(request.current).catch(() => {});
    },
    [api],
  );

  function choose() {
    void action.run(async () => {
      request.current = crypto.randomUUID();
      const preview = await api.previewMinecraftFolder(request.current);
      if (preview) setReview(preview);
    });
  }
  return (
    <section className="form-panel mc-journey stack" aria-labelledby={title}>
      <h1 id={title}>Import Minecraft instance folder</h1>
      {review ? (
        <FolderReview
          api={api}
          done={done}
          review={review}
          stop={stop}
          cancel={() => {
            stop();
            cancel();
          }}
          changeFolder={() => {
            stop();
            setReview(undefined);
          }}
        />
      ) : (
        <>
          <p>
            Close Minecraft first. Launcher reads the original folder and lets you choose files for an independent copy.
          </p>
          <div className="mc-review">
            <FolderOpen aria-hidden="true" />
            <div>
              <strong>Prism</strong>
              <p>Choose the folder containing mmc-pack.json and .minecraft.</p>
              <p>
                <strong>PCL or HMCL</strong>
              </p>
              <p>
                Choose one isolated version folder containing the game data. You can match the exact version manually.
              </p>
            </div>
          </div>
          <p className="muted">
            Supports Java worlds, mod JARs, selected settings and resource pack ZIPs. Launcher accounts, logs, Java,
            libraries and startup hooks stay behind. Bedrock, snapshots and custom loaders are unsupported.
          </p>
          <Failure error={action.error} />
          {action.pending && <Pending>Checking instance files and SHA-256…</Pending>}
          <div className="actions">
            <Button disabled={action.pending} onClick={choose}>
              <FolderOpen aria-hidden="true" /> Choose instance folder
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                stop();
                cancel();
              }}
            >
              Cancel
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
