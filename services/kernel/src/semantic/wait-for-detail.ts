import { requireLiveJob, type JobContext } from '../http/admission.ts';
import { AdmissionRefusal } from '../http/problem-error.ts';

export async function waitForDetail<T>(outcome: Promise<T>, job: JobContext) {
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
