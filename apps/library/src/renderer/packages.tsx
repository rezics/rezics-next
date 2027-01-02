import { useGameText } from './game-text';
import { OffsetPageNavigation } from '@rezics/ui/page-navigation';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { firstPickerPage, pickerPages } from '@rezics/ui/entity-picker-pages';
import { Identifier } from './identifier';
import type {
  CatalogRelease,
  Instance,
  InstalledOverlayExtension,
  InstalledPackage,
  MinecraftSelection,
  MinecraftModStatePreview,
  ModrinthProject,
  PackageKind,
} from '@rezics/launcher-contract';
import { overlayPanelLimit } from '@rezics/launcher-contract';
import { EmptyState } from '@rezics/ui/empty-state';
import { MetaLine } from '@rezics/ui/meta-line';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { ArrowDown, ArrowUp, ChevronRight, Download, Package, Search } from 'lucide-react';
import type { FormEvent, ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useId, useLayoutEffect, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pager, Pending, useAction, useCatalogueRead, usePaging, useRemote } from './actions';
import { InstalledReleaseCatalogue } from './installed-release-catalogue';
import { useOnlineCatalogue } from './library-mode';
import { ConfirmAction } from './confirm-action';
import { FabricRequirements } from '../plugins/minecraft/fabric-requirements';
import { allMods, modInventory, ModDetails, ModFilters } from '../plugins/minecraft/mod-inventory';
import { MinecraftJarImport } from '../plugins/minecraft/jar-review';
import { Workshop, WorkshopProvider, Subscribe } from '../plugins/minecraft/workshop';
import { ModUpdates } from '../plugins/minecraft/mod-updates';
import { MinecraftModFolderPanel } from '../plugins/minecraft/mod-folder';
import { OpenSourceReleaseReview, openSourceTarget, type OpenSourceReviewApi } from './open-source-release-review';
import { CatalogInstallReview, ModrinthInstallReview } from './package-install-review';

export type PackagesApi = Pick<
  DesktopApi,
  | 'duplicateMinecraft'
  | 'listInstances'
  | 'listInstalled'
  | 'setPackageEnabled'
  | 'uninstallPackage'
  | 'listPackages'
  | 'listReleases'
  | 'previewCatalogInstall'
  | 'installReviewedCatalogPackage'
  | 'cancelPackageInstall'
  | 'onPackageInstallProgress'
  | 'listOverlayExtensions'
  | 'repairOverlayExtension'
  | 'reorderOverlayExtensions'
  | 'searchMods'
  | 'modVersions'
  | 'previewModInstall'
  | 'installMod'
  | 'previewModState'
  | 'applyModState'
  | 'readMinecraftModFolder'
  | 'setMinecraftManualModEnabled'
  | 'openMinecraftModFolder'
  | 'onModFolderChanged'
  | 'onExtensionsChanged'
  | 'repairMod'
  | 'previewMinecraftJar'
  | 'confirmMinecraftJar'
  | 'cancelMinecraftJar'
>;

type PackagesProps = { api: PackagesApi } & (
  | { instanceId?: never; minecraft?: never }
  | {
      instanceId: string;
      running?: boolean;
      target?: string;
      instanceName: string;
      openCopy?: ((instance: Instance) => void) | undefined;
      resolveLaunchIssue?: ((kind: 'mods') => Promise<void>) | undefined;
      minecraft: Exclude<MinecraftSelection, { loader: 'vanilla' }> & { prepared: boolean };
    }
);
type ListedPackage = InstalledPackage &
  Partial<Pick<InstalledOverlayExtension, 'revision' | 'orderRevision' | 'visible'>>;

export function Packages(props: PackagesProps) {
  const { instanceId, minecraft } = props;
  const list = <PackageList key={JSON.stringify([instanceId, minecraft?.version, minecraft?.loader])} {...props} />;
  if (instanceId && minecraft?.loader === 'fabric')
    return (
      <WorkshopProvider key={instanceId} instanceId={instanceId}>
        {list}
      </WorkshopProvider>
    );
  return list;
}

