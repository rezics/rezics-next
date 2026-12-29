import type {
  BundledGamePanelPlacement,
  BundledPluginEntries,
  BundledPluginId,
  Instance,
  LaunchIssue,
  LocalInstanceInput,
  MinecraftPreparation,
  WorkbenchContext,
} from '@rezics/launcher-contract';
import type { ComponentType, ReactNode, SVGProps } from 'react';
import type { DesktopApi, Picker } from '../shared/desktop';
import type { LibraryState } from '../renderer/library/model/library-state';
import type { ImportCollection } from '../renderer/library/collections/import-collection';
import type { PluginDesktopApi } from '../shared/desktop-commands';
import { gameServersFrontend } from './game-servers';
import { gameFootprintsFrontend } from './game-footprints';
import { launchDiagnosticsFrontend } from './launch-diagnostics';
import { minecraftFrontend } from './minecraft';
import { localGameFrontend } from './local-game';
import { visualNovelFrontend } from './visual-novel';

type GamePanelProps<Api> = {
  instances?: readonly Instance[];
  journals?: import('../renderer/library/model/library-model').ReadingIndex | undefined;
  openPanel?: (instance: Instance, panel: string, focusId?: string) => void;
  context?: WorkbenchContext | undefined;
  api: Api;
  instance: Instance;
  running: boolean;
  sessionActive: boolean;
  resolveLaunchIssue: (kind: LaunchIssue['kind']) => Promise<void>;
  preparation: MinecraftPreparation | undefined;
  refresh: () => void;
  openInstance: (instance: Instance) => void;
  openArchive: () => void;
  selectPanel: (id: string, focusId: string) => void;
};

type GamePanel<Api = DesktopApi> = { label: string; Component: ComponentType<GamePanelProps<Api>> };
type LibraryPanel<Api = DesktopApi> = ComponentType<{ api: Api }>;
export type CollectionPageProps = {
  api: DesktopApi;
  instances: readonly Instance[];
  openPanel: (instance: Instance, panel: string, focusId?: string) => void;
  done: (instance: Instance) => void;
  cancel: () => void;
};
type CollectionAction = {
  id: string;
  label: string;
  action: 'create' | 'import' | 'tool';
  Component: ComponentType<CollectionPageProps>;
};
type CollectionEntry = {
  collection: string;
  id: string;
  label: string;
  action: CollectionAction['action'];
  Component?: ComponentType<CollectionPageProps>;
  importKind?: LocalInstanceInput['kind'];
  batch?: boolean;
};

type Creator<Api> = {
  label: string;
  Component: ComponentType<{
    api: Api;
    done: (instance: Instance) => void;
    cancel: () => void;
  }>;
};

export type LocalImportPaths = Partial<Record<Picker, string>>;
export type LocalImportOptions = Pick<LocalInstanceInput, 'renpySaveName'>;

export type LocalImportFieldProps<Api> = {
  api: Api;
  formId: string;
  paths: LocalImportPaths;
  options: LocalImportOptions;
  onOptionsChange: (options: LocalImportOptions) => void;
  subjectId: string;
  onSubjectChange: (subjectId: string) => void;
  suggestName: (title?: string) => void;
  disabled: boolean;
};

export type LocalImportContribution<Api> = {
  label: string;
  Fields: ComponentType<LocalImportFieldProps<Api>>;
  batch?: {
    label: string;
    Component: ComponentType<{
      api: Api;
      collection?: ImportCollection;
      onImported?: ((ids: string[]) => void) | undefined;
      back: () => void;
      done: () => void;
    }>;
  };
  instanceOptions: (options: LocalImportOptions, paths: LocalImportPaths) => LocalImportOptions;
};

export type LaunchSetup = {
  /** Wait for all provider reads before acting on a required choice or starting the game. */
  checking: boolean;
  issue?: string | undefined;
  playLabel?: string | undefined;
  requiredChoice?:
    | { label: string; panel: string; focusId: string; message: string; recovery?: LaunchIssue['action'] }
    | undefined;
  blocked: boolean;
  revision: string | null | undefined;
  refresh: () => void;
  control?: (open: (panel: string, focusId: string) => void) => ReactNode;
};

export type LaunchSetupProps = {
  api: DesktopApi;
  instance: Instance;
  instanceUnavailable: boolean;
  preparing: boolean;
  children: (setup: LaunchSetup) => ReactNode;
};

type InstancePresentation = {
  LaunchRecovery?: ComponentType<
    Pick<GamePanelProps<PluginDesktopApi<'launch-diagnostics'>>, 'api' | 'instance' | 'selectPanel'> & {
      primaryAction?: LaunchIssue['action'] | undefined;
    }
  >;
  LaunchSetup?: ComponentType<LaunchSetupProps>;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  canLaunch: (instance: Instance) => boolean;
  metadata: (instance: Instance) => (string | false)[];
};

