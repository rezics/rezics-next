import type { MessagePort } from 'node:worker_threads';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { bindDispatchDeadline, httpRequestDeadline } from '../request/deadline.ts';
import { ADMISSION_LIMITS } from './admission.ts';
import {
  bindIngressBodyBudget,
  DEFAULT_BODY_LIMIT,
  IngressBodyBudget,
  MAX_BODY_LIMIT,
  readBoundedBody,
  releaseIngressBody,
  reserveIngressBody,
} from './body.ts';
import { customMethod, customMethodPath } from './custom-method.ts';
import type { HttpListener } from './listeners.ts';
import { lostCommandReply, ProblemError, problemResponse } from './problem.ts';

// The startup check and the transport select the same exact native POST handlers.
export const subjectExecutors = {
  create: ['/v1/subjects'],
  search: [customMethod('/v1/subjects', 'search'), customMethod('/v1/subjects', 'facets')],
} as const;

const destinations = new Map<string, keyof typeof subjectExecutors>();
for (const role of ['create', 'search'] as const) {
  for (const path of subjectExecutors[role]) {
    const publicPath = customMethodPath(path);
    destinations.set(publicPath, role);
    destinations.set(publicPath + '/', role);
  }
}

type Envelope = {
  id: number;
  address?: string;
  deadline: number;
  url: string;
  headers: [string, string][];
  body: ArrayBuffer | null;
};
type Reply = Pick<Envelope, 'id' | 'headers' | 'body'> & { status: number; statusText: string };
type Dispatch = (request: Request, address?: string) => Promise<Response>;

function failure(error: unknown, writing: boolean) {
  return problemResponse(error, {
    method: 'POST',
    id: Bun.randomUUIDv7(),
    action: writing ? 'subject:create' : 'subject:read',
  });
}

type Transfers = { active: number; load?: Int32Array };

function sendTo(
  port: MessagePort,
  budget: IngressBodyBudget,
  writing: boolean,
  transfers: Transfers = { active: 0 },
  lane = 0,
) {
  let seq = 0;
  let stopped = false;
  function releaseTransfer(request: Request) {
    transfers.active--;
    if (transfers.load) Atomics.sub(transfers.load, lane, 1);
    releaseIngressBody(request);
  }
  const pending = new Map<number, { job: PromiseWithResolvers<Reply>; request: Request }>();
  // A client timeout does not remove a queued message from the other end.
  // Keep the slot and the wire bytes until the executor replies or detaches.
  function complete(id: number, reply?: Reply) {
    const transfer = pending.get(id);
    if (!transfer) return;
    pending.delete(id);
    releaseTransfer(transfer.request);
    if (reply) transfer.job.resolve(reply);
    else transfer.job.reject(new ProblemError('dependency_unavailable'));
  }
  const close = () => {
    if (stopped) return;
    stopped = true;
    for (const id of pending.keys()) complete(id);
    port.close();
  };
  port.once('close', close);
  port.once('messageerror', close);
  port.on('message', (response: Reply | { lost: number }) => {
    if ('lost' in response) complete(response.lost);
    else complete(response.id, response);
  });
  const send: Dispatch = async (request, address) => {
    if (stopped) return failure(new ProblemError('dependency_unavailable'), writing);
    // Bound even incomplete bodies and transfers which have no receiver grant yet.
    if (transfers.active >= ADMISSION_LIMITS.queue)
      return failure(new ProblemError('overloaded', { headers: { 'retry-after': '1' } }), writing);
    transfers.active++;
    if (transfers.load) Atomics.add(transfers.load, lane, 1);
    const id = ++seq;
    const deadline = httpRequestDeadline(request, DEFAULT_REQUEST_DEADLINE_MS);
    let sent = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => {
      if (!stopped && pending.has(id)) port.postMessage({ cancel: id });
    };
    try {
      bindIngressBodyBudget(request, budget);
      reserveIngressBody(request, DEFAULT_BODY_LIMIT);
      const body = request.body ? ((await readBoundedBody(request, DEFAULT_BODY_LIMIT)).buffer as ArrayBuffer) : null;
      if (stopped) throw new ProblemError('dependency_unavailable');
      if (request.signal.aborted || Date.now() >= deadline) throw new ProblemError('deadline_exceeded');
      const job = Promise.withResolvers<Reply>();
      request.signal.addEventListener('abort', cancel, { once: true });
      const message: Envelope = {
        id,
        ...(address && { address }),
        deadline,
        url: request.url,
        headers: [...request.headers],
        body,
      };
      port.postMessage(message, body ? [body] : []);
      pending.set(id, { job, request });
      sent = true;
      // Bound the caller's wait even on runtimes without a close event.
      // This transport grace never lengthens the receiver's work deadline.
      timer = setTimeout(
        () => {
          cancel();
          job.reject(new ProblemError('dependency_unavailable'));
        },
        Math.max(1, deadline - Date.now() + DEFAULT_REQUEST_DEADLINE_MS),
      );
      // A lost answer can follow a durable command. Never redispatch it here.
      const response = await job.promise;
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } catch (error) {
      return sent && writing ? lostCommandReply() : failure(error, writing);
    } finally {
      if (timer) clearTimeout(timer);
      request.signal.removeEventListener('abort', cancel);
      if (!sent) releaseTransfer(request);
    }
  };
  return send;
}

