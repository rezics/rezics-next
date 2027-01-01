import { firstCursorPage, type CursorPage } from '../../search/visited-pages';
import type { Application, Holdings, Occurrences, Reply, Result, Review, ReviewInput, Units, Upload } from './native';
import { UPLOAD_BYTES } from './native';
import type { ProgressRecoveryPort, NativePort } from './native';
import { archiveBytesBase64 } from '../private-export/archive-bytes';

export { archiveBytesBase64 as archiveBase64 } from '../private-export/archive-bytes';

export type Occurrence = Occurrences['occurrences'][number]['evidence'];
export type Snapshot<Choices = unknown> = {
  upload: Upload | null;
  pages?: Partial<Record<'holdings' | 'occurrences' | 'units', CursorPage[]>>;
  holdings: Holdings | null;
  occurrences: Occurrences | null;
  units: Units | null;
  unitSupport: Review['completedUnits'];
  selected: Occurrence | null;
  choices: Choices | undefined;
  mappedSubject: string | null;
  review: Review | null;
  operands: ReviewInput | null;
  application: Application | null;
  result: Result | null;
  busy: boolean;
  pending: boolean;
  pendingApply: boolean;
  cancelled: boolean;
  removing: boolean;
  notice:
    | 'ready'
    | 'uncertain'
    | 'recoverable'
    | 'refused'
    | 'expired'
    | 'oversize'
    | 'file-read-failed'
    | 'cancelled'
    | 'removed';
  refusal: number | null;
  originalName: string | null;
};
type Sender = Omit<NativePort, 'subject'>;
type Pending = { port: Sender; upload: Upload | null } & (
  | { kind: 'upload'; base64: string; key: string }
  | { kind: 'review'; body: ReviewInput; key: string; inspection: boolean }
  | { kind: 'apply'; review: Review; body: ReviewInput; key: string }
);
/** Protected unresolved commands outlive a React visit. Only an identical private binding can recover them. */
const unresolved = new Map<string, Pending>();
const cancellations = new Map<string, { port: Sender; upload: Upload }>();
const empty = <Choices>(): Snapshot<Choices> => ({
  upload: null,
  holdings: null,
  occurrences: null,
  units: null,
  selected: null,
  choices: undefined,
  mappedSubject: null,
  unitSupport: [],
  review: null,
  operands: null,
  application: null,
  result: null,
  busy: false,
  pending: false,
  pendingApply: false,
  cancelled: false,
  removing: false,
  notice: 'ready',
  refusal: null,
  originalName: null,
});

