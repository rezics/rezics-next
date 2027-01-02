import { withProfileDeadline } from './profile-request-deadline';
import {
  profileChanges,
  profileCommandValues,
  profilePatchAdmitted,
  profileReadDenied,
  type ObservedProfile,
  type ProfilePatch,
  type ProfileSaveResult,
  type ProfileValues,
} from './profile-model';
import { profileReadFailure, type EditableProfileFailure } from './profile-failure';
import type { ProfileEditing } from './editable-profile-source';
import { isPlatformClosedError } from './ports/vocabulary';
import { preferenceRetryDeadline, type SettingsAmbient } from './ports/ambient';
import type { SettingsContentFailureReader } from './ports/content';

export type ProfileScope = 'profile' | 'views';
export function profileForScope(known: ProfileValues, draft: ProfileValues, scope: ProfileScope): ProfileValues {
  return scope === 'profile'
    ? {
        ...known,
        displayName: draft.displayName,
        biography: draft.biography,
        avatar: draft.avatar,
        links: draft.links,
      }
    : {
        ...known,
        publicViews: draft.publicViews,
        ...(known.kind === 'organization' ? { speakersListed: draft.speakersListed } : {}),
      };
}

export type ProfileAttempt = Readonly<{
  before: ProfileValues;
  patch: ProfilePatch;
  after: ProfileValues;
  idempotencyKey: string;
  scope: ProfileScope;
}>;
export type ProfileEditorIO = {
  read: (signal?: AbortSignal) => Promise<ObservedProfile>;
  save: (attempt: ProfileAttempt, signal?: AbortSignal) => Promise<ProfileSaveResult>;
  mediaFailure?: SettingsContentFailureReader;
  confirmed?: (profile: ObservedProfile) => void;
  isCurrent?: () => boolean;
  canWrite?: () => boolean;
  ambient: SettingsAmbient;
};
export type ProfileEditorState = {
  known: ProfileValues | null;
  draft: ProfileValues | null;
  attempt: ProfileAttempt | null;
  acknowledged: boolean;
  phase: 'loading' | 'idle' | 'saving' | 'reloading' | 'saved' | 'uncertain' | 'refused' | 'review' | 'unavailable';
  scope: ProfileScope;
  readAuthority: 'pending' | 'allowed' | 'denied';
  /** Presentation only: current reads are shared by both callers, independently of the last command's scope. */
  readStatus?: 'checking' | 'confirming' | 'failed' | undefined;
  commandRetryAt: number;
  readRetryAt: number;
  publishedHandle?: string | null | undefined;
  /** Current field advice; null retires action authority, undefined keeps test/local drafts writable. */
  editing?: ProfileEditing | null | undefined;
  failure?: (EditableProfileFailure & { message: string }) | undefined;
};

function observationEditing(current: ObservedProfile): ProfileEditing | null | undefined {
  return 'editing' in current ? (current.editing ?? null) : undefined;
}

function failureMetadata(
  error: unknown,
  mediaFailure: SettingsContentFailureReader = () => undefined,
): EditableProfileFailure | undefined {
  return (
    profileReadFailure(error, mediaFailure) ??
    (isPlatformClosedError(error) ? { status: 403, code: 'platform_closed' } : undefined)
  );
}

function extendRetryDeadline(current: number, retryAfter: string | undefined, now: number): number {
  return Math.max(current, preferenceRetryDeadline(retryAfter, now));
}

function frozen<T extends object>(value: T): T {
  Object.values(value).forEach((part) => {
    if (part && typeof part === 'object') frozen(part);
  });
  return Object.freeze(value);
}

/** Apply only edits made since base, including individual merge-patch view flags. */
export function rebaseProfile(base: ProfileValues, draft: ProfileValues, current: ProfileValues): ProfileValues {
  const patch = profileChanges(base, draft);
  return {
    ...current,
    ...(patch.displayName !== undefined ? { displayName: draft.displayName } : {}),
    ...(patch.biography !== undefined ? { biography: draft.biography } : {}),
    ...(patch.avatar !== undefined ? { avatar: draft.avatar } : {}),
    ...(patch.links !== undefined ? { links: draft.links } : {}),
    publicViews: { ...current.publicViews, ...patch.publicViews },
    ...(patch.speakersListed !== undefined ? { speakersListed: patch.speakersListed } : {}),
  };
}

