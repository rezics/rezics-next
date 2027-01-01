import type { StudioResult, StudioRevision, StudioSelection } from './contract';
import { m } from '../paraglide/messages.js';
import {
  isPointManuscript,
  readPointVersion,
  type PointManuscript,
  type PointVersionReader,
} from './hosted-draft-point-version';
import {
  sameHostedSource,
  sameHostedTarget,
  type HostedDraftPointNative,
  type HostedDraftPointRequest,
  type HostedOutlineWindowPage,
  type HostedPostTarget,
} from './hosted-contract';
import {
  HostedDraftCommandVisit,
  type DraftCommandOptions,
  type DraftCommandTransport,
  type HostedDraftCommandState,
} from './hosted-draft-point-lifecycle';
import { hostedOwnerBookHref } from './hosted-inventory';
import { hostedOccurrenceId } from './hosted-structure';

type AvailableOccurrence = Extract<HostedOutlineWindowPage['items'][number], { availability: 'available' }>;
export type EditableHostedChapter = Readonly<{
  revisionId: string;
  item: Extract<AvailableOccurrence, { kind: 'chapter' }>;
}>;
export type DraftPointAnchor = Readonly<{
  revisionId: string;
  confirmed: boolean;
  sameTitle?: boolean;
  item: AvailableOccurrence;
}>;
type WithheldChapter = Extract<HostedOutlineWindowPage['items'][number], { availability: 'unavailable' }> & {
  kind: 'chapter';
};
export type DraftRemovalAnchor = Readonly<{
  revisionId: string;
  confirmed: boolean;
  sameTitle?: boolean;
  item: AvailableOccurrence | WithheldChapter;
}>;
export type DraftPointChoices = Readonly<{
  kind: 'part' | 'chapter' | 'remove' | 'update' | 'move';
  move: DraftPointAnchor | null;
  update: DraftPointAnchor | null;
  parent: DraftPointAnchor | null;
  before: DraftPointAnchor | null;
  removal: DraftRemovalAnchor | null;
  versionHead: string | null;
  manuscript: PointManuscript | null;
}>;
export type HostedDraftPointState = HostedDraftCommandState<HostedDraftPointRequest, DraftPointChoices>;
export type DraftPointTransport = DraftCommandTransport & HostedDraftPointNative;
type Options = Omit<
  DraftCommandOptions<HostedDraftPointRequest, DraftPointChoices>,
  'choice' | 'prepare' | 'send' | 'refreshed' | 'selected' | 'keepPlacementTitle' | 'native'
> &
  PointVersionReader & {
    native: DraftPointTransport;
    readLocation?(
      revisionId: string,
      occurrenceId: string,
      signal: AbortSignal,
    ): Promise<EditableHostedChapter['item'] | null>;
    readTarget?(target: HostedPostTarget, signal: AbortSignal): Promise<StudioResult<StudioRevision>>;
    readDraft?(postId: string, signal: AbortSignal): Promise<StudioResult<StudioSelection>>;
    readVersion(selection: StudioSelection, signal: AbortSignal): Promise<StudioResult<StudioRevision>>;
  };

export function draftPointReady(state: Extract<HostedDraftPointState, { kind: 'active' }>): boolean {
  const { choice, head } = state;
  const current = (anchor: DraftRemovalAnchor | null) => anchor?.confirmed && anchor.revisionId === head;
  if (choice.kind === 'remove') return Boolean(current(choice.removal));
  if (choice.kind === 'update') {
    const item = choice.update?.item;
    if (!item || !current(choice.update) || !state.title.trim() || [...state.title.trim()].length > 256) return false;
    if (item.kind === 'part') return true;
    if ('documentId' in item.target)
      return (
        choice.versionHead === head &&
        choice.manuscript !== null &&
        sameHostedTarget(choice.manuscript.exact, item.target)
      );
    return (
      choice.versionHead === head &&
      state.selection?.revision.exact.postId === item.target.postId &&
      (state.selection.native?.threadId === item.target.threadId ||
        (state.selection.revision.exact.revisionId === item.target.revisionId &&
          state.selection.revision.exact.sha256 === item.target.sha256))
    );
  }
  if (choice.parent && !current(choice.parent)) return false;
  const parentId = choice.parent?.item.occurrenceId ?? null;
  if (choice.before && (!current(choice.before) || choice.before.item.parentId !== parentId)) return false;
  if (choice.kind === 'move') {
    const source = choice.move;
    return Boolean(
      source &&
        current(source) &&
        source.item.occurrenceId !== parentId &&
        source.item.occurrenceId !== choice.before?.item.occurrenceId,
    );
  }
  if (!state.title.trim() || [...state.title.trim()].length > 256) return false;
  if (choice.kind === 'chapter') return state.selection !== null && choice.versionHead === head;
  return true;
}