function commandDispatch(listener: HttpListener, port: MessagePort, budget: IngressBodyBudget): Dispatch {
  const peer = listener.ports?.[2];
  const hints = listener.commandLoad;
  if (!peer && !hints) return sendTo(port, budget, true);
  if (!peer || !hints || listener.ports?.length !== 3) throw new Error('Incomplete Subject writer pair');
  // A shared hint never grants capacity. Both ports consume the same local
  // transfer limit, even when one request is still reading its body.
  const load = new Int32Array(hints.shared);
  const transfers = { active: 0, load };
  const first = sendTo(port, budget, true, transfers);
  const second = sendTo(peer, budget, true, transfers, 1);
  const [left, right] = hints.width;
  let alternate = false;
  return (request, address) => {
    const difference = Atomics.load(load, 0) * right - Atomics.load(load, 1) * left;
    if (difference === 0) alternate = !alternate;
    const send = difference > 0 || (difference === 0 && alternate) ? second : first;
    return send(request, address);
  };
}

/** Only the socket listener selects placement. No scheduler credit, actor,
 * normalized body or decision crosses the boundary. */
export function subjectDispatch(listener: HttpListener) {
  const [queries, commands] = listener.ports ?? [];
  if (!queries || !commands) throw new Error('Missing Subject executor');
  const { permits, queue, shared } = listener.ingressBody;
  // Charge both the wire and the receiver's separate parser while both
  // representations can exist. All four listeners use one byte budget.
  const budget = new IngressBodyBudget((permits + queue) * DEFAULT_BODY_LIMIT + 2 * MAX_BODY_LIMIT(), shared);
  const search = sendTo(queries, budget, false);
  const create = commandDispatch(listener, commands, budget);
  return (request: Request, address?: string) => {
    if (request.method !== 'POST') return;
    const mime = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
    if (request.body && mime !== 'application/json' && !mime?.endsWith('+json')) return;
    const role = destinations.get(new URL(request.url).pathname);
    if (role === 'search') return search(request, address);
    if (role === 'create') return create(request, address);
    return;
  };
}

/** The entries already bound the number and bytes of outstanding transfers.
 * Pull those transfers in arrival order on the writer, before opening any
 * body, credential or database work. Both ports feed the same window. */
export function paceSubjectTransfers(
  width: number,
  dispatch: (request: Request, address?: string) => Response | Promise<Response>,
): Dispatch {
  if (!Number.isSafeInteger(width) || width < 1) throw new RangeError('Invalid Subject transfer width');
  const pending = new Set<() => void>();
  let active = 0;

  function wait(signal: AbortSignal, deadline: number) {
    return new Promise<boolean>((resolve) => {
      const leave = (ready: boolean) => {
        if (!pending.delete(resume)) return;
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        resolve(ready);
      };
      const cancel = () => leave(false);
      const resume = () => leave(true);
      const timer = setTimeout(cancel, Math.max(1, deadline - Date.now()));
      pending.add(resume);
      signal.addEventListener('abort', cancel, { once: true });
    });
  }

  return async (request, address) => {
    const deadline = httpRequestDeadline(request, DEFAULT_REQUEST_DEADLINE_MS);
    const expired = () => request.signal.aborted || Date.now() >= deadline;
    const refuse = () => failure(new ProblemError('deadline_exceeded'), true);
    if (expired()) return refuse();
    if (active < width) active++;
    else if (!(await wait(request.signal, deadline))) return refuse();
    try {
      if (expired()) return refuse();
      return await dispatch(request, address);
    } finally {
      // Hand off the occupied place before another entry can take it.
      const next = pending.values().next().value;
      if (next) next();
      else active--;
    }
  };
}

/** A private executor has no listening socket. Preserve the original
 * source address and deadline, then enter the owner's native handler. */
export function receiveSubjects(ports: MessagePort[], dispatch: Dispatch) {
  for (const port of ports) {
    const readers = new Map<number, AbortController>();
    port.once('close', () => {
      for (const reader of readers.values()) reader.abort();
    });
    port.on('message', async (message: Envelope | { cancel: number }) => {
      if ('cancel' in message) {
        readers.get(message.cancel)?.abort();
        return;
      }
      const { id, address, url, deadline, headers, body } = message;
      const controller = new AbortController();
      readers.set(id, controller);
      try {
        const request = new Request(url, { method: 'POST', headers, body, signal: controller.signal });
        const response =
          Date.now() >= deadline
            ? failure(new ProblemError('deadline_exceeded'), destinations.get(new URL(url).pathname) === 'create')
            : await dispatch(bindDispatchDeadline(request, deadline), address);
        const bytes = response.body === null ? null : await response.arrayBuffer();
        const reply: Reply = {
          id,
          status: response.status,
          statusText: response.statusText,
          headers: [...response.headers],
          body: bytes,
        };
        port.postMessage(reply, bytes ? [bytes] : []);
      } catch {
        port.postMessage({ lost: id });
      } finally {
        readers.delete(id);
      }
    });
  }
}