export function profileFieldErrors(profile: ProfileValues): Record<string, 'text' | 'label' | 'url' | 'links'> {
  const errors: ReturnType<typeof profileFieldErrors> = {};
  if ((profile.displayName?.length ?? 0) > 4096) errors.displayName = 'text';
  if ((profile.biography?.length ?? 0) > 4096) errors.biography = 'text';
  return { ...errors, ...profileLinkErrors(profile.links) };
}

export function profileLinkErrors(links: ProfileValues['links'], allowEmptyFields = false) {
  const errors: Record<string, 'label' | 'url' | 'links'> = {};
  if (links.length > 5) errors.links = 'links';
  links.forEach((link, index) => {
    // A label must name the link; keep its exact text in the draft when validation fails.
    if ((!allowEmptyFields && !link.label.trim()) || Array.from(link.label).length > 64)
      errors[`label-${index}`] = 'label';
    if (allowEmptyFields && !link.url) return;
    try {
      const url = new URL(link.url);
      if (
        url.protocol !== 'https:' ||
        !url.hostname ||
        url.username ||
        url.password ||
        Array.from(link.url).length > 2048 ||
        /[\u0000-\u0020\u007f]/.test(link.url) ||
        !/^https:\/\/[^/@\s]+(?:[/?#]|$)/i.test(link.url)
      )
        errors[`url-${index}`] = 'url';
    } catch {
      errors[`url-${index}`] = 'url';
    }
  });
  return errors;
}

/** One account's profile and view controls share drafts, readback and one in-memory unresolved command. */
export class ProfileEditor {
  private state: ProfileEditorState;
  private listeners = new Set<() => void>();
  private active = true;
  private lifetime = new AbortController();
  private readVersion = 0;
  private pending = false;
  // Value comparisons alone cannot distinguish a later edit back to the original value.
  // Keep these edits across unknown outcomes and retries of the same immutable attempt.
  private laterEdits: ProfilePatch = {};
  constructor(
    private io: ProfileEditorIO,
    initial: ProfileValues | null = null,
  ) {
    this.state = {
      known: initial,
      draft: initial,
      attempt: null,
      acknowledged: false,
      phase: initial ? 'idle' : 'loading',
      scope: 'profile',
      readAuthority: initial ? 'allowed' : 'pending',
      commandRetryAt: 0,
      readRetryAt: 0,
    };
  }
  snapshot = () => this.state;
  isActive = () => this.active;
  subscribe = (listener: () => void) => {
    if (!this.active) return () => {};
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(patch: Partial<ProfileEditorState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  private current() {
    if (this.active && this.io.isCurrent && !this.io.isCurrent()) this.retire();
    return this.active;
  }
  /** Keep reader access independent from the current-token gate used by commands and drafts. */
  canWrite() {
    return this.current() && (this.io.canWrite?.() ?? true);
  }
  get ambient() {
    return this.io.ambient;
  }
  /** Exact current control name for keyboard return; pointer return never reads it. */
  lastFocus: string | undefined = undefined;
  /** Field name captured for the next keyboard restore; pointer return leaves focus alone. */
  pendingReturnFocus: string | undefined = undefined;
  captureReturn() {
    const { known, draft, readAuthority } = this.state;
    if (!this.current() || readAuthority !== 'allowed' || !known || !draft) return null;
    return { known, draft, ...(this.lastFocus === undefined ? {} : { lastFocus: this.lastFocus }) };
  }
  restoreReturn(snapshot: { known: ProfileValues; draft: ProfileValues; lastFocus?: string }) {
    if (!this.canWrite() || this.state.readAuthority !== 'allowed' || !this.state.known) return;
    if (snapshot.known.accountId !== this.state.known.accountId) return;
    this.lastFocus = snapshot.lastFocus;
    this.pendingReturnFocus = snapshot.lastFocus;
    const next = rebaseProfile(snapshot.known, snapshot.draft, this.state.known);
    this.edit({
      displayName: next.displayName,
      biography: next.biography,
      avatar: next.avatar,
      links: next.links,
      publicViews: next.publicViews,
      ...(next.speakersListed !== undefined ? { speakersListed: next.speakersListed } : {}),
    });
  }
  /** End this observation lifetime; an old promise must never revive it or publish confirmed data. */
  retire() {
    if (!this.active) return;
    this.active = false;
    this.lifetime.abort();
    this.readVersion++;
    this.laterEdits = {};
    this.lastFocus = undefined;
    this.pendingReturnFocus = undefined;
    this.update({
      known: null,
      draft: null,
      attempt: null,
      acknowledged: false,
      phase: 'unavailable',
      readAuthority: 'pending',
      readStatus: undefined,
      commandRetryAt: 0,
      readRetryAt: 0,
      editing: undefined,
      publishedHandle: undefined,
      failure: undefined,
    });
    this.listeners.clear();
    this.io = {
      ambient: this.io.ambient,
      read: async () => {
        throw new Error('Profile unavailable');
      },
      save: async () => {
        throw new Error('Profile unavailable');
      },
    };
  }
  receive(current: ObservedProfile) {
    if (!this.current() || this.state.readAuthority === 'denied' || this.state.acknowledged) return;
    const { known, draft } = this.state;
    if (known && current.accountId !== known.accountId) throw new Error('Profile account changed');
    const values = profileCommandValues(current);
    this.update({
      known: values,
      draft: known && draft ? this.preserveLaterEdits(rebaseProfile(known, draft, values), draft) : values,
      phase: this.state.phase === 'loading' || this.state.phase === 'unavailable' ? 'idle' : this.state.phase,
      readAuthority: 'allowed',
      editing: observationEditing(current),
      publishedHandle: current.publishedHandle,
      ...(this.state.phase === 'loading' || this.state.phase === 'unavailable' ? { readStatus: undefined } : {}),
    });
  }
  unavailable(error?: unknown) {
    if (!this.current()) return;
    const denied = profileReadDenied(error, this.io.mediaFailure);
    const failure = failureMetadata(error, this.io.mediaFailure);
    if (denied) this.readVersion++;
    this.update({
      phase: this.state.attempt ? 'uncertain' : 'unavailable',
      readStatus: 'failed',
      readRetryAt: extendRetryDeadline(this.state.readRetryAt, failure?.retryAfter, this.io.ambient.now()),
      failure: failure ? { ...failure, message: '' } : undefined,
      editing: null,
      publishedHandle: undefined,
      ...(denied ? { readAuthority: 'denied' as const } : {}),
    });
  }
  edit(patch: Partial<ProfileValues>) {
    if (!this.canWrite() || !this.state.draft || this.state.readAuthority !== 'allowed') return;
    const draft = {
      ...this.state.draft,
      ...patch,
      accountId: this.state.draft.accountId,
      kind: this.state.draft.kind,
    };
    if (this.pending || this.state.attempt) {
      const changes = profileChanges(this.state.draft, draft);
      this.laterEdits = {
        ...this.laterEdits,
        ...changes,
        publicViews: { ...this.laterEdits.publicViews, ...changes.publicViews },
      };
    }
    this.update({
      draft,
      phase: this.state.phase === 'saved' ? 'idle' : this.state.phase,
    });
  }
  private preserveLaterEdits(merged: ProfileValues, draft: ProfileValues): ProfileValues {
    const edits = this.laterEdits;
    return {
      ...merged,
      ...(edits.displayName !== undefined ? { displayName: draft.displayName } : {}),
      ...(edits.biography !== undefined ? { biography: draft.biography } : {}),
      ...(edits.avatar !== undefined ? { avatar: draft.avatar } : {}),
      ...(edits.links !== undefined ? { links: draft.links } : {}),
      publicViews: { ...merged.publicViews, ...edits.publicViews },
      ...(edits.speakersListed !== undefined ? { speakersListed: draft.speakersListed } : {}),
    };
  }
  review() {
    if (!this.current() || this.state.readAuthority !== 'allowed') return;
    this.update({ phase: this.state.attempt ? 'uncertain' : 'idle' });
  }
  async submit(scope: ProfileScope) {
    if (!this.canWrite() || this.state.commandRetryAt > this.io.ambient.now() || this.state.readAuthority !== 'allowed')
      return;
    const { known, draft, attempt, phase } = this.state;
    if (this.pending || !known || !draft || attempt || ['saving', 'reloading', 'unavailable'].includes(phase)) return;
    const after = profileForScope(known, draft, scope);
    if (scope === 'profile' && Object.keys(profileFieldErrors(after)).length) {
      this.update({ phase: 'review', scope });
      return;
    }
    const patch = profileChanges(known, after);
    if (!Object.keys(patch).length) return;
    if (!profilePatchAdmitted(patch, this.state.editing)) {
      this.update({ phase: 'review', scope });
      return;
    }
    const next = frozen(
      structuredClone({
        before: profileCommandValues(known),
        after: profileCommandValues(after),
        patch,
        scope,
        idempotencyKey: this.io.ambient.id(),
      }),
    );
    this.laterEdits = {};
    this.update({ attempt: next, acknowledged: false, scope });
    await this.send(false);
  }
  async retry() {
    if (
      !this.canWrite() ||
      this.state.commandRetryAt > this.io.ambient.now() ||
      this.pending ||
      !this.state.attempt ||
      this.state.acknowledged ||
      ['saving', 'reloading'].includes(this.state.phase)
    )
      return;
    await this.send(true);
  }
  private async send(recovering: boolean) {
    this.pending = true;
    try {
      await this.sendAttempt(recovering);
    } finally {
      this.pending = false;
    }
  }
  private async sendAttempt(recovering: boolean) {
    const attempt = this.state.attempt;
    if (!attempt) return;
    this.update({ phase: 'saving', readStatus: undefined, failure: undefined });
    let result: ProfileSaveResult;
    try {
      result = await withProfileDeadline(
        (signal) => this.io.save(attempt, signal),
        this.lifetime.signal,
        this.io.ambient.timer,
      );
    } catch (error) {
      if (!this.current()) return;
      const failure = failureMetadata(error, this.io.mediaFailure);
      this.update({
        phase: 'uncertain',
        commandRetryAt: extendRetryDeadline(this.state.commandRetryAt, failure?.retryAfter, this.io.ambient.now()),
        failure: failure ? { ...failure, message: '' } : undefined,
      });
      if (!failure) await this.checkAfterWrite();
      return;
    }
    if (!this.current()) return;
    if (!result.ok) {
      const uncertain = recovering || result.status >= 500;
      this.update({
        phase: uncertain ? 'uncertain' : 'refused',
        attempt: uncertain ? attempt : null,
        commandRetryAt: extendRetryDeadline(
          this.state.commandRetryAt,
          result.failure?.retryAfter,
          this.io.ambient.now(),
        ),
        failure: { ...result.failure, status: result.status, message: result.message },
      });
      if (result.status === 409 || (result.status >= 500 && !result.failure)) await this.checkAfterWrite();
      return;
    }
    // Keep the command acknowledgement independent from the current read and its advice.
    const denied = this.state.readAuthority === 'denied';
    this.update({
      acknowledged: true,
      phase: denied ? 'uncertain' : 'reloading',
      ...(!denied ? { readStatus: 'confirming' as const } : {}),
    });
    // A refusal of current reads is not permission to republish an earlier projection or acknowledgement.
    if (denied) return;
    // A new acknowledgement and a replay are both historical. Always read the current native profile.
    await this.readCurrent(true);
  }
  private async checkAfterWrite() {
    // A current projection can reconcile the draft, but only a receipt can retire an unresolved command.
    if (!this.current() || this.state.readAuthority !== 'allowed' || this.state.readStatus === 'failed') return;
    const now = this.io.ambient.now();
    if (this.state.commandRetryAt > now || this.state.readRetryAt > now) return;
    this.update({ phase: 'reloading', readStatus: 'checking' });
    await this.readCurrent(false);
  }
  private async readCurrent(acknowledged: boolean) {
    if (!this.current()) return;
    const version = this.readVersion;
    try {
      const current = await withProfileDeadline(
        (signal) => this.io.read(signal),
        this.lifetime.signal,
        this.io.ambient.timer,
      );
      if (!this.current() || version !== this.readVersion) return;
      this.finishRead(current, acknowledged);
    } catch (error) {
      if (this.current() && version === this.readVersion) this.unavailable(error);
    }
  }
  private finishRead(current: ObservedProfile, acknowledged: boolean) {
    const { attempt, known, draft } = this.state;
    const values = profileCommandValues(current);
    const editing = observationEditing(current);
    if (known && known.accountId !== values.accountId) throw new Error('Profile account changed');
    if (!draft) {
      this.update({
        known: values,
        draft: values,
        acknowledged: false,
        phase: 'idle',
        readAuthority: 'allowed',
        readStatus: undefined,
        editing,
        publishedHandle: current.publishedHandle,
        failure: undefined,
      });
    } else if (attempt) {
      // Compare only the command's fields: unrelated current changes must not invalidate confirmation.
      const confirmed =
        Object.keys(profileChanges(values, rebaseProfile(attempt.before, attempt.after, values))).length === 0;
      const commandAcknowledged = acknowledged || this.state.acknowledged;
      const rebased = rebaseProfile(commandAcknowledged || confirmed ? attempt.after : attempt.before, draft, values);
      const nextDraft = this.preserveLaterEdits(rebased, draft);
      const submittedDraft = profileForScope(values, nextDraft, attempt.scope);
      const hasDraftChanges = Object.keys(profileChanges(values, submittedDraft)).length > 0;
      this.update({
        known: values,
        draft: nextDraft,
        attempt: commandAcknowledged ? null : attempt,
        acknowledged: commandAcknowledged ? false : this.state.acknowledged,
        phase: commandAcknowledged ? (hasDraftChanges || !confirmed ? 'review' : 'saved') : 'uncertain',
        failure: undefined,
        readAuthority: 'allowed',
        readStatus: undefined,
        editing,
        publishedHandle: current.publishedHandle,
      });
    } else {
      const nextDraft = this.preserveLaterEdits(known ? rebaseProfile(known, draft, values) : values, draft);
      this.update({
        known: values,
        draft: nextDraft,
        acknowledged: false,
        phase: Object.keys(profileChanges(values, nextDraft)).length ? 'review' : 'idle',
        failure: undefined,
        readAuthority: 'allowed',
        readStatus: undefined,
        editing,
        publishedHandle: current.publishedHandle,
      });
    }
    if (!this.state.attempt) this.laterEdits = {};
    if (this.current() && this.state.readAuthority === 'allowed') this.io.confirmed?.(current);
  }
  async reload() {
    if (
      !this.current() ||
      this.state.readRetryAt > this.io.ambient.now() ||
      this.pending ||
      ['saving', 'reloading'].includes(this.state.phase)
    )
      return;
    if (!this.state.attempt) this.laterEdits = {};
    this.pending = true;
    this.update({ phase: 'reloading', readStatus: 'checking', failure: undefined });
    try {
      await this.readCurrent(false);
    } finally {
      this.pending = false;
    }
  }
}

type ProfileSession = { state: string; subject?: string | null; csrfToken: string | null };
type ProfileActor = { subject: string; incarnation: string };
type ProfileReader = { subject: string; csrfToken: string | null };
function profileReader(session: ProfileSession | undefined): ProfileReader | null {
  return session?.state === 'signed-in' && session.subject
    ? { subject: session.subject, csrfToken: session.csrfToken }
    : null;
}
function profileActor(session: ProfileSession | undefined): ProfileActor | null {
  return session?.state === 'signed-in' && session.subject && session.csrfToken
    ? { subject: session.subject, incarnation: session.csrfToken }
    : null;
}

/** Exactly one observation, with no history to reuse after an interrupted or replaced session. */
export class ProfileEditorSession {
  readonly reader: ProfileReader | null;
  readonly actor: ProfileActor | null;
  readonly key: readonly ['settings', 'profile', string | null, string | null, string];
  readonly editor: ProfileEditor;
  private readonly observedState: string;
  private readonly observedSubject: string | null | undefined;
  private readonly observedCsrfToken: string | null;
  private active = true;
  constructor(
    session: ProfileSession,
    createIO: (owner: ProfileEditorSession) => Omit<ProfileEditorIO, 'ambient'>,
    ambient: SettingsAmbient,
  ) {
    this.observedState = session.state;
    this.observedSubject = session.subject;
    this.observedCsrfToken = session.csrfToken;
    this.reader = profileReader(session);
    this.actor = profileActor(session);
    // Keep the original CSRF identity in memory for writes; never put it in a query key.
    this.key = ['settings', 'profile', this.reader?.subject ?? null, null, ambient.id()];
    const io = createIO(this);
    this.editor = new ProfileEditor({
      ...io,
      ambient,
      read: async (signal) => {
        if (!this.canRead()) throw new Error('Profile unavailable');
        return io.read(signal);
      },
      isCurrent: () => this.isActive() && (io.isCurrent?.() ?? true),
      canWrite: () => this.canWrite() && (io.canWrite?.() ?? true),
    });
    if (!this.reader) this.editor.unavailable();
  }
  matches(session: ProfileSession | undefined) {
    return (
      this.active &&
      this.editor.isActive() &&
      this.observedState === session?.state &&
      this.observedSubject === session?.subject &&
      this.observedCsrfToken === session?.csrfToken
    );
  }
  isCurrent = () => this.active && !!this.reader && this.editor.isActive();
  canRead = () => this.active && !!this.reader && this.editor.isActive();
  canWrite = () => this.active && !!this.actor && this.editor.isActive();
  private isActive = () => this.active && this.editor.isActive();
  retire() {
    this.active = false;
    this.editor.retire();
  }
}
