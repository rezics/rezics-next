import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { getLocale } from '../paraglide/runtime.js';
import {
  admitDeviceDraftViewer,
  deviceDraftViewerMatches,
  deviceViewerObservationTime,
} from '../session/device-draft-viewer';
import { useStudioAuthoringAdmission } from './use-studio-authoring-admission';
import { readStudioAuthoringAdmission } from './authoring-admission';
import type { StudioController, WorkingDocument } from './controller';
import type { DeviceDraftEntry, DeviceDraftScope } from './device-draft';
import { openGrantedStudioDeviceDraft, quarantineStudioDeviceDraft } from './device-draft-vault';
import { fetchStudioDeviceRead } from './device-draft-transport';
import { canStoreDeviceDraft, DeviceDraftVisit, type DeviceDraftStatus } from './device-draft-visit';
import { deviceDraftCopy } from './device-draft-copy';
import { DeviceDraftVersions } from './device-draft-versions';
import { deviceDraftOfflineHref, prepareDeviceDraftOffline } from './device-draft-offline-link';

export type StudioDeviceDraftViewer = Readonly<{ accountId: string; authnEpoch: number }>;

export function DeviceDraftControl({
  controller,
  viewer,
  selected,
  onNotice,
}: {
  controller: StudioController;
  onNotice: (message: string | null) => void;
  viewer: StudioDeviceDraftViewer;
  selected: WorkingDocument | null;
}) {
  const admission = useStudioAuthoringAdmission(viewer.accountId, 'studio_device_drafts');
  if (!canStoreDeviceDraft(selected)) return null;
  const scope = {
    accountId: viewer.accountId,
    authorizationEpoch: String(viewer.authnEpoch),
    projectId: controller.input.projectId,
    postId: selected.source.revision.exact.postId,
  };
  return (
    <DeviceDraftSelection
      key={JSON.stringify(scope)}
      granted={admission === 'available'}
      denied={admission === 'denied'}
      {...{ controller, scope, selected, onNotice }}
    />
  );
}

