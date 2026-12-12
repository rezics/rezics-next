// First-party popup only. The game sees one message port, never a session or a general HTTP proxy.
function shape(value, ...fields) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  );
}

function requestFor(data, access) {
  const { op, name, revision } = data;
  if (op === 'list' && shape(data, 'op', 'id')) return { op };
  if (typeof name !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(name)) return;
  if (op === 'read' && shape(data, 'op', 'id', 'name')) return { op, name };
  if (access !== 'write' || !Number.isSafeInteger(revision) || revision < 0) return;
  if (op === 'remove' && shape(data, 'op', 'id', 'name', 'revision'))
    return { op, name, revision, key: crypto.randomUUID() };
  if (
    op === 'write' &&
    shape(data, 'op', 'id', 'name', 'revision', 'data') &&
    typeof data.data === 'string' &&
    data.data.length <= 131072
  )
    return { op, name, revision, data: data.data, key: crypto.randomUUID() };
}

export function connectPopup(host, root) {
  const opener = host.opener;
  const { origin, game } = root.dataset;
  let token;
  let generation;
  const byId = (id) => root.querySelector('#' + id);
  const abort = new AbortController();
  let port;
  let access;
  let requested;
  let pending = false;
  let last = 0;
  let inFlight = 0;
  let closed = false;
  let timer;
  let deadline;
  let handshake;
  let enable;

  function show(state) {
    for (const id of [
      'waiting',
      'signed-out',
      'asks-read',
      'asks-write',
      'granted-read',
      'granted-write',
      'ended',
      'unavailable',
    ])
      byId(id).hidden = id !== state;
    byId('choices').hidden = !state.startsWith('asks-');
    byId('deny').hidden = closed || (!state.startsWith('asks-') && state !== 'signed-out' && state !== 'unavailable');
    byId('allow-write').hidden = state !== 'asks-write';
    byId('disconnect').hidden = !state.startsWith('granted-');
    byId('lifetime').hidden = byId('choices').hidden && byId('disconnect').hidden;
  }

  function end(reason) {
    if (closed) return;
    closed = true;
    abort.abort();
    token = undefined;
    byId('account').hidden = true;
    byId('account-id').textContent = '';
    host.clearTimeout(enable);
    host.clearInterval(timer);
    host.clearTimeout(handshake);
    host.clearTimeout(deadline);
    host.removeEventListener('message', connect);
    host.removeEventListener('pagehide', disconnect);
    if (port) {
      try {
        port.postMessage({ type: 'closed', reason });
      } finally {
        port.close();
      }
    }
    show(reason === 'unavailable' ? 'unavailable' : 'ended');
  }
  const disconnect = () => end('disconnected');
  const unavailable = () => end('unavailable');

  async function call(input) {
    const response = await host.fetch('/api/game-saves', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      mode: 'same-origin',
      referrerPolicy: 'strict-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': token },
      body: JSON.stringify({ ...input, game, origin, generation }),
      signal: abort.signal,
    });
    if (!response.ok) {
      if ([401, 403, 404].includes(response.status)) throw 'denied';
      if ([409, 422].includes(response.status)) throw 'conflict';
      if (response.status === 413) throw 'quota';
      if (response.status === 400) throw 'invalid';
      throw 'unavailable';
    }
    const result = await response.json();
    if (result.generation !== generation || !Number.isSafeInteger(result.revision) || result.revision < 0)
      throw 'unavailable';
    return result;
  }

  async function receive({ data, ports }) {
    if (closed) return;
    if (ports.length || !Number.isSafeInteger(data?.id) || data.id <= last) return unavailable();
    const id = data.id;
    last = id;
    if (data.op === 'disconnect' && shape(data, 'id', 'op')) return disconnect();
    if (!access) return end('denied');
    const input = requestFor(data, access);
    if (!input) return port.postMessage({ id, ok: false, error: 'invalid' });
    if (inFlight >= 4) return port.postMessage({ id, ok: false, error: 'unavailable' });
    inFlight++;
    try {
      const result = await call(input);
      if (closed) return;
      const reply = { id, ok: true, revision: result.revision };
      if (input.op === 'list') {
        if (access === 'write' && !result.writable) return end('denied');
        reply.slots = result.slots.map(({ name, bytes }) => ({ name, bytes }));
      }
      if (input.op === 'read') reply.data = result.data;
      port.postMessage(reply);
    } catch (error) {
      if (closed) return;
      if (error === 'denied') return end('denied');
      if (error !== 'invalid' && error !== 'conflict' && error !== 'quota') return unavailable();
      port.postMessage({ id, ok: false, error });
    } finally {
      inFlight--;
    }
  }

  async function approve(event, level) {
    if (
      closed ||
      pending ||
      access ||
      !port ||
      !event.isTrusted ||
      !host.navigator.userActivation?.isActive ||
      host.document.visibilityState !== 'visible' ||
      !host.document.hasFocus() ||
      !requested ||
      byId('allow-read').disabled ||
      (level === 'write' && requested !== 'write')
    )
      return;
    pending = true;
    byId('allow-read').disabled = byId('allow-write').disabled = true;
    try {
      const result = await call({ op: 'list' });
      if (closed) return;
      if (opener.closed || (level === 'write' && !result.writable)) return unavailable();
      access = level;
      host.clearTimeout(deadline);
      show('granted-' + access);
      byId('disconnect').focus();
      port.postMessage({ type: 'connected', access });
    } catch {
      unavailable();
    }
  }

  async function connect({ source, origin: sender, data, ports }) {
    if (closed || port || source !== opener || sender !== origin) return;
    if (
      !shape(data, 'type', 'version', 'access') ||
      data.type !== 'rezics.game-saves.connect' ||
      data.version !== 1 ||
      !['read', 'write'].includes(data.access) ||
      ports.length !== 1
    )
      return unavailable();
    host.removeEventListener('message', connect);
    host.clearTimeout(handshake);
    port = ports[0];
    host.opener = null;
    port.onmessageerror = unavailable;
    port.addEventListener('close', disconnect);
    port.onmessage = receive;
    try {
      const response = await host.fetch('/game-saves/connect?game=' + encodeURIComponent(game), {
        mode: 'same-origin',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'x-game-save-origin': origin, accept: 'application/json' },
        signal: abort.signal,
      });
      if (closed) return;
      if (!response.ok) return show(response.status === 401 ? 'signed-out' : 'unavailable');
      const session = await response.json();
      if (closed) return;
      if (!session.csrf || !session.accountId || !Number.isSafeInteger(session.generation) || session.generation < 0)
        return show('unavailable');
      token = session.csrf;
      generation = session.generation;
      byId('account-id').textContent = session.accountId;
      byId('account').hidden = false;
      requested = data.access === 'write' && session.writable === true ? 'write' : 'read';
      byId('allow-read').disabled = byId('allow-write').disabled = true;
      show('asks-' + requested);
      enable = host.setTimeout(() => {
        byId('allow-read').disabled = byId('allow-write').disabled = false;
      }, 600);
    } catch {
      if (!closed) show('unavailable');
    }
  }

  function announce() {
    if (closed) return;
    if (opener.closed) return disconnect();
    if (!port) opener.postMessage({ type: 'rezics.game-saves.ready', version: 1 }, origin);
  }
  if (host.top !== host || !opener || opener === host || opener.top !== opener || !origin || !game)
    return unavailable();
  byId('allow-read').onclick = (event) => approve(event, 'read');
  byId('allow-write').onclick = (event) => approve(event, 'write');
  byId('deny').onclick = () => end('denied');
  byId('disconnect').onclick = disconnect;
  host.addEventListener('message', connect);
  host.addEventListener('pagehide', disconnect);
  handshake = host.setTimeout(unavailable, 10000);
  deadline = host.setTimeout(unavailable, 120000);
  timer = host.setInterval(announce, 500);
  announce();
}

const root = globalThis.document?.getElementById('connection');
if (root) connectPopup(window, root);
