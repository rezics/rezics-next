import { deviceDraftViewerMatches, observeDeviceDraftViewerChange } from '../session/device-draft-viewer';
import { readStudioAuthoringAdmission } from './authoring-admission';
import { sameExact, type StudioRevision } from './contract';
import type { StudioController, WorkingDocument } from './controller';
import type { DeviceDraft, DeviceDraftEntry, DeviceDraftScope } from './device-draft';
import {
  quarantineStudioDeviceDraft,
  subscribeStudioDeviceDraftQuarantine,
  type StudioDeviceDraftVault,
} from './device-draft-vault';

export type DeviceDraftStatus = 'ready' | 'saving' | 'changed' | 'unavailable' | 'offline' | 'rechecking';

export function canStoreDeviceDraft(selected: WorkingDocument | null): selected is WorkingDocument {
  return selected?.source.visibility === 'draft' && selected.source.permissions.edit;
}

/** One exact selection owns its encrypted queue and independent current-head observation. */
export class DeviceDraftVisit {
  private readonly request = new AbortController();
  private readonly receipt: StudioRevision;
  private selected: WorkingDocument | null = null;
  private queued: DeviceDraft | 'remove' | null = null;
  private write: Promise<void> | null = null;
  private submissionUnknown: boolean;
  private writeFailed = false;
  private status: DeviceDraftStatus = 'ready';
  private read: AbortController | null = null;

  constructor(
    private readonly controller: StudioController,
    private readonly scope: DeviceDraftScope,
    private readonly vault: StudioDeviceDraftVault,
    private entry: DeviceDraftEntry | null,
    private current: StudioRevision,
    originalReceipt: StudioRevision,
    private readonly onStatus: (status: DeviceDraftStatus, entry: DeviceDraftEntry | null) => void,
    private readonly onDenied: () => void,
  ) {
    this.receipt = entry?.draft.receipt ?? originalReceipt;
    this.submissionUnknown = entry?.draft.submission === 'unknown';
  }

  private isCurrent() {
    return (
      !this.request.signal.aborted &&
      this.controller.current() &&
      this.controller.snapshot().selected?.source.revision.exact.postId === this.scope.postId
    );
  }

  private report() {
    if (this.isCurrent()) this.onStatus(this.status, this.entry);
  }

  private observe() {
    if (!this.isCurrent()) return;
    const state = this.controller.snapshot();
    const selected = state.selected;
    if (state.result === 'saved' || state.result === 'saved-newer' || state.result === 'discarded')
      this.submissionUnknown = false;
    if (selected === this.selected) return;
    const previous = this.selected;
    this.selected = selected;
    if (!canStoreDeviceDraft(selected) || selected.snapshotPending || selected.invalid) return;
    if (selected.dirty) {
      if (state.result === 'saved-newer') this.current = selected.source.revision;
      if (previous?.body === selected.body && previous.title === selected.title && previous.source === selected.source)
        return;
      this.queue(selected);
    } else if (previous?.dirty && (state.result === 'saved' || state.result === 'discarded')) {
      this.queued = 'remove';
      void this.flush();
    }
  }

  private queue(selected: WorkingDocument) {
    const { body, title, source } = selected;
    this.queued = {
      base: source.revision,
      local: { title, body, mediaIds: this.controller.documentMediaIds(body) },
      current: this.current,
      receipt: this.receipt,
      ...(this.submissionUnknown ? { submission: 'unknown' as const } : {}),
    };
    void this.flush();
  }

  private flush() {
    if (this.write || this.writeFailed || !this.queued || !this.isCurrent()) return;
    this.write = this.drain().finally(() => {
      this.write = null;
      this.flush();
    });
  }

  private async drain() {
    if (this.status === 'ready' || this.status === 'offline') this.status = 'saving';
    this.report();
    try {
      while (this.queued && this.isCurrent()) {
        const action = this.queued;
        this.queued = null;
        if (action === 'remove') {
          if (!this.entry) continue;
          const result = await this.vault.remove(this.entry.token, this.request.signal);
          if (result.state !== 'removed') {
            this.fail(result.state, action);
            break;
          }
          this.entry = null;
        } else {
          const result = await this.vault.write(action, this.entry?.token ?? null, this.request.signal);
          if (result.state !== 'saved') {
            this.fail(result.state, action);
            break;
          }
          this.entry = { draft: action, token: result.token };
        }
      }
    } catch {
      this.writeFailed = true;
      this.status = 'unavailable';
    } finally {
      if (this.status === 'saving') this.status = navigator.onLine === false ? 'offline' : 'ready';
      this.report();
    }
  }

  private fail(state: string, action: DeviceDraft | 'remove') {
    this.queued ??= action;
    this.writeFailed = true;
    this.status = state === 'changed' ? 'changed' : 'unavailable';
  }