export class ProgressRecoveryJourney<Choices = unknown> {
  #state = empty<Choices>();
  #retired = false;
  #working = false;
  #selection = 0;
  #original: { bytes: Uint8Array; name: string } | null = null;
  constructor(
    readonly port: ProgressRecoveryPort<Choices>,
    readonly binding: string,
    readonly current: () => boolean,
    readonly changed: () => void = () => {},
  ) {
    const pending = unresolved.get(binding),
      cancellation = cancellations.get(binding);
    if (pending) {
      this.#state.upload = pending.upload;
      this.#state.pending = true;
      this.#state.notice = 'uncertain';
      if (pending.kind === 'apply') {
        this.#state.review = pending.review;
        this.#state.operands = pending.body;
      }
    }
    if (cancellation) {
      this.#state.pending = true;
      this.#state.upload = cancellation.upload;
      this.#state.notice = 'uncertain';
    }
  }
  #live() {
    return !this.#retired && this.current();
  }
  snapshot(): Snapshot<Choices> {
    if (!this.#live()) return empty<Choices>();
    if (!this.#state.removing && this.#state.upload && Date.now() >= Date.parse(this.#state.upload.expiresAt))
      this.#expire();
    return {
      ...this.#state,
      pendingApply: unresolved.get(this.binding)?.kind === 'apply',
      originalName: this.#original?.name ?? null,
    };
  }
  #expire() {
    Object.assign(this.#state, {
      pages: {},
      holdings: null,
      occurrences: null,
      units: null,
      unitSupport: [],
      selected: null,
      choices: undefined,
      mappedSubject: null,
      review: null,
      operands: null,
      application: null,
      result: null,
      notice: 'expired',
    });
  }
  expire() {
    if (this.#live() && !this.#state.removing) {
      this.#expire();
      this.#emit();
    }
  }
  #emit() {
    if (this.#live()) this.changed();
  }
  retire() {
    this.#retired = true;
    this.#selection++;
    this.#original = null;
    this.#state = empty<Choices>();
  }
  dispose() {
    this.retire();
    // A real viewer/route retirement destroys this mount's unique binding.
    unresolved.delete(this.binding);
    cancellations.delete(this.binding);
  }
  #accept<T>(reply: Reply<T>): T | null {
    if (!this.#live()) return null;
    if (reply.kind === 'ok') {
      this.#state.refusal = null;
      this.#state.notice = this.#state.cancelled ? 'cancelled' : 'ready';
      return reply.value;
    }
    this.#state.notice = reply.kind === 'uncertain' ? 'uncertain' : reply.status === 404 ? 'expired' : 'refused';
    this.#state.refusal = reply.kind === 'refused' ? reply.status : null;
    return null;
  }
  #idle() {
    return this.#live() && !this.#working && !unresolved.has(this.binding) && !cancellations.has(this.binding);
  }
  #editable() {
    return this.#idle() && !this.#state.removing;
  }
  async #work(run: () => Promise<void>) {
    this.#working = true;
    this.#state.busy = true;
    this.#emit();
    try {
      await run();
    } finally {
      this.#working = false;
      this.#state.busy = false;
      this.#emit();
    }
  }
  async upload(file: File) {
    if (!this.#editable() || this.#state.upload) return;
    if (file.size > UPLOAD_BYTES) {
      this.#state.notice = 'oversize';
      this.#emit();
      return;
    }
    await this.#work(async () => {
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        if (this.#live()) this.#state.notice = 'file-read-failed';
        return;
      }
      if (!this.#live()) return;
      this.#original = { bytes, name: file.name };
      const base64 = archiveBytesBase64(bytes);
      // Store the exact request and original sender before delivery. No JSON parse/re-encode occurs.
      unresolved.set(this.binding, { kind: 'upload', base64, key: crypto.randomUUID(), port: this.port, upload: null });
      await this.#deliver();
      if (this.#state.upload && !unresolved.has(this.binding) && !cancellations.has(this.binding))
        await this.#inspect();
    });
  }
  async #inspect() {
    const id = this.#state.upload!.uploadId;
    const [holdings, occurrences] = await Promise.all([this.port.holdings(id), this.port.occurrences(id)]);
    const h = this.#accept(holdings),
      p = this.#accept(occurrences);
    if (h) {
      this.#state.holdings = h;
      this.#state.pages = { ...this.#state.pages, holdings: firstCursorPage() };
    }
    if (p) {
      this.#state.occurrences = p;
      this.#state.pages = { ...this.#state.pages, occurrences: firstCursorPage() };
      this.#state.cancelled = p.state === 'cancelled';
    }
  }
  async inspect() {
    if (this.#editable() && this.#state.upload) await this.#work(() => this.#inspect());
  }
  async page(
    kind: 'holdings' | 'occurrences' | 'units',
    after = -1,
    pages = firstCursorPage(after === -1 ? undefined : String(after)),
  ) {
    if (!this.#editable() || !this.#state.upload) return;
    await this.#work(async () => {
      const id = this.#state.upload!.uploadId;
      switch (kind) {
        case 'holdings': {
          const page = this.#accept(await this.port.holdings(id, after));
          if (page) {
            this.#state.holdings = page;
            this.#state.pages = { ...this.#state.pages, holdings: pages };
          }
          break;
        }
        case 'occurrences': {
          const page = this.#accept(await this.port.occurrences(id, after));
          if (page) {
            this.#state.occurrences = page;
            this.#state.pages = { ...this.#state.pages, occurrences: pages };
          }
          break;
        }
        case 'units': {
          const page = this.#accept(await this.port.units(id, this.#state.selected!.session_id, after));
          if (page) {
            this.#state.units = page;
            this.#state.pages = { ...this.#state.pages, units: pages };
            this.#state.unitSupport = [];
          }
        }
      }
    });
  }
  async select(occurrence: Occurrence) {
    if (!this.#editable() || this.#state.cancelled) return;
    this.#selection++;
    Object.assign(this.#state, {
      selected: occurrence,
      pages: { ...this.#state.pages, units: firstCursorPage() },
      units: null,
      unitSupport: [],
      review: null,
      operands: null,
      choices: undefined,
      mappedSubject: null,
      application: null,
      result: null,
      notice: 'ready',
    });
    await this.page('units');
  }
  #clearMapping() {
    this.#selection++;
    this.#state.choices = undefined;
    this.#state.mappedSubject = null;
    this.#state.unitSupport = [];
    this.#state.review = null;
    this.#state.operands = null;
    this.#state.result = null;
  }
  invalidateMapping() {
    if (!this.#editable() || this.#state.cancelled) return;
    this.#clearMapping();
    this.#emit();
  }
  async mapSubject(subjectId: string) {
    if (!this.#editable() || this.#state.cancelled) return;
    this.#clearMapping();
    const epoch = this.#selection;
    await this.#work(async () => {
      const reply = await this.port.choices(subjectId).catch(() => ({ kind: 'uncertain' as const }));
      if (!this.#live() || epoch !== this.#selection) return;
      const value = this.#accept(reply);
      if (!value) return;
      if (value.subjectId !== subjectId) {
        this.#state.notice = 'refused';
        return;
      }
      this.#state.choices = value.choices;
      this.#state.mappedSubject = value.subjectId;
    });
  }
  invalidateReview() {
    if (!this.#editable()) return;
    this.#state.review = null;
    this.#state.operands = null;
    this.#state.result = null;
    this.#emit();
  }
  async review(body: ReviewInput, inspection = false) {
    if (!this.#editable() || this.#state.cancelled) return;
    this.#state.review = null;
    this.#state.result = null;
    this.#state.application = null;
    await this.#work(async () => {
      const normalized = structuredClone(body);
      normalized.additionalMeasures.sort((left, right) =>
        left.sourceUnit < right.sourceUnit ? -1 : left.sourceUnit > right.sourceUnit ? 1 : 0,
      );
      unresolved.set(this.binding, {
        kind: 'review',
        inspection,
        body: normalized,
        key: crypto.randomUUID(),
        port: this.port,
        upload: this.#state.upload,
      });
      await this.#deliver();
    });
  }
  async confirm(reviewId: string) {
    if (
      !this.#editable() ||
      this.#state.cancelled ||
      this.#state.review?.reviewId !== reviewId ||
      !this.#state.review.applicable
    )
      return;
    const review = this.#state.review,
      body = this.#state.operands!;
    await this.#work(async () => {
      unresolved.set(this.binding, {
        kind: 'apply',
        review,
        body,
        key: crypto.randomUUID(),
        port: this.port,
        upload: this.#state.upload,
      });
      this.#state.result = null;
      await this.#deliver();
    });
  }
  async #deliver() {
    const command = unresolved.get(this.binding)!;
    this.#state.pending = true;
    switch (command.kind) {
      case 'upload': {
        const value = this.#accept(await command.port.upload(command.base64, command.key));
        if (!value) break;
        this.#state.upload = value;
        unresolved.delete(this.binding);
        break;
      }
      case 'review': {
        const value = this.#accept(await command.port.review(command.upload!.uploadId, command.body, command.key));
        if (!value) break;
        if (command.inspection) {
          this.#state.unitSupport = value.completedUnits;
          this.#state.review = null;
        } else {
          this.#state.review = value;
          this.#state.operands = command.body;
        }
        unresolved.delete(this.binding);
        break;
      }
      case 'apply': {
        const value = this.#accept(
          await command.port.apply(command.upload!.uploadId, command.review.reviewId, command.key),
        );
        if (!value) break;
        this.#state.application = value;
        if (value.state === 'recoverable' || value.state === 'applying') {
          this.#state.result = null;
          this.#state.notice = 'recoverable';
        } else {
          unresolved.delete(this.binding);
          await this.#result(command.port, command.upload!.uploadId, command.review.reviewId);
        }
      }
    }
    if (!this.#live()) return;
    // A later authorization/expiry refusal cannot acknowledge an earlier lost native apply.
    if (command.kind !== 'apply' && (this.#state.notice === 'refused' || this.#state.notice === 'expired'))
      unresolved.delete(this.binding);
    this.#state.pending = unresolved.has(this.binding) || cancellations.has(this.binding);
    if (cancellations.has(this.binding)) this.#state.notice = 'uncertain';
    if (!this.#state.pending && !['refused', 'expired'].includes(this.#state.notice))
      this.#state.notice = this.#state.cancelled ? 'cancelled' : 'ready';
  }
  async #result(port: Sender, id: string, reviewId: string) {
    const value = this.#accept(await port.result(id, reviewId));
    if (value) this.#state.result = value;
  }
  async readResult() {
    if (!this.#editable() || !this.#state.review) return;
    await this.#work(() => this.#result(this.port, this.#state.upload!.uploadId, this.#state.review!.reviewId));
  }
  async retry() {
    if (!this.#live() || this.#working || this.#state.removing) return;
    await this.#work(async () => {
      if (cancellations.has(this.binding)) await this.#cancel();
      if (unresolved.has(this.binding)) await this.#deliver();
      if (this.#state.upload && !unresolved.has(this.binding) && !cancellations.has(this.binding))
        await this.#inspect();
    });
  }
  async #cancel() {
    const command = cancellations.get(this.binding)!;
    const reply = this.#accept(await command.port.cancel(command.upload.uploadId));
    if (reply) {
      cancellations.delete(this.binding);
      this.#state.cancelled = true;
      this.#state.notice = 'cancelled';
      this.#state.result = null;
    }
    this.#state.pending = unresolved.has(this.binding) || cancellations.has(this.binding);
  }
  async cancel() {
    if (!this.#live() || !this.#state.upload || this.#state.removing) return;
    cancellations.set(this.binding, { port: this.port, upload: this.#state.upload });
    this.#state.pending = true;
    this.#emit();
    await this.#cancel();
    this.#emit();
    // An in-flight original apply is allowed to finish its receipt. No replacement command is started.
    if (!this.#working && unresolved.has(this.binding)) await this.retry();
  }
  restart() {
    if (!this.#editable()) return;
    const original = this.#original;
    this.#state = empty<Choices>();
    this.#original = original;
    this.#emit();
  }
  async adoptOriginal() {
    if (!this.#original || !this.#editable() || this.#state.upload) return;
    const copy = new Uint8Array(this.#original.bytes.byteLength);
    copy.set(this.#original.bytes);
    await this.upload(new File([copy.buffer as ArrayBuffer], this.#original.name, { type: 'application/json' }));
  }
  async remove() {
    if (!this.#idle() || !this.#state.upload) return;
    const id = this.#state.upload.uploadId;
    await this.#work(async () => {
      // Drop the device copy before sending. A lost response can only retry this same upload.
      this.#original = null;
      this.#state.removing = true;
      Object.assign(this.#state, {
        pages: {},
        holdings: null,
        occurrences: null,
        units: null,
        unitSupport: [],
        selected: null,
        choices: undefined,
        mappedSubject: null,
        review: null,
        operands: null,
        application: null,
        result: null,
      });
      this.#emit();
      const reply = await this.port.remove(id);
      const absent = reply.kind === 'refused' && reply.status === 404;
      if (this.#live() && (absent || this.#accept(reply))) {
        this.#state = { ...empty<Choices>(), notice: 'removed' };
      }
    });
  }
}