/** A few reviewed occurrences, never a cache of pages or a replacement outline. */
export class HostedDraftPointVisit extends HostedDraftCommandVisit<HostedDraftPointRequest, DraftPointChoices> {
  readonly editorHref: string;

  constructor(private readonly pointOptions: Options) {
    const send = pointOptions.native.writeDraftPoint.bind(pointOptions.native);
    super({
      ...pointOptions,
      choice: {
        kind: 'part',
        move: null,
        update: null,
        parent: null,
        before: null,
        removal: null,
        versionHead: null,
        manuscript: null,
      },
      // A repin changes the body. Its placement title may be localized independently of the Post.
      keepPlacementTitle: (choice) => choice.kind === 'update',
      selected: (choice, _selection, head) => ({ ...choice, versionHead: head }),
      refreshed: (choice) => ({
        ...choice,
        versionHead: null,
        manuscript: null,
        move: choice.move && { ...choice.move, confirmed: false },
        parent: choice.parent && { ...choice.parent, confirmed: false },
        before: choice.before && { ...choice.before, confirmed: false },
        removal: choice.removal && { ...choice.removal, confirmed: false },
        update: choice.update && { ...choice.update, confirmed: false },
      }),
      async prepare(state, key) {
        if (!draftPointReady(state)) return null;
        const envelope = {
          catalogueId: pointOptions.owner.item.catalogueId,
          expectedViewer: { ...pointOptions.owner.viewer },
          idempotencyKey: key,
        };
        const { choice } = state;
        if (choice.kind === 'remove')
          return {
            ...envelope,
            kind: 'remove',
            body: { expectedRevisionId: state.head, occurrenceId: choice.removal!.item.occurrenceId },
          };
        if (choice.kind === 'move')
          return {
            ...envelope,
            kind: 'move',
            body: {
              expectedRevisionId: state.head,
              occurrenceId: choice.move!.item.occurrenceId,
              parentId: choice.parent?.item.occurrenceId ?? null,
              beforeOccurrenceId: choice.before?.item.occurrenceId ?? null,
            },
          };
        if (choice.kind === 'update')
          return {
            ...envelope,
            kind: 'update',
            body: {
              expectedRevisionId: state.head,
              occurrenceId: choice.update!.item.occurrenceId,
              title: state.title.trim(),
              target:
                choice.update!.item.kind === 'part'
                  ? null
                  : 'documentId' in choice.update!.item.target
                    ? { ...choice.update!.item.target }
                    : {
                        threadId: choice.update!.item.target.threadId,
                        ...state.selection!.revision.exact,
                      },
            },
          };
        return {
          ...envelope,
          kind: 'insert',
          body: {
            expectedRevisionId: state.head,
            occurrenceId: await hostedOccurrenceId(envelope.catalogueId, key),
            parentId: choice.parent?.item.occurrenceId ?? null,
            beforeOccurrenceId: choice.before?.item.occurrenceId ?? null,
            title: state.title.trim(),
            placement:
              choice.kind === 'part'
                ? { kind: 'part' }
                : { kind: 'chapter', target: { ...pointOptions.picker.target(state.selection!.revision.exact)! } },
          },
        };
      },
      send,
    });
    this.editorHref = hostedOwnerBookHref(pointOptions.owner.item, pointOptions.owner.viewer);
  }

  private choose(change: (choice: DraftPointChoices) => DraftPointChoices) {
    if (!this.current() || !this.canEdit() || this.state.kind !== 'active') return;
    const choice = change(this.state.choice);
    const placement = choice.kind === 'part' || choice.kind === 'chapter' || choice.kind === 'move';
    const manuscript =
      choice.update?.item.kind === 'chapter' && 'documentId' in choice.update.item.target && choice.kind === 'update';
    const previous = this.state.choice.update?.item;
    const keepPost =
      choice.kind === this.state.choice.kind &&
      (choice.kind === 'chapter' ||
        (choice.kind === 'update' &&
          choice.update?.item.kind === 'chapter' &&
          !manuscript &&
          previous?.kind === 'chapter' &&
          choice.update.item.occurrenceId === previous.occurrenceId &&
          choice.update.item.selectedLanguage === previous.selectedLanguage &&
          sameHostedTarget(choice.update.item.target, previous.target)));
    if (!keepPost) {
      this.picker.close();
      this.picker.retainSelection(null);
    }
    this.update({
      ...this.state,
      choice: {
        ...choice,
        move: choice.kind === 'move' ? choice.move : null,
        update: choice.kind === 'update' ? choice.update : null,
        removal: choice.kind === 'remove' ? choice.removal : null,
        parent: placement ? choice.parent : null,
        before: placement ? choice.before : null,
        versionHead: keepPost || manuscript ? choice.versionHead : null,
        manuscript: manuscript ? choice.manuscript : null,
      },
      selection: keepPost ? this.state.selection : null,
      phase: 'idle',
      intent: null,
      error: null,
    });
  }
  setKind = (kind: DraftPointChoices['kind']) => this.choose((choice) => ({ ...choice, kind }));
  root = () => this.choose((choice) => ({ ...choice, parent: null, before: choice.parent ? null : choice.before }));
  end = () => this.choose((choice) => ({ ...choice, before: null }));

