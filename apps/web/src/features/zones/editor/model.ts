import {
  MAX_ZONE_PAGES,
  MAX_ZONE_PAGE_ALIASES,
  platformRegistry,
  validateZoneConfiguration,
  type CompositionViolation,
  type ZoneLanguage,
} from '@rezics/composition';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { parseRetryAfterDeadline } from '../../../kernel/retry-after';
import { rememberCursor, seenCursor, type CursorHistory } from '../../../search/visited-pages';
import type { ConditionMetadata } from '../../../search/contracts/condition-metadata';
import type {
  ZoneConfigurationResponse,
  ZoneConfigureInput,
  ZoneOwned,
  ZonePageResponse,
  ZonePublishInput,
} from '../../../zones/appearance';
import { canCheckGuide, guidePaths, sameGuideHead } from './guide-links';
import { reviewedDraft, type PageSource } from './guide-conflict';
import { pageLinksForSave } from './page-paths';
import { zoneRouteHref } from '../../../zones/destinations';
import { hasValidOwnerCsrfToken, type OwnerReadObservation } from './owner-lifetime';

export type { ZoneConfigurationResponse, ZoneConfigureInput, ZoneOwned, ZonePageResponse };
export type Visibility = ZonePublishInput['visibility'];
export type Failure = {
  kind: 'failure';
  status: number;
  code: string;
  errors?: { pointer: string; code: string }[];
  retryAfter?: string;
  ownerObservation?: OwnerReadObservation;
};
export type Result<T> = { kind: 'ready'; value: T; ownerObservation?: OwnerReadObservation } | Failure;
export type Permissions = { configure: boolean; publish: boolean; available: boolean; failure?: Failure };
export type Options = {
  scopes: Result<{ metadata: ConditionMetadata; ids: string[] }>;
  collections: Result<{ items: { id: string; title: string }[]; next: string | null }>;
};
export type Loaded = {
  resource: Result<ZoneConfigurationResponse>;
  permissions: Permissions;
  options: { [K in keyof Options]: Options[K] | { kind: 'deferred' } };
  ownerObservation?: OwnerReadObservation;
};
export type Mutation = {
  id: string;
  revision: string;
  key: string;
} & ({ operation: 'save'; body: ZoneConfigureInput } | { operation: 'publish'; body: ZonePublishInput });
export type LifecycleReading = Pick<ZoneOwned, 'revision' | 'deletedAt' | 'restoreUntil'>;
export type LifecycleMutation = {
  id: string;
  revision: string;
  key: string;
  csrf: string;
  operation: 'delete' | 'restore';
};
type GuestCheck = 'open' | 'missing' | 'unconfirmed';
type GuestProgress = { cursor: string; ownerCursor?: string; retryAfter: string };
export type Preview =
  | (Result<ZonePageResponse> & {
      guest?: GuestCheck;
      guestProgress?: GuestProgress | undefined;
      guestRetryAfter?: string;
      guestLocators?: [string, boolean][] | undefined;
    })
  | { kind: 'changed'; ownerObservation?: OwnerReadObservation }
  | {
      kind: 'preparing';
      route?: string;
      cursor?: string;
      guestCursor?: string;
      retryAfter: string;
      ownerObservation?: OwnerReadObservation;
    };
export function previewProgress(preview: Preview | undefined) {
  if (preview?.kind === 'preparing' && preview.cursor)
    return { role: 'owner' as const, cursor: preview.cursor, retryAfter: preview.retryAfter };
  if (preview?.kind === 'ready' && preview.guestProgress) return { role: 'guest' as const, ...preview.guestProgress };
}
export const maxPreviewChecks = 4;
export function previewDeadline(retryAfter: string) {
  const now = Date.now();
  return parseRetryAfterDeadline(retryAfter, now) ?? now + 1000;
}
function previewFailureWait(preview: Preview) {
  if (preview.kind === 'failure' && (preview.retryAfter || preview.status === 429))
    return previewDeadline(preview.retryAfter ?? '1');
  if (preview.kind === 'ready' && preview.guestRetryAfter) return previewDeadline(preview.guestRetryAfter);
}

