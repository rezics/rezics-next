import type { ReportActionInput } from './actions';
import { createModerationIntent } from './command-intent';
import { isReportDeliveryUncertain, type ReportActionResult } from './report-actions';

export type ReportQueueAction = (input: ReportActionInput) => Promise<ReportActionResult | void>;
export type ReportReviewResult = ReportActionResult;
type Intent = ReportActionInput extends infer Input
  ? Input extends ReportActionInput
    ? Omit<Input, 'idempotencyKey'>
    : never
  : never;

/** A definitive refusal requires a fresh read; only a lost response can replay the exact command. */
export function createReportReviewAction(
  isCurrent: () => boolean = () => true,
  generation: () => unknown = () => undefined,
) {
  const identity = createModerationIntent();
  let last: ReportActionInput | undefined;
  let sender: ReportQueueAction | undefined;
  let result: ReportReviewResult | undefined;
  let pending = false;
  let sending = false;
  let retired = false;
  const current = () => !retired && isCurrent();
  async function send(input: ReportActionInput, action: ReportQueueAction): Promise<ReportReviewResult | undefined> {
    if (!current()) return;
    const expected = generation();
    pending = true;
    sending = true;
    last = input;
    try {
      result = (await action(input)) ?? { ok: false, state: 'error' };
    } catch (error) {
      result = { ok: false, state: isReportDeliveryUncertain(error) ? 'uncertain' : 'error' };
    } finally {
      pending = false;
      sending = false;
    }
    return current() && generation() === expected ? result : undefined;
  }
  return {
    changed: identity.changed,
    retire() {
      retired = true;
      sender = undefined;
    },
    get receipt() {
      return result?.ok === true;
    },
    get unresolved() {
      return !retired && (sending || (result?.ok === false && result.state === 'uncertain'));
    },
    async submit(intent: Intent, action: ReportQueueAction): Promise<ReportReviewResult | undefined> {
      if (!current()) return;
      if (pending || result) return result;
      sender = action;
      return send(Object.freeze({ ...intent, idempotencyKey: identity.keyFor(intent) }), action);
    },
    async retry(_action: ReportQueueAction): Promise<ReportReviewResult | undefined> {
      if (!current()) return;
      if (pending || !last || !result || result.ok || result.state !== 'uncertain') return result;
      return send(last, sender!);
    },
    // Reading a projection never clears a receipt or turns it back into a draft.
    async refreshReceipt(read: () => Promise<void>, canRetryRead: () => boolean): Promise<boolean | undefined> {
      const admitted = () => !retired && (isCurrent() || canRetryRead());
      if (!result?.ok || pending || !admitted()) return;
      const expected = generation();
      pending = true;
      let refreshed: boolean;
      try {
        await read();
        refreshed = true;
      } catch {
        refreshed = false;
      } finally {
        pending = false;
      }
      return generation() === expected && admitted() ? refreshed : undefined;
    },
    async refresh(
      read: () => Promise<void>,
      owner?: { canRetryRead: () => boolean; replacedPage: () => boolean },
    ): Promise<boolean> {
      if (retired || pending || !result || result.ok || result.state === 'uncertain') return false;
      if (!current() && !owner?.canRetryRead()) return false;
      const expected = generation();
      pending = true;
      try {
        await read();
        if (!current() || (generation() !== expected && !owner?.replacedPage())) return false;
        identity.changed();
        last = undefined;
        sender = undefined;
        result = undefined;
        return true;
      } finally {
        pending = false;
      }
    },
    get input() {
      return last;
    },
  };
}
