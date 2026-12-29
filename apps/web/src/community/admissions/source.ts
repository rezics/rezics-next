import type {
  RealmOwnAdmission as MyAdmission,
  RealmAdmissionPage as PendingPage,
  RealmAdmissionReceipt as AdmissionReceipt,
  RealmAdmissionCommand as AdmissionCommand,
} from '@rezics/client';

export type { MyAdmission, PendingPage, AdmissionReceipt, AdmissionCommand };
export type AdmissionItem = PendingPage['items'][number];
export type AdmissionIntent = { realmId: string; key: string; body: AdmissionCommand };
export type AdmissionResult =
  | { kind: 'saved'; receipt: AdmissionReceipt }
  | { kind: 'denied' | 'conflict' | 'uncertain' };
export type AdmissionRead<T> = { kind: 'ready'; value: T } | { kind: 'denied' | 'failed' };

export type AdmissionSource = {
  reader: string;
  mine: (realmId: string, signal: AbortSignal) => Promise<AdmissionRead<MyAdmission>>;
  queue: (realmId: string, cursor: string | null, signal: AbortSignal) => Promise<AdmissionRead<PendingPage>>;
  submit: (intent: AdmissionIntent, signal: AbortSignal) => Promise<AdmissionResult>;
};

/** Private reads and writes use the same mounted account and session observation. */
export function browserAdmissions(expectedReader: string, expectedCredential: string): AdmissionSource {
  const binding = { expectedReader, expectedCredential };
  const headers = { 'X-CSRF-Token': expectedCredential };
  return {
    reader: expectedReader,
    async mine(realmId, signal) {
      const { readOwnAdmission } = await import('./transport');
      signal.throwIfAborted();
      return readOwnAdmission({ data: { ...binding, realmId }, headers, signal });
    },
    async queue(realmId, cursor, signal) {
      const { readPendingAdmissions } = await import('./transport');
      signal.throwIfAborted();
      return readPendingAdmissions({ data: { ...binding, realmId, cursor }, headers, signal });
    },
    async submit(intent, signal) {
      const { decideAdmission } = await import('./transport');
      signal.throwIfAborted();
      return decideAdmission({ data: { ...binding, ...intent }, headers, signal });
    },
  };
}