  retry = () => {
    if (this.status === 'changed') return;
    if (this.writeFailed) {
      this.writeFailed = false;
      this.status = navigator.onLine ? 'ready' : 'offline';
      void this.flush();
    }
    void this.recheck();
  };

  offline = () => {
    if (!this.isCurrent()) return;
    this.read?.abort();
    this.controller.setDeviceNativeBlocked(true);
    if (!this.writeFailed) this.status = this.write ? 'saving' : 'offline';
    this.report();
  };

  recheck = async () => {
    if (!this.isCurrent()) return;
    if (navigator.onLine === false) return this.offline();
    this.read?.abort();
    const request = new AbortController();
    this.read = request;
    const signal = AbortSignal.any([this.request.signal, request.signal]);
    this.controller.setDeviceNativeBlocked(true);
    if (!this.writeFailed) this.status = 'rechecking';
    this.report();
    try {
      const grant = await readStudioAuthoringAdmission({
        data: { accountId: this.scope.accountId, feature: 'studio_device_drafts' },
        signal,
      });
      if (signal.aborted || !this.isCurrent()) return;
      if (grant === 'denied') return this.deny();
      const head = grant === 'available' ? await this.controller.readDeviceDraftHead(this.scope.postId, signal) : null;
      if (signal.aborted || !this.isCurrent()) return;
      if (!head?.ok) {
        if (head?.error.kind === 'denied' || head?.error.kind === 'withdrawn') return this.deny();
        if (!this.writeFailed) this.status = 'unavailable';
        return;
      }
      const changed = !sameExact(this.current.exact, head.value.revision.exact);
      this.current = head.value.revision;
      this.controller.observeDeviceDraftHead(head.value);
      const selected = this.controller.snapshot().selected;
      if (changed && canStoreDeviceDraft(selected) && selected.dirty && !selected.snapshotPending && !selected.invalid)
        this.queue(selected);
      this.controller.setDeviceNativeBlocked(false);
      if (!this.writeFailed) this.status = this.write ? 'saving' : 'ready';
    } catch {
      if (!signal.aborted && !this.writeFailed) this.status = 'unavailable';
    } finally {
      if (!signal.aborted) this.report();
    }
  };

  private deny() {
    void quarantineStudioDeviceDraft(this.scope);
    this.retire();
  }

  private retire = () => {
    this.controller.retireDeviceSelection(this.scope.postId);
    this.onDenied();
    this.close();
  };

  private beforeSave = async (signal: AbortSignal) => {
    const selected = this.controller.snapshot().selected;
    if (signal.aborted || !this.isCurrent() || !canStoreDeviceDraft(selected)) return false;
    const grant = await readStudioAuthoringAdmission({
      data: { accountId: this.scope.accountId, feature: 'studio_device_drafts' },
      signal,
    });
    if (signal.aborted || !this.isCurrent()) return false;
    if (grant === 'denied') this.deny();
    if (grant !== 'available') return false;
    const live = this.controller.snapshot().selected;
    if (!canStoreDeviceDraft(live)) return false;
    this.submissionUnknown = true;
    this.queue(live);
    while (this.write && !signal.aborted && this.isCurrent()) await this.write;
    return !signal.aborted && this.isCurrent() && !this.writeFailed && this.entry?.draft.submission === 'unknown';
  };

  connect() {
    const releaseFence = this.controller.bindDeviceSaveFence(this.beforeSave);
    const retainedCurrent = this.entry?.draft.current;
    if (retainedCurrent && sameExact(retainedCurrent.exact, this.current.exact)) {
      this.selected = this.controller.snapshot().selected;
    } else {
      this.observe();
    }
    const stopQuarantine = subscribeStudioDeviceDraftQuarantine(this.scope, this.retire);
    const stopViewer = observeDeviceDraftViewerChange(() => {
      if (!deviceDraftViewerMatches(this.scope.accountId, this.scope.authorizationEpoch)) this.retire();
    });
    const stop = this.controller.subscribe(() => this.observe());
    window.addEventListener('online', this.recheck);
    window.addEventListener('offline', this.offline);
    window.addEventListener('focus', this.recheck);
    const visible = () => {
      if (document.visibilityState === 'visible') void this.recheck();
    };
    document.addEventListener('visibilitychange', visible);
    const protectPending = (event: BeforeUnloadEvent) => {
      if (!this.isCurrent() || (!this.write && !this.queued && !this.writeFailed)) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', protectPending);
    if (navigator.onLine === false) this.offline();
    return () => {
      stop();
      stopQuarantine();
      stopViewer();
      releaseFence();
      window.removeEventListener('online', this.recheck);
      window.removeEventListener('offline', this.offline);
      window.removeEventListener('focus', this.recheck);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('beforeunload', protectPending);
      this.close();
    };
  }

  close() {
    this.request.abort();
    this.read?.abort();
    this.vault.close();
    this.controller.setDeviceNativeBlocked(false);
  }
}