export type Transport = {
  load(advanced?: boolean): Promise<Loaded>;
  mutate(input: Mutation): Promise<Result<ZoneOwned>>;
  lifecycle(input: LifecycleMutation): Promise<Result<LifecycleReading>>;
  preview(route: string, previous?: Preview, signal?: AbortSignal): Promise<Preview>;
  collections(cursor: string): Promise<Options['collections']>;
};

export const unavailable: Failure = { kind: 'failure', status: 503, code: 'dependency_unavailable' };
export const validRevision = (value: string) => /^[1-9][0-9]*$/.test(value);

export function narrowsVisibility(current: Visibility, selected: Visibility | undefined) {
  return (selected === 'private' && current !== 'private') || (selected === 'unlisted' && current === 'public');
}

/** Navigation is derived from sorted configured routes; it has no second editable store. */
export function configurationErrors(draft: ZoneConfigureInput, filters: ReadonlySet<string>): CompositionViolation[] {
  const errors = validateZoneConfiguration(platformRegistry, draft.configuration, {
    filters,
    mountCount: draft.mounts.length,
  });
  if (draft.mounts.length > 16 || new Set(draft.mounts).size !== draft.mounts.length)
    errors.push({ pointer: '/mounts', code: 'limit' });
  return errors;
}

export function readerHref(id: string, route: string, locale: string): string {
  return zoneRouteHref(locale, id, route);
}

export function savedReaderHref(saved: ZoneConfigurationResponse, route: string, locale: string) {
  if (saved.zone.deletedAt) return undefined;
  const page = saved.configuration.pages.find((item) => item.route === route);
  return page && saved.zone.navigation.some((entry) => entry.route === route)
    ? readerHref(saved.zone.id, page.route, locale)
    : undefined;
}

export type EditorState = {
  loaded: Loaded;
  saved?: ZoneConfigurationResponse | undefined;
  pendingVisibility?: Visibility | undefined;
  draft?: ZoneConfigureInput | undefined;
  busy: boolean;
  failure?: Failure | undefined;
  violations: CompositionViolation[];
  conflict?: Loaded | undefined;
  preview?: Preview | undefined;
  readRetryAt?: number | undefined;
  /** Saved page checks belong to this visit and revision, independently of the displayed draft. */
  guestChecks: ReadonlyMap<string, GuestCheck>;
  guideChecks?:
    | {
        paths: ReadonlyMap<string, { status: GuestCheck; locators?: ReadonlyMap<string, boolean> | undefined }>;
        remaining: number;
      }
    | undefined;
  checkingGuide?: { path: string } | undefined;
  notice?: 'saved' | 'published' | 'refreshed' | 'restored' | 'reviewed' | undefined;
  generation: number;
};

