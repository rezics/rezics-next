import { DocumentBody } from '@rezics/editor/reader';
import type { DeviceDraft } from './device-draft';

export const deviceDraftCopy = {
  heading: 'Draft on this device',
  unlock: 'Unlock device drafts',
  passphrase: 'Recovery passphrase',
  passphraseHelp: 'Use the same recovery passphrase to reopen this draft. Use at least 12 characters.',
  offlineLink: 'Open or bookmark the offline draft',
  offlinePreparation: {
    preparing: 'Preparing the offline editor…',
    ready: 'The offline editor is ready.',
    failed: 'The offline editor could not be prepared.',
    updating: 'The offline editor is ready. Downloading an update…',
    updateFailed: 'The offline editor is ready. The update could not be installed.',
  },
  offlinePreparationRetry: 'Retry offline preparation',
  opening: 'Opening the protected draft…',
  locked: 'The recovery passphrase did not unlock this draft.',
  denied: 'Draft access ended.',
  ready: 'Device draft protection is active.',
  saving: 'Saving the draft on this device…',
  changed:
    'This device draft changed in another tab, or the current editor has changes. Your writing is still in the editor.',
  unavailable: 'The protected device draft or current server revision is unavailable.',
  offline: 'Offline. Changes are saved on this device when device storage is available.',
  rechecking: 'Checking the current saved draft and your access…',
  retry: 'Retry',
  base: 'Version you started from',
  local: 'Your unsent draft',
  current: 'Latest saved version read',
  receipt: 'Original saved version read',
  unknown: 'A previous save has an unknown outcome. Check the latest version before saving again.',
};

export function DeviceDraftVersions({
  draft,
  local = draft.local,
}: {
  draft: DeviceDraft;
  local?: DeviceDraft['local'];
}) {
  const copy = deviceDraftCopy;
  const versions = [
    [copy.base, draft.base],
    [copy.local, local],
    [copy.current, draft.current],
    [copy.receipt, draft.receipt],
  ] as const;
  return (
    <details className="studio-stack">
      <summary>Compare draft versions</summary>
      {draft.submission === 'unknown' ? <p role="status">{copy.unknown}</p> : null}
      <div className="my-3 grid gap-3 md:grid-cols-2">
        {versions.map(([label, version]) =>
          version ? (
            <section key={label} className="min-w-0 break-words space-y-2">
              <h4>{label}</h4>
              <p>{version.title}</p>
              {'savedAt' in version ? <time dateTime={version.savedAt}>{version.savedAt}</time> : null}
              <DocumentBody allowRehide document={version.body} />
            </section>
          ) : null,
        )}
      </div>
    </details>
  );
}