function DeviceDraftSelection({
  controller,
  onNotice,
  granted,
  denied,
  scope,
  selected,
}: {
  controller: StudioController;
  onNotice: (message: string | null) => void;
  granted: boolean;
  denied: boolean;
  scope: DeviceDraftScope;
  selected: WorkingDocument;
}) {
  const [shown, setShown] = useState(false);
  const [status, setStatus] = useState<DeviceDraftStatus | 'opening' | 'locked' | 'denied'>();
  const [entry, setEntry] = useState<DeviceDraftEntry | null>(null);
  const [offlinePreparation, setOfflinePreparation] = useState<'preparing' | 'ready' | 'failed'>('preparing');
  const [offlineAvailable, setOfflineAvailable] = useState(false);
  const [offlineAttempt, setOfflineAttempt] = useState(0);
  const [visit, setVisit] = useState<DeviceDraftVisit>();
  const request = useRef<AbortController | null>(null);
  const id = useId();

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => visit?.connect(), [visit]);
  const { accountId, authorizationEpoch, postId } = scope;
  useEffect(() => {
    if (!visit || denied) return;
    const request = new AbortController();
    const { signal } = request;
    const current = () =>
      !signal.aborted &&
      controller.current() &&
      controller.snapshot().selected?.source.revision.exact.postId === postId &&
      deviceDraftViewerMatches(accountId, authorizationEpoch);
    if (!current()) return;
    setOfflinePreparation('preparing');
    void prepareDeviceDraftOffline(signal, (available) => {
      if (current()) setOfflineAvailable(available);
    }).then((result) => {
      if (result !== 'cancelled' && current()) setOfflinePreparation(result);
    });
    return () => request.abort();
  }, [accountId, authorizationEpoch, controller, denied, offlineAttempt, postId, visit]);

  const copy = deviceDraftCopy[getLocale()];
  // Recovery and access failures must stay visible even after the author closes Draft actions.
  const warning =
    status && (granted || visit) && ['unavailable', 'changed', 'offline', 'denied', 'rechecking'].includes(status)
      ? copy[status]
      : null;
  useEffect(() => {
    if (!warning) return;
    onNotice(warning);
    return () => onNotice(null);
  }, [warning, onNotice]);
  if (!granted && !visit) return null;
  const actionClass = 'ui-control h-auto min-h-10 w-fit max-w-full whitespace-normal py-2';
  const offlineStatus =
    offlineAvailable && offlinePreparation !== 'ready'
      ? offlinePreparation === 'failed'
        ? 'updateFailed'
        : 'updating'
      : offlinePreparation;
  const displayedStatus = visit
    ? selected.invalid
      ? 'unavailable'
      : selected.snapshotPending
        ? 'saving'
        : status
    : status;
  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!granted || visit || request.current) return;
    const form = event.currentTarget;
    const passphrase = new FormData(form).get('passphrase');
    if (typeof passphrase !== 'string') return;
    form.reset();
    const pending = new AbortController();
    request.current = pending;
    const { signal } = pending;
    const observedAt = deviceViewerObservationTime();
    const current = () =>
      !signal.aborted &&
      controller.current() &&
      controller.snapshot().selected?.source.revision.exact.postId === scope.postId;
    setStatus('opening');
    controller.setDeviceNativeBlocked(true);
    try {
      const grant = await readStudioAuthoringAdmission({
        data: { accountId: scope.accountId, feature: 'studio_device_drafts' },
        signal,
        fetch: fetchStudioDeviceRead,
      });
      if (!current()) return;
      if (grant !== 'available') {
        if (grant === 'denied') void quarantineStudioDeviceDraft(scope);
        return setStatus(grant);
      }
      const head = await controller.readDeviceDraftHead(scope.postId, signal);
      if (!current()) return;
      if (!head.ok) {
        if (head.error.kind === 'denied' || head.error.kind === 'withdrawn') void quarantineStudioDeviceDraft(scope);
        return setStatus(head.error.kind === 'denied' ? 'denied' : 'unavailable');
      }
      const opened = await openGrantedStudioDeviceDraft(scope, passphrase, signal);
      if (!current()) {
        if (opened.state === 'ready') opened.vault.close();
        return;
      }
      if (opened.state !== 'ready') return setStatus(opened.state === 'locked' ? 'locked' : 'unavailable');
      if (!admitDeviceDraftViewer(scope.accountId, scope.authorizationEpoch, observedAt)) {
        opened.vault.close();
        return setStatus('unavailable');
      }
      if (opened.entry && !controller.restoreDeviceDraft(opened.entry.draft, head.value)) {
        opened.vault.close();
        setStatus('changed');
        return;
      }
      if (!opened.entry) controller.observeDeviceDraftHead(head.value);
      const next = new DeviceDraftVisit(
        controller,
        scope,
        opened.vault,
        opened.entry,
        head.value.revision,
        selected.source.revision,
        (nextStatus, currentEntry) => {
          setEntry(currentEntry);
          setStatus(nextStatus);
        },
        () => {
          setEntry(null);
          setOfflineAvailable(false);
          setVisit(undefined);
          setStatus('denied');
        },
      );
      setEntry(opened.entry);
      setVisit(next);
      setStatus('ready');
    } catch {
      if (!signal.aborted) setStatus('unavailable');
    } finally {
      if (current()) controller.setDeviceNativeBlocked(false);
      if (request.current === pending) request.current = null;
    }
  }

  return (
    <section data-slot="studio-device-draft" className="studio-stack" aria-labelledby={id}>
      <h3 id={id} className="font-semibold">
        {copy.heading}
      </h3>
      {!visit && !shown ? (
        <Button className={actionClass} variant="outline" onClick={() => setShown(true)}>
          {copy.unlock}
        </Button>
      ) : null}
      {!visit && shown ? (
        <form className="studio-stack" onSubmit={(event) => void unlock(event)}>
          <label htmlFor={id + '-key'}>{copy.passphrase}</label>
          <Input
            id={id + '-key'}
            type="password"
            name="passphrase"
            aria-describedby={id + '-help'}
            required
            minLength={12}
            maxLength={512}
            autoComplete="off"
            disabled={status === 'opening'}
          />
          <p id={id + '-help'} className="studio-help">
            {copy.passphraseHelp}
          </p>
          <Button type="submit" className={actionClass} variant="outline" disabled={status === 'opening'}>
            {copy.unlock}
          </Button>
        </form>
      ) : null}
      {displayedStatus ? <p role="status">{copy[displayedStatus]}</p> : null}
      {entry && visit && !denied ? <p className="studio-help">{copy.scope}</p> : null}
      {visit && (status === 'unavailable' || status === 'offline') ? (
        <Button className={actionClass} variant="outline" onClick={visit.retry}>
          {copy.retry}
        </Button>
      ) : null}
      {visit && !denied ? (
        <div className="studio-stack" data-slot="studio-device-offline-preparation">
          <p aria-live="polite">{copy.offlinePreparation[offlineStatus]}</p>
          {offlineAvailable && entry ? (
            <a className="studio-skip" href={deviceDraftOfflineHref(scope)}>
              {copy.offlineLink}
            </a>
          ) : null}
          {offlinePreparation === 'failed' ? (
            <Button
              className={actionClass}
              variant="outline"
              onClick={() => {
                setOfflinePreparation('preparing');
                setOfflineAttempt((attempt) => attempt + 1);
              }}
            >
              {copy.offlinePreparationRetry}
            </Button>
          ) : null}
        </div>
      ) : null}
      {entry ? (
        <DeviceDraftVersions
          draft={entry.draft}
          local={{ ...entry.draft.local, title: selected.title, body: selected.body }}
        />
      ) : null}
    </section>
  );
}
