import {
  defaultFabricVersion,
  defaultMinecraftVersion,
  minecraftLoaderNames,
  minecraftLoaderVersion,
  minecraftPlugin,
  type Instance,
  type MinecraftPreparation,
} from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Blocks, FileArchive, HardDrive, RotateCcw } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Failure, Pending, useAction } from '../../renderer/actions';
import { InstanceNameField, InstanceSubjectField } from '../../renderer/instance-fields';
import { useConnection, useOnlineCatalogue } from '../../renderer/launcher-mode';
import {
  exactSelection,
  isBuiltInSelection,
  MinecraftVersionPicker,
  type MinecraftCatalogueApi,
  type MinecraftSelectionDraft,
} from './versions';
import { LastLaunchFailure } from '../launch-diagnostics';
import { MinecraftMods } from './mods';
import { MinecraftAccountsPage, MinecraftModTargets, MinecraftModResources } from './collection';
import type { DesktopApi } from '../../shared/desktop';
import { MinecraftAccount, MinecraftLaunchSetup, type MinecraftAccountApi } from './account';
import { MinecraftFolderImport } from './folder';
import { MinecraftContentPanel } from './content';
import { MinecraftPacks, PackImport, type PackImportApi } from './packs';
import type { LaunchProfileApi } from './launch-profiles';
import { MinecraftPreparationPanel, type ReadPreparationApi } from './preparation';
import { MinecraftVersionPage } from './upgrade';
import { MinecraftSettingsPanel } from './settings';
import './journey.css';

const runtimes = [
  { value: 'managed', label: 'Managed Java' },
  { value: 'custom', label: 'Choose local Java…' },
] as const;