function PackageList(props: PackagesProps) {
  const { api, instanceId, minecraft } = props;
  const online = useOnlineCatalogue();
  const load = useCallback(
    (): Promise<ListedPackage[]> => (instanceId ? api.listInstalled(instanceId) : api.listOverlayExtensions()),
    [api, instanceId],
  );
  const installed = useRemote(load);
  const loadFolder = useCallback(
    () => (instanceId ? api.readMinecraftModFolder(instanceId) : Promise.resolve(null)),
    [api, instanceId],
  );
  const folder = useRemote(loadFolder);
  const reloadFolder = folder.reload;
  const reloadInstalled = installed.reload;
  const refreshInstalled = useCallback(() => {
    reloadInstalled();
    if (instanceId) reloadFolder();
  }, [instanceId, reloadFolder, reloadInstalled]);
  useEffect(() => {
    if (!instanceId) return api.onExtensionsChanged(refreshInstalled);
    const stop = api.onModFolderChanged((changedInstanceId) => {
      if (changedInstanceId === instanceId) refreshInstalled();
    });
    window.addEventListener('focus', refreshInstalled);
    return () => {
      stop();
      window.removeEventListener('focus', refreshInstalled);
    };
  }, [api, instanceId, refreshInstalled]);
  const reorder = useAction();
  const loaded = installed.data ?? [];
  const orderRevision = loaded[0]?.orderRevision;
  const outsideOverlay = new Set(
    loaded.filter(({ enabled, fileIssue, visible }) => enabled && !fileIssue && visible === false).map(({ id }) => id),
  );
  const [browse, setBrowse] = useState(false);
  const [importing, setImporting] = useState(false);
  const importer = useRef<HTMLButtonElement>(null);
  const [filter, setFilter] = useState(allMods);
  const [notice, setNotice] = useState('');
  const [repaired, setRepaired] = useState<InstalledPackage>();
  const browsing = browse && online.visible;
  const inventory = modInventory(loaded, folder.error || folder.pending ? undefined : folder.data, filter);
  const target = minecraft ? (props.target ?? `Minecraft ${minecraft.version} · ${minecraft.loader}`) : undefined;
  const locked = !!instanceId && (props.running === true || installed.pending || !!installed.error);
  const checks = inventory.managed.filter((item) => item.source !== 'rezics' || minecraft?.loader === 'fabric');

  const resolveLaunchIssue = props.instanceId ? props.resolveLaunchIssue : undefined;
  useEffect(() => {
    if (!repaired || installed.pending || !installed.data || installed.error) return;
    setRepaired(undefined);
    const current = installed.data.find(
      (item) => item.id === repaired.id && item.releaseId === repaired.releaseId && item.version === repaired.version,
    );
    if (!current || current.fileIssue) return;
    setNotice('Repaired ' + current.title + ' ' + current.version + ' in ' + target + '.');
    document.getElementById('installed-packages')?.focus();
    if (repaired.enabled && !inventory.blocking) void resolveLaunchIssue?.('mods');
  }, [resolveLaunchIssue, installed.data, installed.pending, installed.error, repaired, target, inventory.blocking]);

  function installedMod() {
    setFilter(allMods);
    setNotice('Installed the reviewed release in ' + target + '.');
    refreshInstalled();
  }

  function moveOverlay(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (!orderRevision || installed.pending || target < 0 || target >= loaded.length) return;
    const ids = loaded.map(({ id }) => id);
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    void reorder.run(async () => {
      try {
        await api.reorderOverlayExtensions(ids, orderRevision);
      } finally {
        reloadInstalled();
      }
    });
  }

  const modrinth = instanceId && (
    <ModrinthBrowser
      api={api}
      instanceId={instanceId}
      target={target}
      installed={loaded}
      locked={locked}
      onInstall={installedMod}
    />
  );
  const catalog = (
    <CatalogBrowser
      api={api}
      kind={instanceId ? 'minecraft-mod' : 'overlay-panel'}
      instanceId={instanceId}
      gameVersion={minecraft?.version}
      target={target}
      installed={loaded}
      locked={locked}
      onInstall={instanceId ? installedMod : refreshInstalled}
    />
  );

  const viewInstalled = useRef(false);
  const installNotice = notice && (
    <div className="actions">
      <p role="status" className="muted wrap-anywhere">
        {notice}
      </p>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setNotice('');
          setFilter(allMods);
          if (browsing) {
            viewInstalled.current = true;
            setBrowse(false);
          } else document.getElementById('installed-packages')?.focus();
        }}
      >
        View installed mods
      </Button>
    </div>
  );

  return (
    <div className="stack">
      {instanceId && minecraft ? (
        <section className="grid min-w-0 gap-3" aria-label="Add mods">
          <div className="actions">
            <Dialog
              open={browsing}
              onOpenChange={(open) => {
                if (open) {
                  viewInstalled.current = false;
                  if (!online.visible) online.open?.();
                  setNotice('');
                }
                setBrowse(open);
              }}
            >
              <DialogTrigger disabled={importing || (!online.visible && !online.open)} render={<Button />}>
                <Search aria-hidden="true" />
                {online.visible ? 'Find mods' : 'Browse mods online'}
              </DialogTrigger>
              <DialogContent
                finalFocus={() => (viewInstalled.current ? document.getElementById('installed-packages') : true)}
                className="max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto overscroll-contain sm:max-w-3xl"
              >
                <DialogTitle className="pe-6 leading-snug wrap-anywhere">
                  Find mods for <bdi>{target}</bdi>
                </DialogTitle>
                {browsing && installNotice}
                {minecraft.loader === 'fabric' ? (
                  <Tabs defaultValue="modrinth">
                    <TabsList aria-label="Mod source">
                      <TabsTrigger value="modrinth">Modrinth</TabsTrigger>
                      <TabsTrigger value="rezics">REZICS</TabsTrigger>
                    </TabsList>
                    <TabsContent value="modrinth">{modrinth}</TabsContent>
                    <TabsContent value="rezics">
                      <p className="muted">Check each Fabric release for Minecraft {minecraft.version}.</p>
                      {catalog}
                    </TabsContent>
                  </Tabs>
                ) : (
                  modrinth
                )}
              </DialogContent>
            </Dialog>
            <Button
              ref={importer}
              variant="outline"
              disabled={locked || importing}
              aria-haspopup="dialog"
              onClick={() => {
                setNotice('');
                setImporting(true);
              }}
            >
              <Download aria-hidden="true" /> Import JAR
            </Button>
            {!online.visible && !online.open && <span className="muted">Reconnect for provider downloads.</span>}
          </div>
          {!browsing && installNotice}
          {importing && (
            <MinecraftJarImport
              trigger={importer}
              api={api}
              locked={locked}
              minecraft={minecraft}
              instanceId={instanceId}
              instanceName={props.instanceName}
              close={() => setImporting(false)}
              installed={(review) => {
                setImporting(false);
                setNotice('Installed and enabled ' + review.title + ' ' + review.version + ' in ' + target + '.');
                setFilter(allMods);
                refreshInstalled();
              }}
            />
          )}
        </section>
      ) : (
        (online.visible || online.open) && (
          <section className="stack" aria-labelledby="browse-packages">
            <h2 id="browse-packages">Browse Overlay panels</h2>
            {!online.visible && online.open && (
              <Button variant="outline" className="self-start" onClick={online.open}>
                Browse Overlay panels online
              </Button>
            )}
            {online.visible && catalog}
          </section>
        )
      )}
      <section className="stack" aria-labelledby="installed-packages">
        <div className="section-heading">
          <h2 id="installed-packages" tabIndex={-1}>
            {instanceId ? 'Installed mods' : 'Installed Overlay panels'}
          </h2>
        </div>
        {installed.pending && !installed.data && <Pending>Loading installed packages…</Pending>}
        <Failure error={installed.error} retry={refreshInstalled} />
        <Failure error={reorder.error} />
        {outsideOverlay.size > 0 && (
          <p className="muted">
            Overlay shows the first {overlayPanelLimit} usable enabled panels. Move a panel up to show it earlier.
          </p>
        )}
        {instanceId && minecraft?.loader === 'fabric' && (
          <Workshop
            api={api}
            instanceId={instanceId}
            name={props.instanceName}
            game={minecraft}
            items={loaded}
            folder={folder.pending || folder.error ? undefined : folder.data}
            locked={locked}
            open={props.openCopy}
            done={installedMod}
            online={online.visible}
          />
        )}
        {instanceId && inventory.total > 0 && <ModFilters inventory={inventory} filter={filter} change={setFilter} />}
        {instanceId && minecraft && target && online.visible && !installed.pending && !installed.error && (
          <ModUpdates
            key={JSON.stringify([
              instanceId,
              minecraft.version,
              minecraft.loader,
              checks.map(({ id, releaseId, enabled, version }) => [id, releaseId, enabled, version]),
            ])}
            api={api}
            instanceId={instanceId}
            target={target}
            gameVersion={minecraft.version}
            items={checks}
            locked={locked}
            done={installedMod}
          />
        )}
        {installed.data &&
          !installed.error &&
          !inventory.total &&
          !folder.data?.files.length &&
          !folder.pending &&
          !folder.error && (
            <EmptyState
              density="compact"
              headingLevel={3}
              title={
                instanceId
                  ? 'No mods yet. Find a compatible release or import a JAR.'
                  : 'No Overlay panels installed yet.'
              }
            />
          )}
        <ul className="rows">
          {(instanceId ? inventory.managed : loaded).map((item, index) => (
            <InstalledRow
              requirements={<FabricRequirements info={inventory.fabricByName.get(item.modDetails?.fileName ?? '')} />}
              api={api}
              key={
                instanceId
                  ? JSON.stringify([item.id, item.releaseId, item.version, item.enabled, item.fileIssue])
                  : item.id
              }
              item={item}
              installed={loaded}
              target={target}
              instanceId={instanceId}
              gameVersion={minecraft?.version}
              outsideOverlay={outsideOverlay.has(item.id)}
              orderControls={
                orderRevision &&
                loaded.length > 1 && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="aria-disabled:opacity-50"
                      aria-label={`Move ${item.title} up`}
                      disabled={index === 0 || installed.pending || reorder.pending}
                      focusableWhenDisabled
                      onClick={() => moveOverlay(index, -1)}
                    >
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="aria-disabled:opacity-50"
                      aria-label={`Move ${item.title} down`}
                      disabled={index === loaded.length - 1 || installed.pending || reorder.pending}
                      focusableWhenDisabled
                      onClick={() => moveOverlay(index, 1)}
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                  </>
                )
              }
              editable={!instanceId || online.visible}
              locked={locked}
              onChange={refreshInstalled}
              onRepaired={setRepaired}
            />
          ))}
        </ul>
      </section>
      {instanceId && (
        <MinecraftModFolderPanel
          target={target ?? props.instanceName}
          visibleFiles={inventory.files}
          hasManaged={!installed.error && !installed.pending && loaded.length > 0}
          folder={folder.data}
          error={folder.error}
          pending={folder.pending}
          running={props.running ?? false}
          rescan={refreshInstalled}
          open={() => api.openMinecraftModFolder(instanceId)}
          setEnabled={(...args) => api.setMinecraftManualModEnabled(instanceId, ...args)}
        />
      )}
    </div>
  );
}