  /** Only the move source can also come from the displayed exact chapter lookup. */
  observe = (occurrenceId: string, role: 'parent' | 'before' | 'removal' | 'update' | 'move') => {
    if (this.state.kind !== 'active') return;
    const page = this.state.outline.snapshot();
    if (
      page.kind !== 'ready' ||
      page.page.kind !== 'structure' ||
      page.page.sourceRevisionId !== null ||
      page.page.catalogueId !== this.state.outlineAddress.catalogueId ||
      page.page.revisionId !== this.state.head
    )
      return;
    const item =
      page.page.items.find((row) => row.occurrenceId === occurrenceId) ??
      (role === 'move' ? this.chapterForEditor(occurrenceId)?.item : undefined);
    if (!item) return;
    if (item.availability === 'unavailable') {
      if (role !== 'removal' || item.kind !== 'chapter') return;
      const removal: DraftRemovalAnchor = {
        revisionId: page.page.revisionId,
        confirmed: true,
        item: {
          availability: 'unavailable',
          kind: 'chapter',
          occurrenceId,
          parentId: item.parentId,
          position: item.position,
        },
      };
      this.choose((choice) => ({ ...choice, kind: 'remove', removal }));
      return;
    }
    const sameTitle = page.page.items.some(
      (other) =>
        other.availability === 'available' &&
        other.occurrenceId !== item.occurrenceId &&
        other.title.trim().toLowerCase() === item.title.trim().toLowerCase(),
    );
    const anchor: DraftPointAnchor = {
      revisionId: this.state.head,
      confirmed: true,
      ...(sameTitle ? { sameTitle } : {}),
      item: { ...item },
    };
    this.choose((choice) => {
      if (role === 'move') return { ...choice, move: anchor, kind: 'move' };
      if (role === 'update') return { ...choice, update: anchor, kind: 'update', versionHead: null, manuscript: null };
      if (role === 'parent')
        return item.kind === 'part'
          ? {
              ...choice,
              parent: anchor,
              before: choice.parent?.item.occurrenceId === item.occurrenceId ? choice.before : null,
            }
          : choice;
      if (role === 'before')
        return item.parentId === (choice.parent?.item.occurrenceId ?? null) ? { ...choice, before: anchor } : choice;
      return { ...choice, removal: anchor, kind: 'remove' };
    });
    if (role === 'update' && this.state.kind === 'active' && this.canEdit()) {
      this.setTitle(item.title);
      // A manuscript has one pinned version. Posts can also use a separately chosen draft.
      if (item.kind === 'chapter' && 'documentId' in item.target) return this.readUpdateVersion();
    }
  };

  admitsPost = (postId: string) =>
    this.isCurrent() &&
    this.state.kind === 'active' &&
    this.state.choice.update?.item.kind === 'chapter' &&
    'postId' in this.state.choice.update.item.target &&
    this.state.choice.update.item.target.postId === postId;

  /** A manuscript repin was acknowledged outside this visit's own command loop. */
  refresh = async () => {
    if (!this.current() || !this.canEdit() || this.state.kind !== 'active' || this.state.phase === 'review') return;
    await this.startNextEdit();
  };

  // An explicit metadata read can open one chapter outside the page. It never becomes an outline cursor.
  private located: EditableHostedChapter | null = null;

  locate = async (change: Pick<EditableHostedChapter['item'], 'occurrenceId' | 'target'>, signal: AbortSignal) => {
    const { readLocation } = this.pointOptions;
    const state = this.state;
    if (!this.current() || state.kind !== 'active' || !readLocation || signal.aborted) return null;
    const { head, outline } = state;
    const page = outline.snapshot();
    if (page.kind !== 'ready' || page.page.revisionId !== head) return null;
    const row = page.page.items.find((item) => item.occurrenceId === change.occurrenceId);
    const item = row ?? (await readLocation(head, change.occurrenceId, signal));
    if (
      !this.current() ||
      signal.aborted ||
      this.state !== state ||
      outline.snapshot() !== page ||
      item?.availability !== 'available' ||
      item.kind !== 'chapter' ||
      item.occurrenceId !== change.occurrenceId ||
      !sameHostedSource(item.target, change.target)
    )
      return null;
    this.located = { revisionId: head, item };
    return item;
  };

  clearLocation = () => {
    this.located = null;
  };

