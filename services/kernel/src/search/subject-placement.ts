type Port = { postMessage(value: unknown): void };

// Each pool still retains one checkout and shares active grants across its
// consumers. These independent bounds cover homes waiting outside PostgreSQL.
export const RELATION_SUBJECT_BUDGET = {
  total: 18,
  reserved: 10,
  subject: { maxTransportHomes: 14, maxParkedVisibilityHomes: 22 },
  discovery: { maxTransportHomes: 15, maxParkedVisibilityHomes: 11 },
} as const;

export type SubjectExecutor = Pick<ReturnType<typeof subjectSupervisor>, 'prepare'>;
type SubjectCommand =
  | { op: 'prepare'; generations: readonly number[]; wake: boolean }
  | { op: 'start'; paused: boolean; deadline: number }
  | { op: 'pause' | 'resume' | 'stop' };
type Notice = { op: 'catalogue'; generation: number };
type Message = { subject: 'call'; n: number; body: SubjectCommand | Notice } | { subject: 'done'; n: number };

// Lifecycle requests and their confirmations share the existing supervisor port.
// Only one receiver handles a control command at a time. Acknowledgements never
// queue behind a drain that could itself be waiting for a catalogue notice.
function subjectWire<Outgoing extends SubjectCommand | Notice>(
  port: Port,
  receive: (body: Outgoing extends Notice ? SubjectCommand : Notice) => void | Promise<void>,
  failed: () => void,
) {
  let closed = false;
  let sent = 0;
  let accepted = 0;
  let acknowledged = 0;
  let chain = Promise.resolve();
  const pending = new Map<number, PromiseWithResolvers<void>>();
  function close() {
    if (closed) return;
    closed = true;
    for (const entry of pending.values()) entry.reject(new Error('Subject projection control lost'));
    pending.clear();
  }
  function abort() {
    if (closed) return;
    close();
    failed();
  }
  function call(body: Outgoing) {
    if (closed) return Promise.reject(new Error('Subject projection control closed'));
    const n = ++sent;
    const entry = Promise.withResolvers<void>();
    pending.set(n, entry);
    try {
      port.postMessage({ subject: 'call', n, body } satisfies Message);
    } catch {
      abort();
    }
    return entry.promise;
  }
  function accept(value: unknown) {
    if (!value || typeof value !== 'object' || !('subject' in value)) return false;
    const message = value as Message;
    if (closed) return true;
    if (message.subject === 'done') {
      const ack = pending.get(message.n);
      if (!ack || message.n !== ++acknowledged) abort();
      else {
        pending.delete(message.n);
        ack.resolve();
      }
    } else if (message.subject === 'call' && message.n === ++accepted) {
      chain = chain
        .then(async () => {
          if (closed) return;
          await receive(message.body as Parameters<typeof receive>[0]);
          port.postMessage({ subject: 'done', n: message.n } satisfies Message);
        })
        .catch(abort);
    } else abort();
    return true;
  }
  return { call, accept, close, abort, settled: () => chain };
}

export function subjectSupervisor(port: Port, failed: () => void) {
  let notify: ((generation: number) => void | Promise<void>) | undefined;
  let staged: symbol | undefined;
  const wire = subjectWire<SubjectCommand>(
    port,
    (notice) => {
      if (notice.op !== 'catalogue' || !notify) throw new Error('Unexpected Subject catalogue wake');
      return notify(notice.generation);
    },
    failed,
  );
  return {
    accept: wire.accept,
    close: wire.close,
    async prepare(generations: readonly number[], wake?: (generation: number) => void | Promise<void>) {
      const replacement = Symbol();
      staged = replacement;
      await wire.call({ op: 'prepare', generations, wake: wake !== undefined });
      return (paused: boolean, deadline: number) => {
        if (staged !== replacement) throw new Error('Subject replacement superseded');
        staged = undefined;
        notify =
          wake &&
          ((generation) => {
            if (!generations.includes(generation)) throw new Error('Unknown Subject generation');
            return wake(generation);
          });
        const ready = wire.call({ op: 'start', paused, deadline });
        let pause: Promise<void> | undefined;
        let stop: Promise<void> | undefined;
        return {
          ready,
          pause() {
            return stop ?? (pause ??= wire.call({ op: 'pause' }));
          },
          resume() {
            if (stop) return;
            pause = undefined;
            void wire.call({ op: 'resume' }).catch(wire.abort);
          },
          stop() {
            return (stop ??= wire.call({ op: 'stop' }).then(() => {
              notify = undefined;
            }));
          },
        };
      };
    },
  };
}

type Projection = { pause(): Promise<void>; resume(): void; stop(): Promise<void> };
type Prepare = (
  generations: readonly number[],
  wake?: (generation: number) => Promise<void>,
) => (paused: boolean) => Projection;

/** Prepare a replacement without taking grants or stopping the old owner.
 * A superseded or aborted preparation has never admitted a batch. */
export function receiveSubjectCommands(port: Port, prepare: Prepare, failed: () => void) {
  let next: ReturnType<Prepare> | undefined;
  let current: Projection | undefined;
  const wire = subjectWire<Notice>(port, apply, failed);
  async function apply(command: SubjectCommand): Promise<void> {
    if (command.op === 'prepare') {
      const { generations, wake } = command;
      if (
        !Array.isArray(generations) ||
        !generations.length ||
        new Set(generations).size !== generations.length ||
        generations.some((g) => !Number.isSafeInteger(g) || g < 1) ||
        typeof wake !== 'boolean'
      )
        throw new Error('Invalid Subject generations');
      next = prepare(generations, wake ? (generation) => wire.call({ op: 'catalogue', generation }) : undefined);
      return;
    }
    if (command.op === 'start') {
      if (current || !next || typeof command.paused !== 'boolean' || !Number.isFinite(command.deadline))
        throw new Error('Subject replacement unavailable');
      // An expired dispatch can be drained but cannot admit a scan.
      current = next(command.paused || Date.now() >= command.deadline);
      next = undefined;
      return;
    }
    if (!current) throw new Error('Subject relay unavailable');
    switch (command.op) {
      case 'pause':
        return current.pause();
      case 'resume':
        return current.resume();
      case 'stop':
        await current.stop();
        current = undefined;
        return;
      default:
        throw new Error('Unknown Subject projection command');
    }
  }
  return {
    accept: wire.accept,
    abort: wire.abort,
    async finish() {
      try {
        await wire.settled();
        if (current) {
          await current.stop();
          throw new Error('Subject relay did not drain under its owner');
        }
      } finally {
        wire.close();
      }
    },
  };
}