function CreateMinecraftInstance({
  api,
  done,
  cancel,
}: {
  api: PackImportApi &
    MinecraftCatalogueApi &
    Pick<DesktopApi, 'createMinecraft' | 'searchInstallGames'> &
    Partial<Pick<DesktopApi, 'chooseMinecraftJava'>>;
  done: (instance: Instance) => void;
  cancel: () => void;
}) {
  const fields = useId();
  const [nameDraft, setName] = useState<string>();
  const [subjectId, setSubjectId] = useState('');
  const [draft, setDraft] = useState<MinecraftSelectionDraft>({
    version: defaultMinecraftVersion,
    loader: 'fabric',
    loaderVersion: defaultFabricVersion,
  });
  const [isImportingPack, setIsImportingPack] = useState(false);
  const [runtime, setRuntime] = useState<'managed' | 'custom'>('managed');
  const [created, setCreated] = useState<Instance>();
  const online = useConnection();
  const catalogue = useOnlineCatalogue();
  const action = useAction();
  const selection = exactSelection(draft);
  const suggested = `Minecraft ${draft.version} · ${minecraftLoaderNames[draft.loader]}`;
  const name = nameDraft ?? suggested;
  const custom = runtime === 'custom';
  const canCreate =
    !!name.trim() && !!selection && (catalogue.visible || isBuiltInSelection(draft)) && (!custom || online);

  async function chooseJava(instance: Instance) {
    const updated = await api.chooseMinecraftJava?.(instance.id);
    if (updated) done(updated);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || !canCreate || action.pending) return;
    void action.run(async () => {
      const subject = subjectId.trim();
      const instance = await api.createMinecraft({
        name: name.trim(),
        ...selection,
        ...(subject && { subjectId: subject }),
      });
      if (!custom) return done(instance);
      // The host verifies a local runtime against a saved instance. Retries must reuse its ID.
      setCreated(instance);
      await chooseJava(instance);
    });
  }

  if (created) {
    return (
      <section className="form-panel mc-journey stack" aria-labelledby={fields + '-heading'}>
        <h1 id={fields + '-heading'}>Choose Java for {created.name}</h1>
        <p role="status">Instance saved. You can also change Java later in Settings.</p>
        {action.pending && <Pending>Waiting for Java selection and verification…</Pending>}
        {!online && <p className="muted">Reconnect to verify a local runtime.</p>}
        <Failure error={action.error} />
        <div className="actions">
          <Button disabled={action.pending || !online} onClick={() => void action.run(() => chooseJava(created))}>
            Choose Java executable
          </Button>
          <Button variant="outline" disabled={action.pending} onClick={() => done(created)}>
            Use managed Java
          </Button>
        </div>
      </section>
    );
  }

  if (isImportingPack) {
    return <PackImport api={api} done={done} cancel={() => setIsImportingPack(false)} />;
  }

  return (
    <section className="form-panel mc-journey" aria-labelledby={fields + '-heading'}>
      <div className="section-heading">
        <h1 id={fields + '-heading'}>Create Minecraft instance</h1>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={action.pending}
          onClick={() => setIsImportingPack(true)}
        >
          <FileArchive aria-hidden="true" /> Import Modrinth pack
        </Button>
      </div>
      <form className="form" onSubmit={submit}>
        <FieldGroup className="mc-form">
          <MinecraftVersionPicker
            api={api}
            id={fields}
            value={draft}
            catalogue={catalogue}
            disabled={action.pending}
            change={setDraft}
          />
          <div className="mc-preferences">
            <div className="min-w-0">
              <InstanceNameField id={fields + '-name'} value={name} change={setName} disabled={action.pending} />
              {nameDraft !== undefined && (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={action.pending}
                  onClick={() => setName(undefined)}
                >
                  <RotateCcw aria-hidden="true" /> Use suggested name
                </Button>
              )}
            </div>
            <Field>
              <FieldLabel htmlFor={fields + '-runtime'}>Java runtime</FieldLabel>
              <Select
                items={runtimes}
                name="runtime"
                value={runtime}
                disabled={action.pending}
                onValueChange={(next) => {
                  if (next) setRuntime(next);
                }}
              >
                <SelectTrigger id={fields + '-runtime'} aria-describedby={fields + '-java-help'}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {runtimes.map(({ value, label }) => (
                      <SelectItem
                        key={value}
                        value={value}
                        disabled={value === 'custom' && (!api.chooseMinecraftJava || !online)}
                      >
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <p className="muted" id={fields + '-java-help'}>
            {custom
              ? online
                ? 'After saving, choose a Java executable. Launcher checks it against this release online.'
                : 'Reconnect to verify local Java or switch to managed Java.'
              : online
                ? 'Launcher installs the required Java runtime when you prepare the game.'
                : 'Managed Java installs during preparation. You can choose a local runtime in Settings when connected.'}
          </p>
          <NativeDisclosure label={subjectId.trim() ? 'REZICS Subject selected' : 'Link a REZICS Subject (optional)'}>
            <InstanceSubjectField
              search={api.searchInstallGames}
              id={fields + '-subject'}
              value={subjectId}
              change={setSubjectId}
              disabled={action.pending}
            />
          </NativeDisclosure>
          <Failure error={action.error} />
          {action.pending && <Pending>Creating instance…</Pending>}
          <div className="mc-review">
            <HardDrive aria-hidden="true" />
            <div>
              <strong aria-live="polite">
                {selection
                  ? [
                      `Minecraft ${selection.version}`,
                      minecraftLoaderNames[selection.loader],
                      minecraftLoaderVersion(selection),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : `Choose a ${minecraftLoaderNames[draft.loader]} loader version`}
              </strong>
              <p className="muted">
                Save locally now. To play, prepare the game online and sign in with a Microsoft account that owns
                Minecraft Java.
              </p>
            </div>
          </div>
          <div className="actions">
            <Button type="submit" disabled={action.pending || !canCreate}>
              {custom ? 'Create and choose Java' : 'Create instance'}
            </Button>
            <Button type="button" variant="ghost" disabled={action.pending} onClick={cancel}>
              Cancel
            </Button>
          </div>
        </FieldGroup>
      </form>
    </section>
  );
}

type MinecraftOverviewApi = MinecraftAccountApi &
  LaunchProfileApi &
  ReadPreparationApi &
  Pick<DesktopApi, 'startMinecraftPreparation'>;

function MinecraftOverview({
  api,
  instance,
  running,
  preparation,
  selectPanel,
}: {
  selectPanel: (panel: string, focus: string) => void;
  api: MinecraftOverviewApi;
  instance: Instance;
  running: boolean;
  preparation: MinecraftPreparation | undefined;
}) {
  if (!instance.minecraft) return null;
  return (
    <>
      <MinecraftPreparationPanel
        api={api}
        instanceId={instance.id}
        prepared={instance.minecraft.prepared}
        reviewVersion={() => selectPanel('version', 'minecraft-version-change-heading')}
        running={running}
        preparation={preparation}
      />
      <MinecraftAccount api={api} instance={instance} />
    </>
  );
}

export const minecraftFrontend = {
  manifest: minecraftPlugin,
  create: { label: 'New instance', Component: CreateMinecraftInstance },
  collectionActions: [
    { id: 'folder', action: 'import', label: 'Import instance folder', Component: MinecraftFolderImport },
    { id: 'pack', action: 'import', label: 'Import Modrinth pack', Component: PackImport },
    { id: 'accounts', action: 'tool', label: 'Accounts', Component: MinecraftAccountsPage },
    { id: 'mods', action: 'tool', label: 'Browse mods', Component: MinecraftModTargets },
  ],
  panels: {
    overview: { label: 'Overview', Component: MinecraftOverview },
    version: { label: 'Version', Component: MinecraftVersionPage },
    mods: { label: 'Mods', Component: MinecraftMods },
    models: { label: 'Mod resources', Component: MinecraftModResources },
    packs: { label: 'Packs', Component: MinecraftPacks },
    content: { label: 'Resources & shaders', Component: MinecraftContentPanel },
    settings: { label: 'Settings', Component: MinecraftSettingsPanel },
  },
  instance: {
    LaunchRecovery: LastLaunchFailure,
    LaunchSetup: MinecraftLaunchSetup,
    Icon: Blocks,
    canLaunch: (instance: Instance) => instance.minecraft?.prepared === true,
    metadata(instance: Instance) {
      const minecraft = instance.minecraft;
      if (!minecraft) return ['Minecraft'];
      const loader = [minecraftLoaderNames[minecraft.loader], minecraftLoaderVersion(minecraft)]
        .filter(Boolean)
        .join(' ');
      return [`Minecraft ${minecraft.version}`, loader, !minecraft.prepared && 'Not installed'];
    },
  },
} as const;