  chapterForEditor = (occurrenceId: string): EditableHostedChapter | null => {
    if (!this.current() || !this.canEdit() || this.state.kind !== 'active' || this.state.phase === 'review')
      return null;
    const page = this.state.outline.snapshot();
    if (page.kind !== 'ready' || page.page.revisionId !== this.state.head) return null;
    const located = this.located;
    const item =
      page.page.items.find((row) => row.occurrenceId === occurrenceId) ??
      (located?.revisionId === this.state.head && located.item.occurrenceId === occurrenceId ? located.item : null);
    if (item?.availability !== 'available' || item.kind !== 'chapter') return null;
    if ('documentId' in item.target && !isPointManuscript(this.options.owner, item.target)) return null;
    return { revisionId: this.state.head, item };
  };

  canReadDraft = () =>
    this.pointOptions.readDraft !== undefined &&
    this.state.kind === 'active' &&
    this.state.choice.update?.item.kind === 'chapter' &&
    'postId' in this.state.choice.update.item.target;

  readCurrentDraft = async () => {
    if (!this.current() || !this.canEdit() || this.state.kind !== 'active') return;
    const state = this.state;
    const anchor = state.choice.update;
    const readDraft = this.pointOptions.readDraft;
    if (!readDraft || !anchor?.confirmed || anchor.revisionId !== state.head || anchor.item.kind !== 'chapter') return;
    const target = anchor.item.target;
    if ('documentId' in target) return;
    const request = new AbortController();
    this.request = request;
    this.update({ ...state, phase: 'preparing', selection: null, intent: null, error: null });
    try {
      const opened = await readDraft(target.postId, request.signal);
      if (!this.current(request)) return;
      if (
        opened.ok &&
        opened.value.revision.exact.postId === target.postId &&
        opened.value.native?.threadId === target.threadId &&
        opened.value.permissions.edit &&
        opened.value.visibility === 'draft'
      ) {
        this.update({
          ...state,
          phase: 'idle',
          selection: opened.value,
          choice: { ...state.choice, versionHead: state.head },
          intent: null,
          error: null,
        });
      } else {
        this.update({
          ...state,
          phase: 'rejected',
          selection: null,
          intent: null,
          error: opened.ok
            ? { kind: 'unavailable', message: m.studio_workspace_open_saved({}, { locale: this.options.locale }) }
            : opened.error,
        });
      }
    } finally {
      if (this.request === request) this.request = null;
    }
  };

  readUpdateVersion = async () => {
    if (!this.current() || !this.canEdit() || this.state.kind !== 'active') return;
    const state = this.state;
    const anchor = state.choice.update;
    if (!anchor?.confirmed || anchor.revisionId !== state.head || anchor.item.kind !== 'chapter') return;
    const item = anchor.item;
    const request = new AbortController();
    this.request = request;
    const cleared = {
      ...state,
      selection: null,
      choice: { ...state.choice, versionHead: null, manuscript: null },
      intent: null,
      error: null,
    };
    this.update({ ...cleared, phase: 'preparing' });
    try {
      const result = await readPointVersion(
        this.pointOptions,
        item.target,
        this.pointOptions.readTarget,
        request.signal,
      );
      if (!this.current(request)) return;
      if (!result.ok) {
        this.update({ ...cleared, phase: 'rejected', error: result.error });
        return;
      }
      const version = result.value;
      const choice = { ...cleared.choice, versionHead: state.head };
      if ('view' in version) {
        this.update({ ...cleared, phase: 'idle', choice: { ...choice, manuscript: version } });
      } else {
        this.update({
          ...cleared,
          phase: 'idle',
          choice,
          selection: { revision: version, permissions: { edit: true, publish: false } },
        });
      }
    } finally {
      if (this.request === request) this.request = null;
    }
  };

  protected override resumeSelection() {
    if (this.state.kind === 'active' && this.state.choice.kind === 'chapter' && this.state.selection)
      return this.rereadVersion();
  }

  /** Reread the original exact revision through the Post owner; never reopen its latest head. */
  rereadVersion = async () => {
    if (!this.current() || !this.canEdit() || this.state.kind !== 'active' || !this.state.selection) return;
    const state = this.state;
    const request = new AbortController();
    this.request = request;
    this.update({ ...state, phase: 'preparing', intent: null, error: null });
    try {
      const result = await this.pointOptions.readVersion(state.selection!, request.signal);
      if (!this.current(request)) return;
      this.update(
        result.ok
          ? {
              ...state,
              selection: { ...state.selection!, revision: result.value },
              choice: { ...state.choice, versionHead: state.head },
              phase: 'idle',
              intent: null,
              error: null,
            }
          : { ...state, phase: 'rejected', intent: null, error: result.error },
      );
    } finally {
      if (this.request === request) this.request = null;
    }
  };
}