function InstalledRow({
  requirements,
  api,
  item,
  installed,
  target,
  instanceId,
  gameVersion,
  outsideOverlay,
  orderControls,
  editable,
  locked,
  onChange,
  onRepaired,
}: {
  api: PackagesApi;
  requirements: ReactNode;
  item: ListedPackage;
  installed: ListedPackage[];
  target: string | undefined;
  instanceId: string | undefined;
  gameVersion: string | undefined;
  outsideOverlay: boolean;
  orderControls: ReactNode;
  editable: boolean;
  locked: boolean;
  onChange: () => void;
  onRepaired: (item: InstalledPackage) => void;
}) {
  const action = useAction();
  const repair = useAction();
  const pending = action.pending || repair.pending;
  const [review, setReview] = useState<MinecraftModStatePreview>();
  const [versionsOpen, setVersionsOpen] = useState(false);
  const overlayRevision = instanceId === undefined ? item.revision : undefined;
  const toggle = useRef<HTMLButtonElement>(null);
  const active = useRef(false);
  useEffect(() => {
    active.current = !locked;
    return () => {
      active.current = false;
    };
  }, [locked]);
  useEffect(() => {
    if (!editable) setVersionsOpen(false);
  }, [editable]);

  function closeReview() {
    setReview(undefined);
    requestAnimationFrame(() => toggle.current?.focus());
  }

  function repairFile(fromFile: boolean) {
    if (!instanceId) return;
    void repair.run(async () => {
      if (await api.repairMod(instanceId, item.id, fromFile)) {
        onRepaired(item);
        onChange();
      }
    });
  }
  function togglePackage() {
    void action.run(async () => {
      const enabled = !item.enabled;
      if (instanceId === undefined) {
        await api.setPackageEnabled(item.id, enabled);
      } else {
        const preview = await api.previewModState(instanceId, item.id, enabled);
        if (!active.current) return;
        if (preview.changes.length > 1) {
          setReview(preview);
          return;
        }
        if (preview.changes.length === 1) {
          await api.applyModState(instanceId, item.id, enabled, preview.revision);
        }
      }
      onChange();
    });
  }

  return (
    <li className="row-item">
      <div className="row-content">
        <Package aria-hidden="true" className="row-icon" />
        <div className="row-text">
          <strong>{item.title}</strong>
          <div className="actions">
            <MetaLine className="muted" items={[item.version, sourceLabel[item.source]]} />
            <Badge variant={item.enabled ? 'secondary' : 'outline'}>{item.enabled ? 'Enabled' : 'Disabled'}</Badge>
            {outsideOverlay && <Badge variant="outline">Outside Overlay limit</Badge>}
            {item.fileIssue && (
              <Badge variant="destructive">
                {instanceId
                  ? fileIssueLabel[item.fileIssue]
                  : item.fileIssue === 'missing'
                    ? 'Missing panel'
                    : 'Damaged panel'}
              </Badge>
            )}
          </div>
        </div>
        <div className="actions">
          {orderControls}
          {editable && item.source !== 'local' && (
            <Dialog open={versionsOpen} onOpenChange={setVersionsOpen}>
              <DialogTrigger
                disabled={pending || !!review}
                aria-label={instanceId ? 'Versions for ' + item.title : undefined}
                render={<Button variant="outline" />}
              >
                {t('Versions', '版本', '版本')}
              </DialogTrigger>
              <DialogContent className="max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto overscroll-contain sm:max-w-2xl">
                <DialogTitle className="pe-6 leading-snug wrap-anywhere">
                  Versions for <bdi>{item.title}</bdi>
                </DialogTitle>
                {item.source === 'rezics' && (
                  <ReleaseVersions
                    title={item.title}
                    packageId={item.id}
                    browser={{
                      kind: instanceId ? 'minecraft-mod' : 'overlay-panel',
                      api,
                      instanceId,
                      gameVersion,
                      target,
                      installed: [item],
                      locked: locked || pending,
                      onInstall: onChange,
                    }}
                  />
                )}
                {instanceId && item.source === 'modrinth' && (
                  <ModrinthVersions
                    api={api}
                    instanceId={instanceId}
                    target={target}
                    project={{ id: item.id.slice('modrinth:'.length), title: item.title }}
                    installedReleaseId={item.releaseId}
                    locked={locked || pending}
                    onInstall={onChange}
                  />
                )}
              </DialogContent>
            </Dialog>
          )}
          {instanceId && item.fileIssue && item.fileIssue !== 'unavailable' && item.modDetails && (
            <>
              <Button variant="outline" disabled={locked || pending || !!review} onClick={() => repairFile(true)}>
                {item.source === 'local' ? 'Choose original JAR' : 'Repair from JAR'}
              </Button>
              {item.source !== 'local' && editable && (
                <Button variant="outline" disabled={locked || pending || !!review} onClick={() => repairFile(false)}>
                  Repair mod
                </Button>
              )}
            </>
          )}
          {overlayRevision && item.fileIssue && (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                void repair.run(async () => {
                  await api.repairOverlayExtension(item.id, overlayRevision);
                  onChange();
                })
              }
            >
              Repair Overlay panel
            </Button>
          )}
          <Button
            ref={toggle}
            aria-label={instanceId ? (item.enabled ? 'Disable ' : 'Enable ') + item.title : undefined}
            variant="outline"
            disabled={locked || pending || !!review || (!item.enabled && Boolean(item.fileIssue))}
            onClick={togglePackage}
          >
            {item.enabled ? 'Disable' : 'Enable'}
          </Button>
          {instanceId ? (
            <ConfirmAction
              label="Uninstall"
              title={`Uninstall ${item.title} ${item.version}?`}
              description={`Remove this managed mod from ${target}. Other instances and manual files stay in place.`}
              destructive
              disabled={locked || pending || !!review}
              confirm={async () => {
                if (!active.current) throw new Error('Wait for the game to close and refresh the mod list.');
                await api.uninstallPackage(item.id, instanceId);
                onChange();
              }}
            />
          ) : (
            <Button
              variant="ghost"
              disabled={locked || pending || !!review}
              onClick={() =>
                void action.run(async () => {
                  await api.uninstallPackage(item.id, instanceId);
                  onChange();
                })
              }
            >
              Uninstall
            </Button>
          )}
        </div>
      </div>
      {requirements}
      {instanceId && <ModDetails item={item} installed={installed} />}
      {instanceId &&
        item.fileIssue &&
        item.fileIssue !== 'unavailable' &&
        (!item.modDetails ? (
          <p className="muted">Mod details are missing. Uninstall and review a fresh installation.</p>
        ) : (
          item.source !== 'local' && (
            <p className="muted">
              Use the exact original JAR to keep this release and its dependencies. Launcher checks the file before
              replacing it.
            </p>
          )
        ))}
      {item.fileIssue === 'unavailable' && (
        <p className="muted">Check the mod file’s permissions and remove any file link before repairing.</p>
      )}
      <Failure error={action.error} />
      {repair.pending && <Pending>Repairing package…</Pending>}
      {item.fileIssue && <Failure error={repair.error} />}
      {instanceId && review && (
        <ModStateReview
          api={api}
          instanceId={instanceId}
          packageId={item.id}
          initial={review}
          target={target}
          locked={locked}
          cancel={closeReview}
          done={() => {
            closeReview();
            onChange();
          }}
        />
      )}
    </li>
  );
}

