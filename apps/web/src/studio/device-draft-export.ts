import { exportWriting, PortableWritingError, type WritingDownload } from '../threads/portable-writing';
import type { DeviceDraft, DeviceDraftScope } from './device-draft';
import type { DeviceDraftRead, StudioDeviceDraftReader } from './device-draft-vault';

export type DeviceDraftReview = Readonly<{
  title: string;
  download: WritingDownload;
  base: DeviceDraft['base']['exact'];
  submissionUnknown: boolean;
}>;

export type DeviceDraftExport =
  | Readonly<{ state: 'ready'; title: string; download: WritingDownload }>
  | Exclude<DeviceDraftRead, { state: 'ready' }>
  | Readonly<{ state: 'cancelled' | 'revoked' | 'limit' | 'invalid' }>;

/** The trusted host owns the selection, private review and recipient for the lifetime of this call. */
export async function exportStudioDeviceDraft({
  vault,
  token,
  kind,
  signal: selection,
  current,
  confirm,
}: {
  vault: StudioDeviceDraftReader;
  token: string;
  kind: 'json' | 'text';
  signal: AbortSignal;
  current(): DeviceDraftScope | null;
  confirm(review: DeviceDraftReview, signal: AbortSignal): Promise<boolean>;
}): Promise<DeviceDraftExport> {
  const signal = AbortSignal.any([selection, vault.signal]);
  const active = () => {
    const scope = signal.aborted ? null : current();
    return scope !== null && vault.unlockedFor(scope) && !signal.aborted;
  };
  try {
    if (!token || (kind !== 'json' && kind !== 'text')) return { state: 'invalid' };
    if (!active()) return { state: 'revoked' };
    const selected = await vault.read(signal, token);
    if (!active()) return { state: 'revoked' };
    if (selected.state !== 'ready') return selected;
    if (selected.entry?.token !== token) return { state: 'changed' };
    const { local, base, submission } = selected.entry.draft;
    const download = exportWriting(local.body, kind);
    Object.freeze(download.repairs);
    Object.freeze(download);
    const review = Object.freeze({
      title: local.title,
      download,
      base: Object.freeze(base.exact),
      submissionUnknown: submission === 'unknown',
    });
    if (!active()) return { state: 'revoked' };
    if ((await confirm(review, signal)) !== true) return { state: 'cancelled' };
    if (!active()) return { state: 'revoked' };

    // The authenticated token covers the entire record, including the starting revision and local title.
    const latest = await vault.read(signal, token);
    if (!active()) return { state: 'revoked' };
    if (latest.state !== 'ready') return latest;
    if (latest.entry?.token !== token) return { state: 'changed' };
    return { state: 'ready', title: review.title, download };
  } catch (error) {
    if (error instanceof PortableWritingError) {
      return { state: error.code === 'depth' || error.code === 'expanded' ? 'limit' : 'invalid' };
    }
    return { state: signal.aborted ? 'revoked' : 'unavailable' };
  }
}