/** One mounted editor owns its private draft, CAS basis and immutable retry request. */
export class ZoneEditorSession {
  private state: EditorState;
  private listeners = new Set<() => void>();
  private attempt: { signature: string; input: Mutation | LifecycleMutation } | undefined;
  private readonly ownerCurrent: () => boolean;
  private readonly ownerObservation: OwnerReadObservation | undefined;
  private activeRead: AbortController | undefined;
  private previewHistory: CursorHistory | undefined;
  private pausedPath:
    | { path: string; saved: ZoneConfigurationResponse; previous: Preview; retryAt: number }
    | undefined;
  private readonly ownerCanWrite: () => boolean;
  private readonly ownerCsrf: () => string;
  private readonly retireOwner: (() => void) | undefined;
  constructor(
    private readonly transport: Transport,
    loaded: Loaded,
    private key = () => crypto.randomUUID(),
    owner?: {
      isCurrent(): boolean;
      observation: OwnerReadObservation;
      retire(): void;
      canWrite?(): boolean;
      csrf?(): string | null;
    },
  ) {
    this.ownerCurrent = owner ? owner.isCurrent : () => true;
    this.ownerObservation = owner?.observation;
    this.ownerCanWrite = owner?.canWrite ?? (() => true);
    this.ownerCsrf = () => owner?.csrf?.() ?? '';
    this.retireOwner = owner?.retire;
    const saved = loaded.resource.kind === 'ready' ? loaded.resource.value : undefined;
    this.state = {
      loaded,
      ...(saved ? { saved, draft: structuredClone({ configuration: saved.configuration, mounts: saved.mounts }) } : {}),
      busy: false,
      violations: [],
      guestChecks: new Map(),
      generation: 0,
    };
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.state;
  isCurrent() {
    return this.current();
  }
  clearPreview() {
    if (!this.current() || this.state.preview?.kind === 'changed') return;
    this.update({ preview: undefined });
  }
  private update(patch: Partial<EditorState>) {
    if (!this.current()) return;
    // A single preview, edit or new saved basis retires the previous whole-guide evidence.
    const clearPass = patch.guestChecks || patch.draft || patch.conflict;
    if (clearPass && !patch.guideChecks) this.pausedPath = undefined;
    this.state = { ...this.state, ...(clearPass ? { guideChecks: undefined } : {}), ...patch };
    this.listeners.forEach((listener) => listener());
  }
  private current() {
    return this.ownerCurrent();
  }
  private localFailure(): Failure {
    return unavailable;
  }
  private matchesOwner(response: { ownerObservation?: OwnerReadObservation }): boolean {
    if (!this.ownerObservation) return true;
    const observation = response.ownerObservation;
    const matches =
      !!observation &&
      observation.reader === this.ownerObservation.reader &&
      observation.admission === this.ownerObservation.admission;
    if (!matches) this.retireOwner?.();
    return matches;
  }
  dirty() {
    if (!this.current()) return false;
    const { saved, draft } = this.state;
    return (
      !!draft &&
      !!saved &&
      JSON.stringify(draft) !== JSON.stringify({ configuration: saved.configuration, mounts: saved.mounts })
    );
  }
  selectVisibility(visibility: Visibility) {
    const { saved, busy, conflict, loaded } = this.state;
    if (!this.current() || !saved || saved.zone.deletedAt || busy || conflict) return;
    const pendingVisibility = visibility === saved.zone.visibility ? undefined : visibility;
    if (pendingVisibility && (!this.ownerCanWrite() || !loaded.permissions.publish)) return;
    this.update({
      pendingVisibility,
      ...(this.attempt?.input.operation === 'publish' ? { failure: undefined } : {}),
      notice: undefined,
    });
  }
  edit(draft: ZoneConfigureInput) {
    if (
      !this.current() ||
      this.state.busy ||
      this.state.conflict ||
      this.state.saved?.zone.deletedAt ||
      !this.state.loaded.permissions.configure
    )
      return;
    this.update({
      draft: structuredClone(draft),
      failure: undefined,
      violations: [],
      preview: this.state.preview?.kind === 'changed' ? this.state.preview : undefined,
      notice: undefined,
    });
  }
  editIntroduction(language: ZoneLanguage, value: string) {
    const { draft } = this.state;
    if (!draft) return;
    const configuration = { ...draft.configuration };
    const { introductions } = configuration;
    const text = value.trim() ? value : undefined;
    if (introductions?.[language] === text) return;
    const next = { ...introductions };
    if (text === undefined) delete next[language];
    else next[language] = text;
    if (Object.keys(next).length) configuration.introductions = next;
    else delete configuration.introductions;
    this.edit({ ...draft, configuration });
  }
  private load(advanced = false) {
    // A refresh must preserve the full editor once the author has opened it.
    return this.transport.load(advanced || this.state.loaded.options.scopes.kind !== 'deferred');
  }
  async refresh(advanced = false) {
    if (!this.current() || this.state.busy) return;
    this.update({ busy: true });
    try {
      if (!this.current()) return;
      const loaded = await this.load(advanced);
      if (!this.current() || !this.matchesOwner(loaded)) return;
      const checkingPublication =
        this.state.conflict?.resource.kind === 'failure' &&
        this.attempt?.input.operation === 'publish' &&
        this.state.failure?.status !== 412;
      if (
        (!this.state.conflict || checkingPublication) &&
        loaded.resource.kind === 'ready' &&
        loaded.resource.value.zone.revision === this.state.saved?.zone.revision
      ) {
        this.update({
          loaded,
          saved: loaded.resource.value,
          guestChecks: new Map(),
          conflict: undefined,
          failure: undefined,
          preview: this.state.preview?.kind === 'changed' ? this.state.preview : undefined,
          busy: false,
          notice: 'refreshed',
        });
      } else if (this.state.draft) {
        this.update({ conflict: loaded, busy: false, notice: undefined, preview: undefined });
      } else this.accept(loaded);
    } catch {
      if (!this.current()) return;
      const failure = this.localFailure();
      this.update({
        busy: false,
        failure,
        conflict: this.state.conflict && { ...this.state.conflict, resource: failure },
      });
    }
  }
  private accept(loaded: Loaded, restored = false) {
    if (!this.current() || !this.matchesOwner(loaded)) return;
    const saved = loaded.resource.kind === 'ready' ? loaded.resource.value : undefined;
    this.attempt = undefined;
    this.update({
      loaded,
      saved,
      pendingVisibility: undefined,
      draft: saved ? structuredClone({ configuration: saved.configuration, mounts: saved.mounts }) : undefined,
      conflict: undefined,
      failure: undefined,
      violations: [],
      preview: undefined,
      notice: saved && restored && !saved.zone.deletedAt ? 'restored' : undefined,
      busy: false,
      guestChecks: new Map(),
      generation: this.state.generation + 1,
    });
  }
  resolve(choice: 'reload' | 'reapply' | { head: Loaded; choices: ReadonlyMap<string, PageSource> }) {
    if (!this.current() || this.state.busy) return;
    const loaded = this.state.conflict;
    if (!loaded || loaded.resource.kind !== 'ready') return;
    if (choice === 'reload') this.accept(loaded);
    else {
      if (loaded.resource.value.zone.deletedAt || !loaded.permissions.configure) return;
      if (choice !== 'reapply' && choice.head !== loaded) return;
      const draft = choice === 'reapply' ? this.state.draft : reviewedDraft(this.state, choice.choices);
      if (!draft) return;
      this.attempt = undefined;
      const current = loaded.resource.value.zone.visibility;
      // Keeping a draft across a concurrent change must not silently widen its audience.
      const previous = this.state.saved?.zone.visibility;
      const intended =
        previous && narrowsVisibility(previous, this.state.pendingVisibility) ? this.state.pendingVisibility : previous;
      this.update({
        loaded,
        saved: loaded.resource.value,
        draft,
        notice: choice === 'reapply' ? undefined : 'reviewed',
        guestChecks: new Map(),
        pendingVisibility: narrowsVisibility(current, intended) ? intended : undefined,
        conflict: undefined,
        failure: undefined,
        violations: [],
        preview: undefined,
      });
    }
  }
  async save() {
    await this.write('save');
  }
  async publish() {
    await this.write('publish');
  }
  async changeLifecycle(operation: 'delete' | 'restore') {
    await this.write(operation);
  }
  private lifecycleCommand(operation: string): operation is LifecycleMutation['operation'] {
    return operation === 'delete' || operation === 'restore';
  }
  private async write(operation: Mutation['operation'] | LifecycleMutation['operation']) {
    if (!this.current() || !this.ownerCanWrite()) return;
    const { saved, draft, loaded, busy, conflict, pendingVisibility } = this.state;
    if (!saved || !draft || busy || conflict) return;
    if (saved.zone.deletedAt ? operation !== 'restore' : operation === 'restore') return;
    const lifecycle = this.lifecycleCommand(operation);
    if (lifecycle) {
      if (operation === 'delete' && this.dirty()) return;
      const csrf = this.ownerCsrf();
      if (this.ownerObservation && !hasValidOwnerCsrfToken(csrf)) return;
    } else if (!loaded.permissions[operation === 'save' ? 'configure' : 'publish']) return;
    const narrowing = narrowsVisibility(saved.zone.visibility, pendingVisibility);
    if (operation === 'save' && narrowing) return;
    if (operation === 'publish' && (!pendingVisibility || (this.dirty() && !narrowing))) return;
    if (this.attempt && this.lifecycleCommand(this.attempt.input.operation) !== lifecycle) return;
    const body = operation === 'save' ? pageLinksForSave(saved, draft) : draft;
    if (operation === 'save') {
      // Existing unavailable saved IDs can be retained; new choices come only from the actual release.
      const filters = new Set([
        ...saved.configuration.scope,
        ...(loaded.options.scopes.kind === 'ready' ? loaded.options.scopes.value.ids : []),
      ]);
      const violations = configurationErrors(body, filters);
      if (violations.length) {
        this.update({ violations });
        return;
      }
    }
    if (!validRevision(saved.zone.revision)) {
      this.update({ failure: { kind: 'failure', status: 400, code: 'invalid_revision' } });
      return;
    }
    const csrf = this.ownerCsrf();
    const request = lifecycle
      ? ({ operation, csrf } as const)
      : operation === 'save'
        ? ({ operation, body } as const)
        : ({ operation, body: { visibility: pendingVisibility! } } as const);
    const signature = JSON.stringify([saved.zone.id, saved.zone.revision, request]);
    if (this.attempt?.signature !== signature)
      this.attempt = {
        signature,
        input: { ...request, id: saved.zone.id, revision: saved.zone.revision, key: this.key() },
      };
    this.update({
      busy: true,
      failure: undefined,
      preview: undefined,
      guestChecks: new Map(),
      notice: undefined,
      violations: [],
    });
    let result: Result<ZoneOwned | LifecycleReading>;
    let received = true;
    try {
      if (!this.current() || !this.ownerCanWrite()) return;
      result = lifecycle
        ? await this.transport.lifecycle(structuredClone(this.attempt.input as LifecycleMutation))
        : await this.transport.mutate(structuredClone(this.attempt.input as Mutation));
    } catch {
      result = this.localFailure();
      received = false;
    }
    if (!this.current() || (received && !this.matchesOwner(result))) return;
    if (
      operation === 'publish' &&
      result.kind === 'ready' &&
      (result.value as ZoneOwned).visibility !== pendingVisibility
    )
      result = unavailable;
    if (result.kind === 'ready') {
      this.attempt = undefined;
      if (operation === 'restore') {
        // The lifecycle receipt has no configuration or current editor permissions.
        try {
          const restored = await this.transport.load();
          if (this.current()) this.accept(restored, true);
        } catch {
          this.update({
            saved: undefined,
            draft: undefined,
            busy: false,
            failure: unavailable,
            pendingVisibility: undefined,
          });
        }
        return;
      }
      const zone = lifecycle
        ? {
            ...saved.zone,
            revision: result.value.revision,
            deletedAt: result.value.deletedAt,
            restoreUntil: result.value.restoreUntil,
          }
        : (result.value as ZoneOwned);
      // A visibility receipt covers only the saved configuration, even with a dirty draft.
      const next = { ...(operation === 'save' ? structuredClone(body) : saved), zone };
      this.update({
        saved: next,
        ...(operation === 'save' ? { draft: body } : {}),
        ...(operation !== 'save' ? { pendingVisibility: undefined } : {}),
        loaded: { ...loaded, resource: { kind: 'ready', value: next } },
        busy: false,
        notice: operation === 'save' ? 'saved' : operation === 'publish' ? 'published' : undefined,
      });
    } else {
      // An uncertain network result may already have committed. Read before offering a retry.
      let current: Loaded | undefined;
      try {
        if (!this.current()) return;
        current = await this.load();
      } catch {
        /* Keep the draft and the original retry request. */
      }
      if (!this.current()) return;
      if (current && !this.matchesOwner(current)) return;
      this.update({
        busy: false,
        failure: result,
        ...(result.status === 412 ||
        (operation === 'publish' && current?.resource.kind !== 'ready') ||
        (current?.resource.kind === 'ready' && current.resource.value.zone.revision !== saved.zone.revision)
          ? { conflict: current ?? { ...loaded, resource: unavailable } }
          : {}),
        ...(current ? { loaded: { ...current, resource: loaded.resource } } : {}),
      });
    }
  }
  private previewBasis() {
    const { saved, busy, conflict, preview } = this.state;
    if (
      !this.current() ||
      busy ||
      conflict ||
      (this.state.readRetryAt ?? 0) > Date.now() ||
      this.dirty() ||
      preview?.kind === 'changed' ||
      saved?.zone.deletedAt
    )
      return;
    return saved;
  }
  private async readPreview(
    saved: ZoneConfigurationResponse,
    route: string,
    primary: string,
    signal: AbortSignal,
    previous?: Preview,
  ): Promise<Preview | undefined> {
    const checking = this.state.checkingGuide;
    try {
      const preview = await this.transport.preview(route, previous, signal);
      if (signal.aborted || !this.current() || this.state.checkingGuide !== checking || !this.matchesOwner(preview))
        return;
      const prior = previewProgress(previous);
      const next = previewProgress(preview);
      this.previewHistory = prior ? rememberCursor(this.previewHistory, prior.role + ':' + prior.cursor) : undefined;
      if (next && seenCursor(this.previewHistory, next.role + ':' + next.cursor)) return unavailable;
      // A different saved head cannot identify blocks or filters in this editor's basis.
      if (
        preview.kind === 'ready' &&
        (!sameGuideHead(preview.value.zone, saved.zone) ||
          preview.value.template.scope !== 'route' ||
          preview.value.template.key !== primary ||
          preview.value.alias !== (primary === route ? undefined : route))
      )
        return { kind: 'changed' };
      return preview;
    } catch {
      return this.localFailure();
    }
  }
  async preview(route: string, previous?: Preview) {
    const saved = this.previewBasis();
    const page = saved?.configuration.pages.find((item) => item.route === route);
    if (!saved || !page || (previous && (previous !== this.state.preview || !previewProgress(previous)))) return;
    if (previous?.kind === 'preparing' && previous.route !== undefined && previous.route !== route) return;
    if (
      previous?.kind === 'ready' &&
      (previous.value.template.scope !== 'route' || previous.value.template.key !== route)
    )
      return;
    const controller = new AbortController();
    this.activeRead = controller;
    const guestChecks = new Map(this.state.guestChecks);
    guestChecks.delete(page.id);
    this.update({ busy: true, preview: previous, guestChecks, notice: undefined });
    if (!this.current() || controller.signal.aborted) return;
    const preview = await this.readPreview(saved, route, route, controller.signal, previous);
    if (!preview || controller.signal.aborted || this.activeRead !== controller) return;
    this.activeRead = undefined;
    const results = preview.kind === 'changed' ? new Map<string, GuestCheck>() : new Map(guestChecks);
    if (preview.kind === 'ready' && preview.guest && !preview.guestProgress) results.set(page.id, preview.guest);
    this.update({ preview, guestChecks: results, busy: false, readRetryAt: previewFailureWait(preview) });
  }
  stopPreview() {
    if (!this.activeRead || this.state.checkingGuide) return;
    this.activeRead.abort();
    this.activeRead = undefined;
    this.update({ busy: false });
  }
  stopGuideCheck() {
    if (!this.state.checkingGuide) return;
    this.activeRead?.abort();
    this.activeRead = undefined;
    this.update({ checkingGuide: undefined, busy: false });
  }
  async checkGuide(resume = false) {
    const saved = this.previewBasis();
    if (!saved || !canCheckGuide(saved)) return;
    const previous = resume ? this.state.guideChecks : undefined;
    const work = guidePaths(saved).slice(0, MAX_ZONE_PAGES * (1 + MAX_ZONE_PAGE_ALIASES));
    let guestChecks = new Map(previous ? this.state.guestChecks : undefined);
    let paths = new Map(previous?.paths);
    let guideChecks = { paths, remaining: work.length - paths.size };
    const controller = new AbortController();
    this.activeRead = controller;
    const { signal } = controller;
    const active = () =>
      !signal.aborted && this.current() && this.activeRead === controller && this.state.saved === saved;
    if (!previous) this.pausedPath = undefined;
    // A saved primary page or a directly referenced alias is one job. Do not crawl its links.
    try {
      for (const { page, path, admitted } of work.slice(paths.size)) {
        const checkingGuide = { path };
        this.update({ busy: true, checkingGuide, guestChecks, guideChecks, preview: undefined, notice: undefined });
        if (!active()) return;
        if (paths.size || (typeof window !== 'undefined' && (document.hidden || navigator.onLine === false))) {
          await nextVisibleRead(signal, paths.size % MAX_ZONE_PAGES === 0 ? 150 : 0);
          if (!active()) return;
        }
        const paused = this.pausedPath;
        let preview =
          paused?.saved === saved && paused.path === path
            ? paused.previous
            : admitted
              ? await this.readPreview(saved, path, page.route, signal)
              : unavailable;
        if (!active() || !preview) return;
        for (let count = 0; count < maxPreviewChecks; count++) {
          const next = previewProgress(preview);
          if (!next) break;
          const retryAt = paused?.previous === preview ? paused.retryAt : previewDeadline(next.retryAfter);
          this.pausedPath = { saved, path, previous: preview, retryAt };
          await nextVisibleRead(signal, Math.max(150, retryAt - Date.now()));
          if (!active()) return;
          preview = await this.readPreview(saved, path, page.route, signal, preview);
          if (!active() || !preview) return;
        }
        this.pausedPath = undefined;
        if (
          preview.kind === 'changed' ||
          (preview.kind === 'failure' && (preview.status === 401 || preview.status === 403))
        ) {
          this.update({ preview, guestChecks: new Map(), checkingGuide: undefined, busy: false });
          return;
        }
        const readRetryAt =
          previewFailureWait(preview) ??
          (preview.kind === 'failure' && preview.status >= 500 ? previewDeadline('1') : undefined);
        if (readRetryAt !== undefined) {
          // The service paused the pass. Retain earlier results, leaving this path unconfirmed.
          this.update({ readRetryAt, guestChecks, guideChecks, checkingGuide: undefined, busy: false });
          return;
        }
        const status = preview.kind === 'ready' && preview.guest ? preview.guest : 'unconfirmed';
        const locators = preview.kind === 'ready' && preview.guestLocators ? new Map(preview.guestLocators) : undefined;
        paths = new Map(paths).set(path, { status, locators });
        guideChecks = { paths, remaining: work.length - paths.size };
        if (page.route === path) guestChecks = new Map(guestChecks).set(page.id, status);
      }
      this.update({ guestChecks, guideChecks, checkingGuide: undefined, busy: false });
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      if (this.activeRead === controller) this.activeRead = undefined;
    }
  }
  async moreCollections() {
    if (!this.current()) return;
    const current = this.state.loaded.options.collections;
    if (this.state.busy || current.kind !== 'ready' || !current.value.next) return;
    this.update({ busy: true });
    let result: Options['collections'];
    let received = true;
    try {
      if (!this.current()) return;
      result = await this.transport.collections(current.value.next);
    } catch {
      result = this.localFailure();
      received = false;
    }
    if (!this.current() || (received && !this.matchesOwner(result))) return;
    if (result.kind === 'ready') {
      const items = [
        ...new Map([...current.value.items, ...result.value.items].map((item) => [item.id, item])).values(),
      ];
      this.update({
        busy: false,
        loaded: {
          ...this.state.loaded,
          options: {
            ...this.state.loaded.options,
            collections: { kind: 'ready', value: { items, next: result.value.next } },
          },
        },
      });
    } else this.update({ busy: false, failure: result });
  }
}
