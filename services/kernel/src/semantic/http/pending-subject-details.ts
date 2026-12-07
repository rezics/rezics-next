import { requireLiveJob, type Admission, type JobContext } from '../../http/admission.ts';
import { AdmissionRefusal } from '../../http/problem-error.ts';
import type { Access } from '../../request/access.ts';
import type { SubjectReadingPageResult } from '../subject-reading-application.ts';

const maxFollowers = 7;
const doNotShare = () => {};

type PendingDetail = {
  outcome: Promise<SubjectReadingPageResult>;
  waiting: Set<() => void>;
};

type ReadDetail = (onNativeStart: () => void) => Promise<SubjectReadingPageResult>;

async function waitForDetail(outcome: Promise<SubjectReadingPageResult>, job: JobContext) {
  requireLiveJob(job);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    const expired = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new AdmissionRefusal({ lane: 'normal', stage: 'entry', reason: 'deadline' })),
        job.deadline - Date.now(),
      );
      if (job.signal) {
        onAbort = () => reject(job.signal!.reason);
        job.signal.addEventListener('abort', onAbort, { once: true });
      }
    });
    const answer = await Promise.race([outcome, expired]);
    requireLiveJob(job);
    return answer;
  } finally {
    clearTimeout(timer);
    if (onAbort) job.signal?.removeEventListener('abort', onAbort);
  }
}

/** Only queued ordinary anonymous Detail requests may join. Close enrollment before the native reader starts. */
export class PendingSubjectDetails {
  private readonly byAccess = new WeakMap<Access, Map<string, PendingDetail>>();

  async read(access: Access, key: string, admission: Admission, job: JobContext, read: ReadDetail) {
    let pending = this.byAccess.get(access);
    if (!pending) {
      pending = new Map();
      this.byAccess.set(access, pending);
    }
    const group = pending.get(key);
    if (group) {
      const release = group.waiting.size < maxFollowers ? admission.reserveNormalFollower(job) : undefined;
      if (!release) return read(doNotShare);
      group.waiting.add(release);
      try {
        const result = await waitForDetail(group.outcome, job);
        if (result.kind !== 'answer' || !result.private) return structuredClone(result);
      } catch {
        // The first request's cancellation or read failure does not settle another live request.
        requireLiveJob(job);
      } finally {
        if (group.waiting.delete(release)) release();
      }
      return read(doNotShare);
    }

    const waiting = new Set<() => void>();
    const close = () => {
      if (pending.get(key) === entry) pending.delete(key);
      for (const release of waiting) release();
      waiting.clear();
    };
    const outcome = Promise.resolve()
      .then(() => read(close))
      .finally(close);
    const entry = { outcome, waiting };
    pending.set(key, entry);
    return outcome;
  }
}