function ModStateReview({
  api,
  target,
  instanceId,
  packageId,
  initial,
  locked,
  cancel,
  done,
}: {
  api: PackagesApi;
  instanceId: string;
  packageId: string;
  initial: MinecraftModStatePreview;
  target: string | undefined;
  locked: boolean;
  cancel: () => void;
  done: () => void;
}) {
  const action = useAction();
  const [review, setReview] = useState(initial);

  function refresh() {
    void action.run(async () => {
      const updated = await api.previewModState(instanceId, packageId, review.enabled);
      if (!updated.changes.length) done();
      else setReview(updated);
    });
  }

  return (
    <Dialog
      open
      disablePointerDismissal
      onOpenChange={(open) => {
        if (!open && !action.pending) cancel();
      }}
    >
      <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto sm:max-w-xl">
        <DialogTitle>
          {review.enabled ? 'Review enabling required mods' : 'Review disabling dependent mods'}
        </DialogTitle>
        {target && (
          <p className="muted wrap-anywhere">
            <bdi>{target}</bdi>
          </p>
        )}
        <ul className="divide-y divide-border text-sm" aria-label="Affected mods">
          {review.changes.map(({ id, title, version }) => (
            <li key={id} className="py-1.5 wrap-anywhere">
              <MetaLine items={[title, version]} />
            </li>
          ))}
        </ul>
        {action.pending && <Pending>Updating mod state…</Pending>}
        <Failure error={action.error} retry={locked ? undefined : refresh} />
        <div className="actions">
          <Button variant="ghost" disabled={action.pending} onClick={cancel}>
            Cancel
          </Button>
          <Button
            disabled={locked || action.pending || Boolean(action.error)}
            onClick={() =>
              void action.run(async () => {
                await api.applyModState(instanceId, packageId, review.enabled, review.revision);
                done();
              })
            }
          >
            {review.enabled ? 'Enable' : 'Disable'} {review.changes.length}{' '}
            {review.changes.length === 1 ? 'mod' : 'mods'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const sourceLabel = { rezics: 'REZICS', modrinth: 'Modrinth', local: 'Local file' } as const;
const fileIssueLabel = { missing: 'Missing file', damaged: 'Damaged file', unavailable: 'File unavailable' } as const;

type OpenSourceCatalogueApi = Pick<
  DesktopApi,
  'listPackages' | 'listReleases' | 'readInstalledOpenSourceRelease' | 'setGameUpdateChannel'
> &
  OpenSourceReviewApi;

type CatalogBrowserProps =
  | {
      kind: 'native-game';
      api: OpenSourceCatalogueApi;
      instances: Instance[];
      onInstall: (instance: Instance) => void;
    }
  | {
      kind: Exclude<PackageKind, 'native-game'>;
      api: PackagesApi;
      instanceId: string | undefined;
      gameVersion: string | undefined;
      target?: string | undefined;
      installed: InstalledPackage[];
      locked: boolean;
      onInstall: () => void;
    };

export function OpenSourceGames({
  api,
  instances,
  onInstall,
  installedRelease,
}: {
  api: OpenSourceCatalogueApi;
  instances: Instance[];
  onInstall: (instance: Instance) => void;
  installedRelease?: { instance: Instance; back: () => void };
}) {
  const t = useGameText();
  return (
    <section className="stack" aria-labelledby="open-source-games-heading">
      <h2 id="open-source-games-heading">{t('Open-source games', '开源游戏', '開源遊戲')}</h2>
      {installedRelease ? (
        <InstalledReleaseCatalogue
          key={installedRelease.instance.id}
          api={api}
          instance={installedRelease.instance}
          copies={instances}
          setChannel={api.setGameUpdateChannel}
          back={installedRelease.back}
          onInstall={onInstall}
        />
      ) : (
        <CatalogBrowser kind="native-game" api={api} instances={instances} onInstall={onInstall} />
      )}
    </section>
  );
}

const catalogSearchLabel: Record<PackageKind, string> = {
  'native-game': 'Search open-source games',
  'overlay-panel': 'Search Overlay panels',
  'minecraft-mod': 'Search REZICS mods',
};

function VersionGroup({ label, pending, children }: { label: string; pending: boolean; children: ReactNode }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  // A new search can leave the old page visible until the new results arrive.
  if (pending && expanded) setExpanded(false);
  const t = useGameText();
  const name = t('Versions for ', '版本列表 · ', '版本清單 · ') + label;
  return (
    <>
      <Button
        className="mb-2 w-full justify-start"
        size="sm"
        variant="ghost"
        aria-expanded={expanded}
        aria-controls={expanded ? id : undefined}
        aria-label={name}
        disabled={pending}
        onClick={() => setExpanded(!expanded)}
      >
        <ChevronRight aria-hidden className={expanded ? 'rotate-90' : ''} />
        Versions
      </Button>
      {expanded && (
        <div id={id} role="group" aria-label={name}>
          {children}
        </div>
      )}
    </>
  );
}

function CatalogBrowser(props: CatalogBrowserProps) {
  const t = useGameText();
  const { api, kind } = props;
  const [query, setQuery] = useState('');
  const paging = usePaging();
  const { cursor } = paging;
  const load = useCallback(() => api.listPackages(kind, query, cursor), [api, kind, query, cursor]);
  const instanceId = 'instanceId' in props ? props.instanceId : undefined;
  const scope = useMemo(() => ({ api, kind, instanceId }), [api, kind, instanceId]);
  const packages = useCatalogueRead(load, scope);
  const next = packages.data?.nextCursor;

  function search(next: string) {
    setQuery(next);
    paging.reset();
    if (next === query && !cursor) packages.reload();
  }

  return (
    <>
      <SearchField
        key={kind}
        search={search}
        placeholder={
          kind === 'native-game'
            ? t(catalogSearchLabel[kind], '搜索开源游戏', '搜尋開源遊戲')
            : catalogSearchLabel[kind]
        }
        suggestions={kind === 'minecraft-mod'}
      />
      {kind === 'minecraft-mod' && packages.pending && !packages.data && <Pending>Searching REZICS…</Pending>}
      <Failure error={packages.error} retry={packages.reload} />
      {!packages.error && packages.data?.items.length === 0 && (
        <EmptyState
          density="compact"
          headingLevel={3}
          title={t('No packages found.', '没有找到软件包。', '找不到套件。')}
        />
      )}
      {!packages.error && packages.data && (
        <ul className="rows" aria-busy={packages.pending || undefined}>
          {packages.data.items.map((item) => (
            <li className="row-item" key={item.id}>
              <div className="row-content">
                <div className="row-text">
                  <strong>{item.title}</strong>
                  <span className="muted">
                    {item.publisher}
                    {item.summary && ` · ${item.summary}`}
                  </span>
                  {props.kind === 'minecraft-mod' && props.installed.some(({ id }) => id === item.id) && (
                    <Badge variant="secondary">{t('Installed here', '已在此安装', '已於此處安裝')}</Badge>
                  )}
                </div>
              </div>
              <VersionGroup pending={packages.pending} label={item.title}>
                <ReleaseVersions browser={props} packageId={item.id} title={item.title} />
              </VersionGroup>
            </li>
          ))}
        </ul>
      )}
      <Pager
        cursor={cursor}
        previous={paging.previous}
        next={!packages.pending && !packages.error && next ? () => paging.next(next) : undefined}
      />
    </>
  );
}

function ReleaseVersions({
  browser,
  packageId,
  title,
}: {
  browser: CatalogBrowserProps;
  packageId: string;
  title: string;
}) {
  const t = useGameText();
  const { api } = browser;
  const locked = browser.kind === 'native-game' ? false : browser.locked;
  const installedReleaseIds = new Set(
    browser.kind === 'native-game'
      ? browser.instances.flatMap(({ openSource }) =>
          openSource?.packageId === packageId ? [openSource.releaseId] : [],
        )
      : browser.installed.filter(({ id }) => id === packageId).map(({ releaseId }) => releaseId),
  );
  const paging = usePaging();
  const { cursor } = paging;
  const load = useCallback(() => api.listReleases(packageId, cursor), [api, packageId, cursor]);
  const scope = useMemo(() => ({ api, packageId }), [api, packageId]);
  const releases = useCatalogueRead(load, scope);
  const [selected, setSelected] = useState<string>();
  const returnFocus = useRef<HTMLButtonElement>(null);
  const page = releases.error ? undefined : releases.data;
  const items = page?.items ?? [];
  const peers = identityPeers(
    items,
    (item) => item.id,
    (item) => [item.version, requirements(item), installedReleaseIds.has(item.id)],
  );
  const next = page?.nextCursor;
  function closeReview() {
    setSelected(undefined);
    returnFocus.current?.focus();
  }
  return (
    <div className="version-list">
      <Failure error={releases.error} retry={releases.reload} />
      {page?.items.length === 0 && (
        <EmptyState
          density="compact"
          headingLevel={4}
          title={t('No releases available.', '没有可用版本。', '沒有可用版本。')}
        />
      )}
      {page && (
        <ul className="rows" aria-busy={releases.pending || undefined}>
          {items.map((release) => {
            const incompatible =
              browser.kind === 'minecraft-mod' &&
              (release.packageId !== packageId ||
                release.compatibility.kind !== 'minecraft-mod' ||
                release.compatibility.loader !== 'fabric' ||
                release.compatibility.gameVersion !== browser.gameVersion);
            const installed = installedReleaseIds.has(release.id);
            return (
              <li key={release.id} className="row-item">
                <div className="row-content">
                  <div className="row-text">
                    <strong>
                      {release.version}
                      {'artifacts' in release &&
                        ' · ' +
                          (release.channel === 'test'
                            ? t('test', '测试', '測試')
                            : release.channel === 'preview'
                              ? t('preview', '预览', '預覽')
                              : t('stable', '稳定', '穩定'))}
                    </strong>
                    {'artifacts' in release && release.changes && (
                      <span className="wrap-anywhere">{release.changes}</span>
                    )}
                    <span className="muted">{requirements(release)}</span>
                    {peers.has(release.id) && (
                      <Identifier value={release.id} label="Release" peers={peers.get(release.id)} />
                    )}
                    {browser.kind === 'minecraft-mod' && release.compatibility.kind === 'minecraft-mod' && (
                      <>
                        {release.compatibility.workshop ? (
                          <>
                            <span className="muted">
                              Licence · <bdi>{release.compatibility.workshop.license}</bdi>
                            </span>
                            <span>
                              Changes · <bdi>{release.compatibility.workshop.changes}</bdi>
                            </span>
                          </>
                        ) : (
                          <span className="muted">Licence and changes not provided</span>
                        )}
                        {!incompatible && <Subscribe title={title} release={release} />}
                      </>
                    )}
                    {browser.kind === 'minecraft-mod' && release.requires.length > 0 && (
                      <span className="muted">Required releases · {release.requires.length}</span>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    ref={selected === release.id ? returnFocus : undefined}
                    aria-label={
                      browser.kind === 'minecraft-mod' && !installed && !incompatible
                        ? 'Review release ' +
                          release.version +
                          (peers.has(release.id) ? ' ' + shortenIdentifier(release.id, peers.get(release.id)) : '')
                        : undefined
                    }
                    aria-haspopup="dialog"
                    aria-disabled={selected === release.id || undefined}
                    disabled={
                      releases.pending ||
                      locked ||
                      incompatible ||
                      installed ||
                      (selected !== undefined && selected !== release.id)
                    }
                    onClick={() => setSelected(release.id)}
                  >
                    {installed
                      ? t('Installed', '已安装', '已安裝')
                      : incompatible
                        ? t('Incompatible', '不兼容', '不相容')
                        : t('Review install', '查看安装', '檢視安裝')}
                  </Button>
                </div>
                {selected === release.id &&
                  (browser.kind === 'native-game' ? (
                    <OpenSourceReleaseReview
                      api={browser.api}
                      packageId={packageId}
                      releaseId={release.id}
                      cancel={closeReview}
                      done={browser.onInstall}
                    />
                  ) : (
                    <CatalogInstallReview
                      api={browser.api}
                      target={browser.target}
                      instanceId={browser.instanceId}
                      packageId={packageId}
                      releaseId={release.id}
                      locked={locked}
                      cancel={closeReview}
                      done={() => {
                        closeReview();
                        browser.onInstall();
                        if (browser.kind === 'overlay-panel') document.getElementById('installed-packages')?.focus();
                      }}
                    />
                  ))}
              </li>
            );
          })}
        </ul>
      )}
      <Pager
        cursor={cursor}
        previous={() => {
          closeReview();
          paging.previous();
        }}
        next={
          !releases.pending && next
            ? () => {
                closeReview();
                paging.next(next);
              }
            : undefined
        }
      />
    </div>
  );
}

function requirements(release: CatalogRelease): string {
  if ('artifacts' in release) return release.artifacts.map(openSourceTarget).join(', ');
  const target = release.compatibility;
  return target.kind === 'overlay-panel'
    ? `Launcher ${target.launcherRange}`
    : `Minecraft ${target.gameVersion} · Fabric`;
}

function ModrinthProjectsPager({
  status,
  previous,
  next,
  first,
  disabled,
}: {
  status: string;
  previous: (() => void) | undefined;
  next: (() => void) | undefined;
  first?: boolean;
  disabled: boolean;
}) {
  const summary = useRef<HTMLSpanElement>(null);
  function move(action?: () => void) {
    if (!action || disabled) return;
    summary.current?.focus();
    action();
  }
  return (
    <nav
      className="actions"
      aria-label="Modrinth projects"
      onKeyDown={(event) => {
        const action = event.key === 'PageDown' ? next : event.key === 'PageUp' ? previous : undefined;
        if (disabled || !action) return;
        event.preventDefault();
        move(action);
      }}
    >
      <span ref={summary} role="status" tabIndex={-1} className="muted">
        {status}
      </span>
      <Button size="sm" variant="outline" disabled={disabled || !previous} onClick={() => move(previous)}>
        {first ? 'First' : 'Previous'} projects
      </Button>
      <Button size="sm" variant="outline" disabled={disabled || !next} onClick={() => move(next)}>
        Next projects
      </Button>
    </nav>
  );
}

function ModrinthBrowser({
  target,
  api,
  instanceId,
  installed,
  locked,
  onInstall,
}: {
  api: PackagesApi;
  instanceId: string;
  target: string | undefined;
  installed: InstalledPackage[];
  locked: boolean;
  onInstall: () => void;
}) {
  const [query, setQuery] = useState('');
  const [position, move] = useState(firstPickerPage);
  const cursor = position.cursors.at(-1);
  const load = useCallback(() => api.searchMods(instanceId, query, cursor), [api, instanceId, query, cursor]);
  const scope = useMemo(() => ({ api, instanceId, query }), [api, instanceId, query]);
  const mods = useCatalogueRead(load, scope);
  const page = mods.data;
  const { previous, following } = pickerPages(position, page?.nextCursor);
  const paged = !!(previous || following || (mods.pending && page));
  const peers = identityPeers(
    page?.items ?? [],
    (mod) => mod.id,
    (mod) => [mod.title],
  );
  return (
    <>
      <SearchField
        placeholder="Search Modrinth"
        suggestions
        search={(next) => {
          move(firstPickerPage);
          if (next === query && !cursor) mods.reload();
          setQuery(next);
        }}
      />
      {paged && (
        <ModrinthProjectsPager
          status={'Page ' + position.number}
          previous={previous && (() => move(previous))}
          next={following && (() => move(following))}
          first={previous?.number === 1 && position.number > 2}
          disabled={mods.pending}
        />
      )}
      {mods.pending && !mods.data && <Pending>Finding compatible Modrinth projects…</Pending>}
      <Failure error={mods.error} retry={mods.reload} />
      {page?.truncated && !mods.pending && (
        <p role="status" className="muted">
          Modrinth has more projects than it can show here. Narrow your search.
        </p>
      )}
      {!mods.error && !page?.truncated && page?.items.length === 0 && (
        <EmptyState
          density="compact"
          headingLevel={3}
          title={cursor ? 'No projects on this page.' : 'No compatible mods found.'}
        />
      )}
      {!mods.error && page && (
        <ul className="rows" aria-busy={mods.pending || undefined}>
          {page.items.map((mod) => (
            <li key={mod.id} className="row-item">
              <div className="row-content">
                <div className="row-text">
                  <strong>{mod.title}</strong>
                  {(paged || peers.has(mod.id)) && <Identifier label="Project" value={mod.id} full />}
                  <span className="muted">{mod.summary}</span>
                  {installed.some(({ id }) => id === 'modrinth:' + mod.id) && (
                    <Badge variant="secondary">Installed here</Badge>
                  )}
                </div>
              </div>
              <VersionGroup pending={mods.pending} label={mod.title + (paged || peers.has(mod.id) ? ' ' + mod.id : '')}>
                <ModrinthVersions
                  api={api}
                  instanceId={instanceId}
                  target={target}
                  project={mod}
                  installedReleaseId={installed.find(({ id }) => id === `modrinth:${mod.id}`)?.releaseId}
                  locked={locked}
                  onInstall={onInstall}
                />
              </VersionGroup>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const versionsPerPage = 12;

function ModrinthVersions({
  api,
  target,
  instanceId,
  project: { id: projectId, title: projectTitle },
  installedReleaseId,
  locked,
  onInstall,
}: {
  api: PackagesApi;
  instanceId: string;
  target: string | undefined;
  project: Pick<ModrinthProject, 'id' | 'title'>;
  installedReleaseId: string | undefined;
  locked: boolean;
  onInstall: () => void;
}) {
  const load = useCallback(() => api.modVersions(instanceId, projectId), [api, instanceId, projectId]);
  const versions = useCatalogueRead(load);
  const [stableOnly, setStableOnly] = useState(false);
  const [filter, setFilter] = useState('');
  const [start, setStart] = useState(0);
  const matches = useMemo(
    () => versions.data?.filter((release) => release.projectId === projectId),
    [versions.data, projectId],
  );
  const peers = useMemo(
    () =>
      identityPeers(
        matches ?? [],
        (item) => item.id,
        (item) => [item.version],
      ),
    [matches],
  );
  const term = filter.trim().toLowerCase();
  const hasPreviews = useMemo(
    () => matches?.some((release) => release.channel && release.channel !== 'release'),
    [matches],
  );
  const releases = useMemo(
    () =>
      !term && !stableOnly
        ? matches
        : matches?.filter(
            (release) =>
              (!stableOnly || release.channel === 'release') &&
              (!term ||
                [release.title, release.version, release.id].some((value) => value.toLowerCase().includes(term))),
          ),
    [matches, stableOnly, term],
  );
  const end = start + versionsPerPage;
  const previous = start > 0 ? () => setStart(start - versionsPerPage) : undefined;
  const next = releases && end < releases.length ? () => setStart(end) : undefined;
  const [selected, setSelected] = useState<string>();
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const rows = list.current;
    // A project opened near the bottom of a narrow panel may otherwise show no choices.
    if (rows?.closest('.row-item')?.contains(rows.ownerDocument.activeElement)) {
      rows.firstElementChild?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }, [releases, start]);
  const returnFocus = useRef<HTMLButtonElement>(null);
  function closeReview() {
    setSelected(undefined);
    returnFocus.current?.focus();
  }
  return (
    <div className="version-list">
      <Failure error={versions.error} retry={versions.reload} />
      {versions.pending && <Pending>Checking compatible versions…</Pending>}
      {matches && (matches.length > versionsPerPage || hasPreviews) && (
        <div className="actions">
          {matches.length > versionsPerPage && (
            <Input
              type="search"
              name="modVersion"
              aria-label={'Filter versions for ' + projectTitle}
              placeholder="Version, title or release ID"
              className="min-w-0 flex-1 basis-48"
              value={filter}
              disabled={!!selected}
              onChange={(event) => {
                setFilter(event.target.value);
                setStart(0);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                const move = event.key === 'PageDown' ? next : event.key === 'PageUp' ? previous : undefined;
                if (!move) return;
                event.preventDefault();
                move();
              }}
            />
          )}
          {hasPreviews && (
            <Button
              size="sm"
              variant="outline"
              disabled={!!selected}
              aria-pressed={stableOnly}
              onClick={() => {
                setStableOnly(!stableOnly);
                setStart(0);
              }}
            >
              Stable releases only
            </Button>
          )}
        </div>
      )}
      {releases && (
        <OffsetPageNavigation
          label="Modrinth versions"
          offset={start}
          size={versionsPerPage}
          total={releases.length}
          onOffsetChange={setStart}
          disabled={!!selected}
          pageKeys
        />
      )}
      {releases?.length === 0 && (
        <EmptyState
          density="compact"
          headingLevel={4}
          title={
            term
              ? 'No matching versions.'
              : stableOnly
                ? 'No stable release in these results.'
                : 'No compatible releases.'
          }
        />
      )}
      <ul
        className="rows"
        ref={list}
        aria-label={'Versions for ' + projectTitle}
        aria-busy={versions.pending || undefined}
      >
        {releases?.slice(start, end).map((release) => (
          <li key={release.id} className="row-item">
            <div className="row-content">
              <div className="row-text">
                <strong>{release.title}</strong>
                {release.title !== release.version && <span className="muted">{release.version}</span>}
                {(peers.has(release.id) || release.id.toLowerCase() === term) && (
                  <Identifier
                    value={release.id}
                    label="Release"
                    peers={peers.get(release.id)}
                    full={release.id.toLowerCase() === term}
                  />
                )}
                {release.channel && (
                  <Badge variant={release.channel === 'release' ? 'outline' : 'secondary'}>
                    {release.channel === 'release' ? 'Stable' : release.channel === 'beta' ? 'Beta' : 'Alpha'}
                  </Badge>
                )}
                {release.id === installedReleaseId && <Badge variant="secondary">Installed</Badge>}
              </div>
              <Button
                variant="outline"
                ref={selected === release.id ? returnFocus : undefined}
                aria-label={
                  'Review release ' +
                  release.version +
                  (peers.has(release.id) ? ' ' + shortenIdentifier(release.id, peers.get(release.id)) : '')
                }
                aria-haspopup="dialog"
                aria-disabled={selected === release.id || undefined}
                disabled={locked || (selected !== undefined && selected !== release.id)}
                onClick={() => setSelected(release.id)}
              >
                {release.id === installedReleaseId ? 'Review current version' : 'Review install'}
              </Button>
            </div>
            {selected === release.id && (
              <ModrinthInstallReview
                api={api}
                instanceId={instanceId}
                versionId={release.id}
                target={target}
                projectId={projectId}
                projectTitle={projectTitle}
                locked={locked}
                cancel={closeReview}
                done={() => {
                  closeReview();
                  onInstall();
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SearchField({
  placeholder,
  search,
  suggestions,
}: {
  placeholder: string;
  search: (query: string) => void;
  suggestions?: boolean;
}) {
  const t = useGameText();
  const fieldId = useId();
  const [query, setQuery] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    search(query.trim());
  }
  return (
    <form role="search" onSubmit={submit}>
      <FieldGroup className="search">
        <Field>
          <FieldLabel className="sr-only" htmlFor={fieldId}>
            {placeholder}
          </FieldLabel>
          <Input
            id={fieldId}
            name="query"
            placeholder={placeholder}
            value={query}
            maxLength={120}
            onChange={(event) => setQuery(event.target.value)}
          />
        </Field>
        <Button variant="outline" type="submit">
          <Search aria-hidden="true" data-icon="inline-start" /> {t('Search', '搜索', '搜尋')}
        </Button>
      </FieldGroup>
      {suggestions && (
        <div className="actions mt-2" aria-label="Suggested mod searches" role="group">
          <span className="muted">Try</span>
          {['Performance', 'Map', 'Inventory', 'Building'].map((term) => (
            <Button
              key={term}
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                setQuery(term);
                search(term);
              }}
            >
              {term}
            </Button>
          ))}
          {!!query && (
            <Button
              variant="ghost"
              size="xs"
              type="button"
              onClick={() => {
                setQuery('');
                search('');
              }}
            >
              Clear search
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
