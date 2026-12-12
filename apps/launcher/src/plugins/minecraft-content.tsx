import {
  isActiveMinecraftPreparation,
  minecraftLoaderVersion,
  type MinecraftSelection,
  type Instance,
  type MinecraftContentDesktopApi,
  type MinecraftContentKind,
  type MinecraftContentPreview,
  type MinecraftPreparation,
} from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { FileArchive, FolderOpen, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Failure, Pending, useAction, useRemote } from '../renderer/actions';
import { useOnlineCatalogue } from '../renderer/launcher-mode';
import { ContentCatalog, fileSize } from './minecraft-content-catalog';

const types = [
  { kind: 'resourcepacks', title: 'Resource packs' },
  { kind: 'shaderpacks', title: 'Shader packs' },
] as const;

export function MinecraftContentPanel({
  api,
  instance,
  running,
  preparation,
}: {
  api: MinecraftContentDesktopApi;
  instance: Instance;
  running: boolean;
  preparation: MinecraftPreparation | undefined;
}) {
  const selection = instance.minecraft;
  if (!selection) return null;
  const preparing = isActiveMinecraftPreparation(preparation);
  return (
    <section className="grid min-w-0 gap-3" aria-label="Resources and shaders">
      <div className="section-heading">
        <h2>Resources &amp; shaders</h2>
        <span className="muted">
          Minecraft {selection.version} · {instance.name}
        </span>
      </div>
      {running || preparing ? (
        <p role="status" className="muted">
          {running ? 'Close Minecraft to manage packs.' : 'Wait for preparation to finish before managing packs.'}
        </p>
      ) : (
        <Tabs
          defaultValue="resourcepacks"
          key={[instance.id, selection.version, selection.loader, minecraftLoaderVersion(selection)].join('/')}
        >
          <TabsList aria-label="Pack type">
            {types.map(({ kind, title }) => (
              <TabsTrigger key={kind} value={kind}>
                {title}
              </TabsTrigger>
            ))}
          </TabsList>
          {types.map(({ kind, title }) => (
            <TabsContent key={kind} value={kind}>
              <PackFolder api={api} id={instance.id} selection={selection} kind={kind} title={title} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </section>
  );
}

function PackFolder({
  api,
  id,
  selection,
  kind,
  title,
}: {
  api: MinecraftContentDesktopApi;
  id: string;
  selection: MinecraftSelection;
  kind: MinecraftContentKind;
  title: string;
}) {
  const load = useCallback(() => api.readMinecraftContent(id, kind), [api, id, kind]);
  const listing = useRemote(load);
  const action = useAction();
  const catalogue = useOnlineCatalogue();
  const [discover, setDiscover] = useState(false);
  if (discover && !catalogue.open) setDiscover(false);
  const [review, setReview] = useState<MinecraftContentPreview & { token: string }>();
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const request = useRef<string | undefined>(undefined);
  const files = listing.data?.files ?? [];
  const filter = query.toLowerCase().trim();
  const visible = filter ? files.filter((file) => file.name.toLowerCase().includes(filter)) : files;
  const locked = action.pending || listing.pending || !!listing.error;
  const shader = kind === 'shaderpacks';
  const label = shader ? 'shader pack' : 'resource pack';

  useEffect(
    () => () => {
      if (request.current) void api.cancelMinecraftContent(request.current).catch(() => {});
    },
    [api],
  );

  function pick() {
    void action.run(async () => {
      setStatus('');
      const current = crypto.randomUUID();
      request.current = current;
      try {
        const result = await api.previewMinecraftContent(id, kind, current);
        if (result && request.current === current) setReview(result);
        else request.current = undefined;
      } catch (error) {
        request.current = undefined;
        throw error;
      }
    });
  }

  function cancel() {
    const pending = request.current;
    request.current = undefined;
    setReview(undefined);
    if (pending) void api.cancelMinecraftContent(pending).catch(() => {});
  }

  function install(token: string) {
    void action.run(async () => {
      try {
        if (await api.importMinecraftContent(token)) {
          setStatus('ZIP added. Select the pack in Minecraft to use it.');
          setQuery('');
        }
      } finally {
        setReview(undefined);
        request.current = undefined;
        listing.reload();
      }
    });
  }

  if (discover && catalogue.visible)
    return (
      <ContentCatalog
        api={api}
        instance={id}
        selection={selection}
        kind={kind}
        close={(added) => {
          setDiscover(false);
          if (added) {
            setQuery('');
            setStatus(
              shader
                ? 'ZIP added. Select the shader in your shader mod’s video settings.'
                : 'ZIP added. Select the pack in Minecraft under Options → Resource Packs.',
            );
          }
          listing.reload();
        }}
      />
    );

  return (
    <div className="grid min-w-0 gap-3 pt-2">
      <p className="muted">
        {shader
          ? 'Shaders need a compatible shader mod such as Iris. Select the pack in the mod’s video settings. Vanilla alone cannot load it.'
          : 'In Minecraft, open Options → Resource Packs, move the pack to Selected and choose Done.'}{' '}
        Disabling hides the ZIP from the game and keeps its files.
      </p>
      {!review && (
        <div className="actions">
          <Button size="sm" disabled={locked} onClick={pick}>
            <FileArchive aria-hidden="true" /> Choose {label} ZIP
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={locked || !catalogue.open}
            onClick={() => {
              catalogue.open?.();
              setStatus('');
              setDiscover(true);
            }}
          >
            <Search aria-hidden="true" /> Find on Modrinth
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={locked || !listing.data?.exists}
            onClick={() => void action.run(() => api.openMinecraftContentFolder(id, kind))}
          >
            <FolderOpen aria-hidden="true" /> Open folder
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={listing.pending || action.pending}
            onClick={() => {
              setStatus('');
              listing.reload();
            }}
          >
            <RefreshCw aria-hidden="true" /> Refresh
          </Button>
        </div>
      )}
      {!catalogue.open && !review && (
        <p className="muted">Reconnect to search Modrinth. Local ZIPs are available offline.</p>
      )}
      {review && (
        <section className="grid min-w-0 gap-2 rounded-lg bg-muted/40 p-3" aria-label="Review ZIP">
          <h3 className="wrap-anywhere">Add {review.name}?</h3>
          <MetaLine
            items={[
              fileSize(review.bytes),
              `${review.files} ${review.files === 1 ? 'file' : 'files'}`,
              ...(review.format ? ['Pack format ' + review.format] : []),
            ]}
          />
          <p className="muted wrap-anywhere">
            Copies the ZIP into {kind}/ without unpacking it. Only use packs you trust. Check compatibility in-game.
          </p>
          <NativeDisclosure label="SHA-256 checksum">
            <code className="text-xs wrap-anywhere">{review.sha256}</code>
          </NativeDisclosure>
          <div className="actions">
            <Button size="sm" disabled={action.pending} onClick={() => install(review.token)}>
              Add {label}
            </Button>
            {!action.pending && (
              <Button size="sm" variant="ghost" onClick={cancel}>
                Cancel
              </Button>
            )}
          </div>
        </section>
      )}
      {action.pending && (
        <div className="actions">
          <Pending>
            {request.current ? (review ? 'Checking and adding ZIP…' : 'Inspecting ZIP…') : 'Updating packs…'}
          </Pending>
          {request.current && (
            <Button size="sm" variant="ghost" onClick={cancel}>
              Cancel
            </Button>
          )}
        </div>
      )}
      <Failure error={action.error} />
      <Failure error={listing.error} retry={listing.reload} />
      {listing.pending && !listing.data && <Pending>Reading local packs…</Pending>}
      {status && (
        <p role="status" className="muted">
          {status}
        </p>
      )}
      {listing.data && !files.length && <p className="muted">No {title.toLowerCase()} in this instance yet.</p>}
      {(files.length > 8 || query) && (
        <Input
          type="search"
          aria-label="Filter local packs"
          placeholder="Filter local packs…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      {filter && !visible.length && <p className="muted">No matching files.</p>}
      {files.length > 0 && (
        <ul className="rows" aria-label={title} aria-busy={listing.pending}>
          {visible.map((file) => (
            <li className="row-item" key={file.name}>
              <div className="row-content">
                <div className="row-text">
                  <strong className="wrap-anywhere">{file.name}</strong>
                  <MetaLine
                    items={[
                      fileSize(file.bytes),
                      file.owner === 'blocked' ? file.reason : file.enabled ? 'Available in-game' : 'Disabled',
                    ]}
                  />
                </div>
                {file.owner === 'pack' ? (
                  <Badge variant="outline">Managed by modpack</Badge>
                ) : (
                  file.owner === 'local' && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={locked || !!review}
                      aria-label={`${file.enabled ? 'Disable' : 'Enable'} ${file.name}`}
                      onClick={() =>
                        void action.run(async () => {
                          setStatus('');
                          try {
                            await api.setMinecraftContentEnabled(id, kind, file.name, !file.enabled, file.revision);
                            setStatus(file.enabled ? 'Pack disabled.' : 'Pack available for selection in Minecraft.');
                          } finally {
                            listing.reload();
                          }
                        })
                      }
                    >
                      {file.enabled ? 'Disable' : 'Enable'}
                    </Button>
                  )
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
