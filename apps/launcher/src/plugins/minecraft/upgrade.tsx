import {
  isEarlierMinecraftRelease,
  minecraftInPlaceUpgradeMessages,
  minecraftLoaderVersion,
  sameMinecraftSelection,
  type Instance,
  type MinecraftJavaPolicy,
  type MinecraftPreparation,
  type MinecraftSelection,
  type MinecraftUpgradeMode,
  type MinecraftWorldVersionRisk,
} from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useCallback, useId, useState } from 'react';
import { Failure, Pending, useAction, useRemote } from '../../renderer/actions';
import { useConnection } from '../../renderer/launcher-mode';
import { ConfirmAction } from '../../renderer/confirm-action';
import {
  exactSelection,
  MinecraftSelectionFields,
  type MinecraftCatalogueApi,
  type MinecraftSelectionDraft,
} from './versions';
import type { DesktopApi } from '../../shared/desktop';
import { MinecraftLaunchProfiles, versionLabel, type LaunchProfileApi } from './launch-profiles';
import { MinecraftJavaChoice } from './java-choice';
import { DownloadSourceChoice, VerifiedDownloads } from './download-source';
import { PreparationProgress, type ReadPreparationApi, useMinecraftPreparation } from './preparation';
import {
  MinecraftWorldCopyReviewDialog,
  MinecraftWorldSelection,
  useMinecraftWorldCopyReview,
  useMinecraftWorlds,
} from './world-selection';

export type MinecraftUpgradeApi = MinecraftCatalogueApi &
  LaunchProfileApi &
  ReadPreparationApi &
  Pick<
    DesktopApi,
    | 'readMinecraftInPlaceUpgradeBlocker'
    | 'previewMinecraftWorldCopy'
    | 'startMinecraftUpgrade'
    | 'chooseMinecraftUpgradeJava'
    | 'listInstances'
    | 'listMinecraftWorlds'
  >;

const copyWorldOptions = [
  { value: 'all', label: 'All worlds' },
  { value: 'selected', label: 'Selected worlds' },
  { value: 'none', label: 'No worlds' },
] as const;

type CopyWorldChoice = (typeof copyWorldOptions)[number]['value'];

function savedCopyWorldChoice(worldIds: readonly string[] | undefined): CopyWorldChoice {
  if (worldIds === undefined) return 'all';
  return worldIds.length > 0 ? 'selected' : 'none';
}

function requestDetails(request: MinecraftPreparation) {
  const { java, worldIds } = request;
  const details = [java ? (java.kind === 'custom' ? 'Custom Java' : 'Managed Java') : 'Instance Java'];
  if (request.upgradeMode === 'copy') {
    details.push(
      worldIds === undefined
        ? 'All worlds'
        : worldIds.length === 0
          ? 'No worlds'
          : worldIds.length + ' selected ' + (worldIds.length === 1 ? 'world' : 'worlds'),
    );
  }
  return details;
}

type VersionProps = {
  api: MinecraftUpgradeApi;
  instance: Instance;
  running: boolean;
  preparation: MinecraftPreparation | undefined;
  openInstance: (instance: Instance) => void;
  selectPanel: (id: string, focus: string) => void;
};

export function MinecraftVersionPage(props: VersionProps) {
  const { instance } = props;
  if (!instance.minecraft) return null;
  const key = JSON.stringify([instance.id, versionLabel(instance.minecraft), instance.minecraft.settings?.java]);
  return <MinecraftUpgradePanel key={key} {...props} instance={{ ...instance, minecraft: instance.minecraft }} />;
}

