import type { InteractiveLaunch } from '@rezics/operations/interactive-post';
import { browserObservation, browserSessionOwner } from '../reader/lifetime/index';

export type InteractiveState = 'idle' | 'loading' | 'ready' | 'failed' | 'unavailable';
const active = new WeakMap<Document, () => void>();

function submit(frame: HTMLIFrameElement, action: string, ticket: string) {
  // A preview can live inside the editor's form. Only the opaque ticket belongs in this POST.
  const doc = frame.ownerDocument;
  const form = doc.createElement('form');
  form.method = 'post';
  form.action = action;
  form.target = frame.name;
  const input = doc.createElement('input');
  input.type = 'hidden';
  input.name = 'ticket';
  input.value = ticket;
  form.append(input);
  doc.body.append(form);
  try {
    form.submit();
  } finally {
    form.remove();
  }
}

/** One explicit activation, including the time waiting for a ticket. No automatic relaunch. */
export function openInteractiveFrame(
  stage: HTMLElement,
  launch: InteractiveLaunch,
  title: string,
  change: (state: InteractiveState) => void,
) {
  const doc = stage.ownerDocument;
  const win = doc.defaultView!;
  active.get(doc)?.();
  const owner = browserSessionOwner.getSnapshot();
  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => finish('idle');
  const unwatch = owner.client && browserObservation(owner.client).subscribeRetirement(stop);
  const unsubscribe = browserSessionOwner.subscribe(() => {
    if (browserSessionOwner.getSnapshot() !== owner) stop();
  });
  let timeout = win.setTimeout(() => finish('failed'), 30_000);
  function finish(state: InteractiveState) {
    if (signal.aborted) return;
    controller.abort();
    win.clearTimeout(timeout);
    unwatch?.();
    unsubscribe();
    stage.replaceChildren();
    active.delete(doc);
    change(state);
  }
  active.set(doc, stop);
  win.addEventListener('pagehide', stop, { signal });
  change('loading');

  async function start() {
    const { launchInteractive, InteractiveError } = await import('./client');
    signal.throwIfAborted();
    let proof;
    try {
      proof = await launchInteractive(launch, signal);
    } catch (error) {
      const denied = error instanceof InteractiveError && [401, 403, 404, 409, 410, 412, 451].includes(error.status);
      finish(denied ? 'unavailable' : 'failed');
      return;
    }
    signal.throwIfAborted();
    if (browserSessionOwner.getSnapshot() !== owner || !stage.isConnected) return stop();
    // Redemption is immediate. The reviewed bytes can take longer to transfer on a phone.
    win.clearTimeout(timeout);
    timeout = win.setTimeout(() => finish('failed'), 90_000);
    const frame = doc.createElement('iframe');
    const visit = 'rezics-' + win.crypto.randomUUID();
    frame.name = visit;
    frame.title = title;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.className = 'invisible block size-full border-0';
    stage.append(frame);

    // Accept one display hint. An opaque origin alone does not identify its sender.
    let hints = 0;
    const message = (event: MessageEvent) => {
      if (!event.source || event.source !== frame.contentWindow || event.origin !== 'null') return;
      if (++hints > 8) return finish('failed');
      const data = event.data;
      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        data.visit !== visit ||
        Object.keys(data).length !== 2
      )
        return;
      if (data.type === 'rezics.interactive.failed') return finish('failed');
      if (data.type !== 'rezics.interactive.ready') return;
      win.removeEventListener('message', message);
      win.clearTimeout(timeout);
      frame.classList.remove('invisible');
      change('ready');
    };
    win.addEventListener('message', message, { signal });
    submit(frame, proof.action, proof.ticket);
  }
  void start().catch(() => finish('failed'));
  return stop;
}
