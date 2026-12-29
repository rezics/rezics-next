import {
  isActiveMinecraftPreparation,
  minecraftLoaderNames,
  type Instance,
  type MinecraftModelPreview,
  type MinecraftModelsDesktopApi,
  type MinecraftModelToggle,
  type MinecraftPreparation,
} from '@rezics/launcher-contract';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { MetaLine } from '@rezics/ui/meta-line';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { FileArchive, Folder, FolderOpen, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Failure, Pending, useAction, useRemote } from '../../renderer/actions';

type Props = {
  api: MinecraftModelsDesktopApi;
  instance: Instance;
  running: boolean;
  sessionActive?: boolean;
  preparation: MinecraftPreparation | undefined;
  providerId?: string;
  selectPanel?: (panel: string, focusId: string) => void;
};
type Review = MinecraftModelPreview & { token: string };
const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const size = (bytes: number) =>
  bytes < 1024
    ? bytes + ' B'
    : bytes < 1024 ** 2
      ? amount.format(bytes / 1024) + ' KiB'
      : amount.format(bytes / 1024 ** 2) + ' MiB';

function Confirmation({
  plan,
  pending,
  apply,
  cancel,
}: {
  plan: Review;
  pending: boolean;
  apply: () => void;
  cancel: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const verb = plan.action === 'import' ? 'Import' : plan.action === 'enable' ? 'Enable' : 'Disable';
  return (
    <section
      className="grid min-w-0 gap-2 rounded-lg bg-muted/40 p-3 wrap-anywhere"
      aria-label="Review resource change"
    >
      <h3 ref={heading} tabIndex={-1}>
        {verb} <bdi>{plan.modelId}</bdi>?
      </h3>
      {plan.title && (
        <strong>
          <bdi>{plan.title}</bdi>
        </strong>
      )}
      <MetaLine
        items={[
          plan.authors?.join(', '),
          size(plan.bytes),
          plan.format.toUpperCase(),
          plan.entries && plan.entries + (plan.entries === 1 ? ' file' : ' files'),
        ]}
      />
      <p className="muted">
        {plan.action === 'import' ? 'Copy to' : 'Rename to'}{' '}
        <code>
          <bdi>
            {plan.provider.folder}/{plan.name}
          </bdi>
        </code>
      </p>
      <p className="muted">
        {plan.provider.title} · {plan.mod.version} · <bdi>{plan.mod.name}</bdi>
      </p>
      {plan.action !== 'disable' && (
        <p className="text-sm">
          {plan.format === 'ysm'
            ? 'This encrypted model stays intact. Launcher cannot verify its contents, permissions or required YSM version.'
            : 'The ZIP stays packed. Check compatibility in Minecraft.'}{' '}
          Only use resources you trust and have permission to use.
        </p>
      )}
      <NativeDisclosure label="SHA-256 checksum">
        <code className="select-text text-xs wrap-anywhere">{plan.sha256}</code>
      </NativeDisclosure>
      <div className="actions">
        <Button size="sm" disabled={pending} onClick={apply}>
          {verb} {plan.provider.format === 'ysm' ? 'model' : 'resource'}
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={cancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

export function MinecraftModelsPanel(props: Props) {
  if (!props.instance.minecraft) return null;
  if (props.running || props.sessionActive || isActiveMinecraftPreparation(props.preparation)) {
    return (
      <p role="status" className="muted">
        {props.running || props.sessionActive
          ? 'Close Minecraft to manage mod resources.'
          : 'Wait for Minecraft preparation to finish.'}
      </p>
    );
  }
  return <Resources key={props.instance.id + '/' + (props.providerId ?? 'ysm')} {...props} />;
}

function Resources({ api, instance, providerId = 'ysm', selectPanel }: Props) {
  const { id, minecraft } = instance;
  const listing = useRemote(useCallback(() => api.readMinecraftModels(id, providerId), [api, id, providerId]));
  const action = useAction();
  const [review, setReview] = useState<Review>();
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const request = useRef<string | undefined>(undefined);
  const trigger = useRef<HTMLElement | null>(null);
  useLoadingFeedback(listing.pending || action.pending);
  useEffect(
    () => () => {
      if (request.current) void api.cancelMinecraftModel(request.current).catch(() => {});
    },
    [api],
  );
  useEffect(() => {
    if (!action.pending && !listing.pending && !review && trigger.current) {
      trigger.current.focus();
      trigger.current = null;
    }
  }, [action.pending, listing.pending, review]);
  const locked = action.pending || listing.pending || !!listing.error || !!review;
  const data = listing.data;
  const files = data?.files ?? [];
  const active = data?.mods.filter((mod) => mod.enabled) ?? [];
  const filter = query.trim().toLowerCase();
  const visible = files.filter((file) => (file.name + ' ' + file.modelId).toLowerCase().includes(filter));
  const ysm = providerId === 'ysm';
  const vanilla = minecraft?.loader === 'vanilla';
  const ready = active.length === 1 && !vanilla;
  const noun = ysm ? 'model' : 'resource';

  function preview(change?: MinecraftModelToggle) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    void action.run(async () => {
      const key = crypto.randomUUID();
      request.current = key;
      setNotice('');
      try {
        const result = await api.previewMinecraftModel(id, providerId, key, change);
        if (result && request.current === key) setReview(result);
        else request.current = undefined;
      } catch (error) {
        request.current = undefined;
        listing.reload();
        throw error;
      }
    });
  }
  function cancel() {
    const key = request.current;
    request.current = undefined;
    setReview(undefined);
    if (key) void api.cancelMinecraftModel(key).catch(() => {});
  }
  function apply(plan: Review) {
    void action.run(async () => {
      try {
        const applied =
          plan.action === 'import'
            ? await api.importMinecraftModel(plan.token)
            : await api.setMinecraftModelEnabled(plan.token);
        if (applied) {
          setNotice(plan.modelId + (plan.action === 'disable' ? ' disabled.' : ' enabled. Check it in Minecraft.'));
          if (plan.action === 'import') setQuery('');
        }
      } finally {
        request.current = undefined;
        setReview(undefined);
        listing.reload();
      }
    });
  }

  return (
    <section
      className="grid min-w-0 gap-3 wrap-anywhere"
      aria-label={ysm ? 'Yes Steve Model resources' : 'Mod resources'}
    >
      <div className="section-heading">
        <h2>{data?.provider.title ?? (ysm ? 'Yes Steve Model' : 'Mod resources')}</h2>
        <span className="muted">
          {instance.name} · Minecraft {minecraft?.version} · {minecraft && minecraftLoaderNames[minecraft.loader]}
        </span>
      </div>
      <Failure error={listing.error} retry={listing.reload} />
      <Failure error={action.error} />
      {listing.pending && !data && <Pending>Reading installed mods and resources…</Pending>}
      {data && (
        <>
          <div className="grid min-w-0 gap-1">
            {ready ? (
              <div className="actions">
                <Badge variant="secondary">Mod enabled</Badge>
                <MetaLine items={[data.provider.modId, active[0]!.version, active[0]!.name]} />
              </div>
            ) : (
              <div className="section-heading">
                <p className="text-sm" role="status">
                  {vanilla
                    ? 'Vanilla Minecraft cannot load mods. Choose a compatible loader first.'
                    : active.length > 1
                      ? 'Multiple copies of this mod are active. Keep one enabled in Mods.'
                      : data.mods.length
                        ? data.provider.title + ' is disabled. Enable it in Mods before changing resources.'
                        : 'No compatible ' +
                          data.provider.modId +
                          ' mod detected. Find a build for this instance in Mods.'}
                </p>
                {selectPanel && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      vanilla
                        ? selectPanel('version', 'minecraft-version-change-heading')
                        : selectPanel('mods', data.mods.length ? 'installed-packages' : 'browse-packages')
                    }
                  >
                    {vanilla ? 'Change loader' : 'Open Mods'}
                  </Button>
                )}
              </div>
            )}
            <p className="muted">
              <code>{data.provider.folder}</code>
            </p>
            {ysm && (
              <NativeDisclosure label="Using custom models">
                <p>
                  Choose a local .ysm file or a model ZIP for singleplayer. Open the model menu with{' '}
                  {minecraft?.loader === 'fabric' ? 'Y' : 'Alt + Y'} by default. Newer models may require a newer YSM
                  release.
                </p>
                <p className="mt-2">
                  Only the server operator can install server models. Authorized, built-in, cached and exported models
                  stay separate. Folder models are read-only.
                </p>
              </NativeDisclosure>
            )}
          </div>
          {!review && (
            <div className="actions">
              <Button size="sm" disabled={!ready || locked} onClick={() => preview()}>
                <FileArchive aria-hidden="true" />
                Choose {noun}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!data.exists || locked}
                onClick={() => void action.run(() => api.openMinecraftModelsFolder(id, providerId))}
              >
                <FolderOpen aria-hidden="true" />
                Open folder
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={listing.pending || action.pending}
                onClick={() => {
                  setNotice('');
                  listing.reload();
                }}
              >
                <RefreshCw aria-hidden="true" />
                Refresh
              </Button>
            </div>
          )}
          {review && (
            <Confirmation plan={review} pending={action.pending} apply={() => apply(review)} cancel={cancel} />
          )}
          {action.pending && (
            <div className="actions">
              <Pending>
                {review ? 'Applying reviewed change…' : request.current ? 'Checking resource…' : 'Opening folder…'}
              </Pending>
              {request.current && !review && (
                <Button size="sm" variant="ghost" onClick={cancel}>
                  Cancel
                </Button>
              )}
            </div>
          )}
          {notice && (
            <p role="status" className="muted">
              {notice}
            </p>
          )}
          {files.length ? (
            <>
              <div className="section-heading">
                <span className="muted">
                  {files.length} {noun}
                  {files.length === 1 ? '' : 's'} ·{' '}
                  {files.filter((file) => file.enabled && file.owner !== 'blocked').length} enabled
                </span>
                <Input
                  name="modelFilter"
                  type="search"
                  className="h-8 max-w-64"
                  placeholder="Filter by file or ID"
                  aria-label="Filter resources"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              {!visible.length && <p className="muted">No matching resources.</p>}
              <ul className="rows" aria-label="Local resources">
                {visible.map((file) => (
                  <li key={file.name} className="row-content row-item">
                    <div className="row-text">
                      <strong>
                        <bdi>{file.modelId}</bdi>
                      </strong>
                      <MetaLine
                        className="muted"
                        items={[
                          file.name,
                          file.format.toUpperCase(),
                          file.bytes && size(file.bytes),
                          file.owner === 'blocked' && file.reason,
                        ]}
                      />
                    </div>
                    <div className="actions">
                      {file.format === 'folder' && <Folder aria-hidden="true" className="size-4" />}
                      <Badge variant={file.enabled ? 'secondary' : 'outline'}>
                        {file.owner === 'blocked' ? 'Unavailable' : file.enabled ? 'Enabled' : 'Disabled'}
                      </Badge>
                      {file.owner === 'local' ? (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={locked || !ready}
                          aria-label={(file.enabled ? 'Disable ' : 'Enable ') + file.name}
                          onClick={() => preview({ name: file.name, revision: file.revision, enabled: !file.enabled })}
                        >
                          {file.enabled ? 'Disable' : 'Enable'}
                        </Button>
                      ) : (
                        <Badge variant="outline">{file.owner === 'pack' ? 'Managed by modpack' : 'Read-only'}</Badge>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="muted">No custom {noun}s in this instance yet.</p>
          )}
        </>
      )}
    </section>
  );
}