function MinecraftUpgradePanel({
  api,
  instance,
  running,
  preparation,
  openInstance,
  selectPanel,
}: VersionProps & { instance: Instance & { minecraft: NonNullable<Instance['minecraft']> } }) {
  const id = useId();
  const current = instance.minecraft;
  const [draft, setDraft] = useState<MinecraftSelectionDraft>();
  const [worldChoice, setWorldChoice] = useState<CopyWorldChoice>();
  const [selectedWorlds, setSelectedWorlds] = useState<string[]>([]);
  const [java, setJavaChoice] = useState<MinecraftJavaPolicy>();
  const { source, attempt, active, error, pending, reload } = useMinecraftPreparation(api, instance.id, preparation);
  const upgrade = attempt?.mode === 'upgrade' ? attempt : null;
  const requested = active && upgrade?.selection ? upgrade.selection : current;
  const value = draft ?? {
    version: requested.version,
    loader: requested.loader,
    loaderVersion: minecraftLoaderVersion(requested),
  };
  const selection = exactSelection(value);
  const downgrade = isEarlierMinecraftRelease(value.version, current.version);
  const defaultWorlds = downgrade ? 'none' : 'all';
  const copyWorlds = worldChoice ?? defaultWorlds;
  const runtime = java ?? current.settings?.java;
  const previous = upgrade && (upgrade.state === 'failed' || upgrade.state === 'cancelled') ? upgrade : undefined;
  const resultId = upgrade?.state === 'ready' ? upgrade.resultInstanceId : undefined;
  const action = useAction();
  const worldReview = useMinecraftWorldCopyReview(api);
  const disabled = running || active || action.pending || (pending && !attempt);
  const changed = selection !== undefined && !sameMinecraftSelection(selection, current);
  const inventory = useMinecraftWorlds(api, changed && copyWorlds === 'selected' ? instance.id : undefined);
  const targetVersion = changed && !running && !active ? selection.version : undefined;
  const checkInPlace = useCallback(
    () =>
      targetVersion === undefined
        ? Promise.resolve(undefined)
        : api.readMinecraftInPlaceUpgradeBlocker(instance.id, targetVersion),
    [api, instance.id, targetVersion],
  );
  const inPlace = useRemote(checkInPlace);
  const blocker = inPlace.data;
  const online = useConnection();
  const applyDisabled =
    !online || source.pending || !!source.error || disabled || blocker !== null || inPlace.pending || !!inPlace.error;
  const listed = new Set(inventory.data?.map((world) => world.id));
  const unavailable = inventory.data ? selectedWorlds.filter((id) => !listed.has(id)) : [];
  const copyDisabled =
    !online ||
    source.pending ||
    !!source.error ||
    disabled ||
    !changed ||
    (copyWorlds === 'selected' &&
      (!selectedWorlds.length || inventory.pending || !!inventory.error || !!unavailable.length));
  const copyLabel = downgrade ? 'Prepare downgraded copy' : 'Prepare upgraded copy';
  const downgradeResult = upgrade?.selection && isEarlierMinecraftRelease(upgrade.selection.version, current.version);

  function setRequest(request?: MinecraftPreparation) {
    const target = request?.selection;
    setDraft(
      target
        ? { version: target.version, loader: target.loader, loaderVersion: minecraftLoaderVersion(target) }
        : undefined,
    );
    setJavaChoice(request?.java);
    setWorldChoice(request?.upgradeMode === 'copy' ? savedCopyWorldChoice(request.worldIds) : undefined);
    setSelectedWorlds([...(request?.worldIds ?? [])]);
    document.getElementById('minecraft-version-change-heading')?.focus();
  }

  async function start(
    selection: MinecraftSelection,
    mode: MinecraftUpgradeMode,
    java: MinecraftJavaPolicy | undefined,
    worldIds?: readonly string[],
    confirmation?: MinecraftWorldVersionRisk,
  ) {
    const { settings: _settings, prepared: _prepared, ...source } = current;
    await api.startMinecraftUpgrade(instance.id, selection, mode, worldIds, confirmation, java, source);
    setRequest();
  }

  async function prepareCopy() {
    if (!selection || copyDisabled) return;
    const worldIds = copyWorlds === 'all' ? undefined : copyWorlds === 'none' ? [] : selectedWorlds;
    await worldReview.review({
      instance,
      targetVersion: selection.version,
      worldIds,
      label: downgrade ? copyLabel : 'Prepare separate copy',
      copy: (confirmation) => start(selection, 'copy', java, worldIds, confirmation),
    });
  }

  return (
    <section className="stack" aria-labelledby="minecraft-version-change-heading">
      <h2 id="minecraft-version-change-heading" tabIndex={-1}>
        Change Minecraft version
      </h2>
      {current.prepared && !active && !running && (
        <MinecraftLaunchProfiles
          api={api}
          instanceId={instance.id}
          openInstallation={() => selectPanel('overview', 'minecraft-preparation-heading')}
        />
      )}
      {previous?.selection && previous.upgradeMode && selection && !changed && (
        <section className="grid min-w-0 gap-2 rounded-lg bg-muted/60 p-3 text-sm" aria-label="Previous version change">
          <h3 className="font-semibold">
            {previous.upgradeMode === 'copy' ? 'Separate copy' : 'In-place change'}{' '}
            {previous.interrupted ? 'interrupted' : previous.state}
          </h3>
          <MetaLine items={[versionLabel(previous.selection), ...requestDetails(previous)]} />
          <VerifiedDownloads attempt={previous} />
          {previous.error && <p className="wrap-anywhere">{previous.error}</p>}
          <p className="wrap-anywhere">
            <strong>{versionLabel(current)}</strong> is still selected. Your worlds and mods stay here.{' '}
            {current.prepared ? 'Play uses this version.' : 'Prepare it in Overview before playing.'}
          </p>
          <div className="actions">
            <Button variant="outline" size="sm" disabled={disabled} onClick={() => setRequest(previous)}>
              Review last request
            </Button>
            <Button variant="ghost" size="sm" onClick={() => selectPanel('settings', 'minecraft-settings-heading')}>
              Current Java settings
            </Button>
            {!current.prepared && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => selectPanel('overview', 'minecraft-preparation-heading')}
              >
                Open installation
              </Button>
            )}
          </div>
        </section>
      )}
      {(!selection || changed) && (
        <div className="section-heading">
          <MetaLine items={[`Current · ${versionLabel(current)}`]} />

          <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setRequest()}>
            Reset to current version
          </Button>
        </div>
      )}
      <FieldGroup className="max-w-3xl">
        <MinecraftSelectionFields
          api={api}
          id={id}
          value={value}
          installed={current.prepared && !!selection && !changed}
          disabled={disabled}
          change={(next) => {
            if (
              next.version !== value.version ||
              next.loader !== value.loader ||
              next.loaderVersion !== value.loaderVersion
            )
              setJavaChoice(undefined);
            if (downgrade !== isEarlierMinecraftRelease(next.version, current.version)) {
              setWorldChoice(undefined);
              setSelectedWorlds([]);
            }
            setDraft(next);
          }}
        />
      </FieldGroup>
      {changed && !online && (
        <p role="status" className="text-sm">
          Reconnect to prepare a copy or apply version changes.
        </p>
      )}
      {changed && (
        <p className="text-sm text-muted-foreground">
          A separate copy gets the worlds you choose, without mods or modpack files. Applying here backs up existing
          worlds and requires an instance without mods or a pack.
        </p>
      )}
      {changed && !active && !running && (
        <FieldGroup className="max-w-3xl gap-3">
          <MinecraftJavaChoice
            legend="Java for selected version"
            runtime={runtime}
            disabled={disabled || !online}
            choose={{
              label: 'Choose Java for this change',
              run: () =>
                void action.run(async () => {
                  const selected = await api.chooseMinecraftUpgradeJava(instance.id, value.version);
                  if (selected) setJavaChoice(selected);
                }),
            }}
            managed={{ label: 'Use managed Java for this change', run: () => setJavaChoice({ kind: 'managed' }) }}
            {...(java && { useCurrent: () => setJavaChoice(undefined) })}
          />
          <Field>
            <FieldLabel htmlFor={`${id}-copy-worlds`}>
              {downgrade ? 'Worlds in downgraded copy' : 'Worlds in upgraded copy'}
            </FieldLabel>
            <Select
              items={copyWorldOptions}
              value={copyWorlds}
              disabled={disabled}
              onValueChange={(value) => {
                if (value) setWorldChoice(value);
              }}
            >
              <SelectTrigger id={`${id}-copy-worlds`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {copyWorldOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          {copyWorlds === 'selected' && unavailable.length > 0 && (
            <div className="grid gap-2 text-sm">
              <p className="wrap-anywhere" role="status">
                Worlds no longer listed · {unavailable.join(', ')}
              </p>
              <div className="actions">
                <Button size="sm" variant="outline" disabled={disabled || inventory.pending} onClick={inventory.reload}>
                  Refresh worlds
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={disabled || inventory.pending}
                  onClick={() => setSelectedWorlds(selectedWorlds.filter((id) => listed.has(id)))}
                >
                  Deselect unavailable worlds
                </Button>
              </div>
            </div>
          )}
          {copyWorlds === 'selected' && (
            <MinecraftWorldSelection
              worlds={inventory}
              instance={instance}
              selected={selectedWorlds}
              disabled={disabled}
              required
              downgrade={downgrade}
              setSelected={setSelectedWorlds}
            />
          )}
        </FieldGroup>
      )}
      {targetVersion !== undefined && (
        <>
          <Failure error={inPlace.error} retry={inPlace.reload} />
          {inPlace.pending && <Pending>Checking whether this instance can change versions…</Pending>}
          {!inPlace.pending && !inPlace.error && blocker && (
            <div className="grid gap-2">
              <p className="text-sm text-muted-foreground" role="status">
                {minecraftInPlaceUpgradeMessages[blocker]}
              </p>
              <Button className="justify-self-start" size="sm" variant="outline" onClick={inPlace.reload}>
                Check again
              </Button>
            </div>
          )}
        </>
      )}
      {running && <p className="muted">Close Minecraft before changing versions.</p>}
      {upgrade?.selection && !previous && (
        <MetaLine items={[`Last request · ${versionLabel(upgrade.selection)}`, ...requestDetails(upgrade)]} />
      )}
      <Failure error={error} retry={reload} />
      <Failure error={action.error} />
      {attempt && active && <PreparationProgress attempt={attempt} />}
      {(changed || active) && <Failure error={source.error} retry={source.reload} />}
      {upgrade?.state === 'ready' && (
        <p role="status" className="muted">
          {resultId && resultId !== instance.id
            ? downgradeResult
              ? 'Downgraded copy is ready.'
              : 'Upgraded copy is ready.'
            : 'Version verified and applied.'}
        </p>
      )}
      {upgrade?.state === 'ready' && <VerifiedDownloads attempt={upgrade} />}
      <div className="actions">
        {upgrade && active ? (
          <Button
            size="sm"
            variant="outline"
            disabled={!upgrade.cancellable || action.pending}
            onClick={() => void action.run(() => api.cancelMinecraftPreparation(instance.id, upgrade.id))}
          >
            Cancel version change
          </Button>
        ) : (
          <>
            {changed && (
              <>
                <Button size="sm" disabled={copyDisabled} onClick={() => void action.run(prepareCopy)}>
                  {copyLabel}
                </Button>
                <ConfirmAction
                  label="Apply to this instance"
                  title="Change this instance’s version?"
                  description={`Change ${versionLabel(current)} to ${versionLabel(selection)} with ${runtime?.kind === 'custom' ? 'custom' : 'managed'} Java. Launcher will verify the selection and back up existing worlds. Minecraft determines which worlds can open.`}
                  disabled={applyDisabled}
                  confirm={async () => {
                    if (selection) await start(selection, 'in-place', java);
                  }}
                />
              </>
            )}
            {resultId && resultId !== instance.id && (
              <Button
                size="sm"
                variant="outline"
                disabled={action.pending}
                onClick={() =>
                  void action.run(async () => {
                    const result = (await api.listInstances()).find(({ id }) => id === resultId);
                    if (!result) throw new Error('Find the upgraded copy in the library or archive.');
                    openInstance(result);
                  })
                }
              >
                {downgradeResult ? 'Open downgraded copy' : 'Open upgraded copy'}
              </Button>
            )}
          </>
        )}
        {(changed || active) && <DownloadSourceChoice source={source} active={active} />}
      </div>
      <MinecraftWorldCopyReviewDialog
        warning={worldReview.warning}
        close={worldReview.dismiss}
        confirm={(work) => void action.run(work)}
      />
    </section>
  );
}