export type CollectionSummaryProps = Pick<CollectionPageProps, 'openPanel'> & {
  games: Instance[];
  library: LibraryState;
  open: (game: Instance) => void;
};
type CollectionSummary = ComponentType<CollectionSummaryProps>;
type BundledFrontendEntries = {
  readonly [Id in BundledPluginId]: BundledPluginEntries[Id] & {
    readonly collectionSummary?: CollectionSummary;
    readonly collectionActions?: readonly CollectionAction[];
    readonly panels: {
      readonly [Panel in keyof BundledPluginEntries[Id]['manifest']['gamePanels']]: GamePanel<PluginDesktopApi<Id>>;
    };
  } & (BundledPluginEntries[Id]['manifest']['createsInstance'] extends true
      ? { readonly create: Creator<PluginDesktopApi<Id>> }
      : {}) &
    (BundledPluginEntries[Id]['manifest']['contributesLocalImport'] extends true
      ? { readonly localImport: LocalImportContribution<PluginDesktopApi<Id>> }
      : { readonly localImport?: never }) &
    (BundledPluginEntries[Id]['manifest']['libraryPanels'][number] extends never
      ? { readonly libraryPanels?: never }
      : {
          readonly libraryPanels: {
            readonly [Panel in BundledPluginEntries[Id]['manifest']['libraryPanels'][number]]: LibraryPanel<
              PluginDesktopApi<Id>
            >;
          };
        }) &
    (BundledPluginEntries[Id]['manifest']['instanceKind'] extends 'all'
      ? {}
      : { readonly instance: InstancePresentation });
};

export const bundledFrontendPlugins = {
  minecraft: minecraftFrontend,
  'local-game': localGameFrontend,
  'launch-diagnostics': launchDiagnosticsFrontend,
  'visual-novel': visualNovelFrontend,
  'game-footprints': gameFootprintsFrontend,
  'game-servers': gameServersFrontend,
} satisfies BundledFrontendEntries;

export const ServerBrowser = bundledFrontendPlugins['game-servers'].Browser;

export const collectionSummaries = new Map<string, CollectionSummary>();
for (const entry of Object.values(bundledFrontendPlugins)) {
  if ('collectionSummary' in entry) collectionSummaries.set(entry.manifest.collection.id, entry.collectionSummary);
}

export const collectionCreators: CollectionEntry[] = Object.values(bundledFrontendPlugins).flatMap<CollectionEntry>(
  (entry) => {
    if (!('collection' in entry.manifest)) return [];
    const collection = entry.manifest.collection.id;
    const prefix = entry.manifest.id + '/';
    const actions: CollectionEntry[] = [];
    if ('create' in entry) actions.push({ id: prefix + 'create', collection, action: 'create', ...entry.create });
    if ('localImport' in entry) {
      const importKind = entry.manifest.instanceKind;
      actions.push({
        id: prefix + 'file',
        collection,
        action: 'import',
        importKind,
        label: 'Import a ' + entry.localImport.label.toLowerCase(),
      });
      if (entry.localImport.batch)
        actions.push({
          id: prefix + 'scan',
          collection,
          action: 'import',
          importKind,
          batch: true,
          label: entry.localImport.batch.label,
        });
    }
    if ('collectionActions' in entry) {
      for (const action of entry.collectionActions) actions.push({ ...action, collection, id: prefix + action.id });
    }
    return actions;
  },
);

export const bundledLocalImports = Object.values(bundledFrontendPlugins).flatMap((entry) =>
  'localImport' in entry ? [{ kind: entry.manifest.instanceKind, ...entry.localImport }] : [],
);

export const bundledLibraryPanels = Object.values(bundledFrontendPlugins).flatMap((entry) =>
  'libraryPanels' in entry
    ? Object.entries<LibraryPanel>(entry.libraryPanels).map(([id, Component]) => ({
        key: `${entry.manifest.id}:${id}`,
        Component,
      }))
    : [],
);

type RegisteredPanel = GamePanel & { id: string; placement: BundledGamePanelPlacement };

export function bundledGamePanels(instance: Instance): RegisteredPanel[] {
  const result = new Map<string, RegisteredPanel>();
  let hasOverview = false;
  for (const { manifest, panels } of Object.values(bundledFrontendPlugins)) {
    if (manifest.instanceKind !== 'all' && manifest.instanceKind !== instance.kind) continue;
    const placements: Readonly<Record<string, BundledGamePanelPlacement>> = manifest.gamePanels;
    for (const [id, panel] of Object.entries<GamePanel>(panels)) {
      const placement = placements[id];
      if (manifest.id === 'local-game' && instance.openSource && (id === 'settings' || id === 'thunderstore')) continue;
      if (!placement || result.has(id) || (placement === 'overview' && hasOverview)) {
        throw new Error(`Invalid bundled game panel: ${id}`);
      }
      hasOverview ||= placement === 'overview';
      result.set(id, { ...panel, id, placement });
    }
  }
  return [...result.values()];
}

export function bundledInstancePresentation(instance: Instance): InstancePresentation | undefined {
  for (const entry of Object.values(bundledFrontendPlugins)) {
    if ('instance' in entry && entry.manifest.instanceKind === instance.kind) return entry.instance;
  }
}
