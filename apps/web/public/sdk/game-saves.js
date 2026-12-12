// REZICS Game Saves v1. Copy this module into the game and serve it from the game's own origin.
const rezics = 'https://rezics.com';
const maxBytes = 96 * 1024;
const closeReasons = ['denied', 'disconnected', 'unavailable'];
const requestErrors = ['invalid', 'conflict', 'quota', 'denied', 'unavailable'];

export class GameSaveError extends Error {
  constructor(code) {
    super(`REZICS game saves: ${code}`);
    this.name = 'GameSaveError';
    this.code = code;
  }
}

function validName(name) {
  return typeof name === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(name);
}

function validNumber(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function hasFields(value, ...fields) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key))
  );
}

function encode(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new GameSaveError('invalid');
  if (bytes.byteLength > maxBytes) throw new GameSaveError('quota');
  let binary = '';
  try {
    for (const byte of bytes) binary += String.fromCharCode(byte);
  } catch {
    // A detached buffer must not replace a save with zero bytes.
    throw new GameSaveError('invalid');
  }
  return btoa(binary);
}

function decode(data) {
  if (data === null) return null;
  if (typeof data !== 'string' || data.length > (maxBytes * 4) / 3) throw new GameSaveError('unavailable');
  const binary = atob(data);
  if (btoa(binary) !== data) throw new GameSaveError('unavailable');
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function result(op, message) {
  const { revision, slots } = message;
  if (message.ok !== true || !validNumber(revision)) return;
  if (op === 'read') {
    if (hasFields(message, 'id', 'ok', 'revision', 'data')) return { revision, data: decode(message.data) };
  } else if (op === 'list') {
    if (!hasFields(message, 'id', 'ok', 'revision', 'slots') || !Array.isArray(slots) || slots.length > 16) return;
    const names = new Set();
    let total = 0;
    for (const slot of slots) {
      if (!hasFields(slot, 'name', 'bytes') || !validName(slot.name) || names.has(slot.name)) return;
      if (!validNumber(slot.bytes)) return;
      total += slot.bytes;
      if (total > maxBytes) return;
      names.add(slot.name);
    }
    return { revision, slots: slots.map(({ name, bytes }) => ({ name, bytes })) };
  } else if (hasFields(message, 'id', 'ok', 'revision')) return { revision };
}

/** Call directly in the player's click handler. Never reopen the popup on failure. */
export async function connectGameSaves(game, access = 'read') {
  if (typeof game !== 'string' || !/^[a-z][a-z0-9-]{0,47}$/.test(game) || !['read', 'write'].includes(access)) {
    throw new GameSaveError('invalid');
  }
  if (
    typeof window === 'undefined' ||
    window.top !== window ||
    window.location.protocol !== 'https:' ||
    window.origin !== window.location.origin ||
    window.origin === rezics ||
    !window.navigator.userActivation?.isActive ||
    !window.MessageChannel
  ) {
    throw new GameSaveError('unavailable');
  }

  let popup;
  try {
    popup = window.open(`${rezics}/game-saves/connect?game=${game}`, '_blank', 'popup');
  } catch {
    throw new GameSaveError('unavailable');
  }
  if (!popup || popup.closed) throw new GameSaveError('unavailable');

  return new Promise((resolve, reject) => {
    let port;
    let grant;
    let ended = false;
    let nextId = 1;
    const pending = new Map();
    let resolveClosed;
    const closed = new Promise((done) => {
      resolveClosed = done;
    });
    const approval = window.setTimeout(unavailable, 120_000);
    const poll = window.setInterval(() => {
      if (popup.closed) disconnect();
    }, 500);
    window.addEventListener('message', ready);
    window.addEventListener('pagehide', disconnect);

    function unavailable() {
      finish('unavailable');
    }

    function disconnect() {
      finish('disconnected');
    }

    function finish(reason) {
      if (ended) return;
      ended = true;
      window.clearTimeout(approval);
      window.clearInterval(poll);
      window.removeEventListener('message', ready);
      window.removeEventListener('pagehide', disconnect);
      const error = new GameSaveError(reason);
      if (!grant) reject(error);
      for (const request of pending.values()) {
        window.clearTimeout(request.timer);
        request.reject(error);
      }
      pending.clear();
      resolveClosed(reason);
      if (port) {
        try {
          port.postMessage({ id: nextId, op: 'disconnect' });
        } catch {
          // The other end may already be gone.
        }
        port.close();
      }
      if (!popup.closed) popup.close();
    }

    function ready({ source, origin, data }) {
      if (source !== popup || origin !== rezics || ended || port) return;
      if (!hasFields(data, 'type', 'version') || data.type !== 'rezics.game-saves.ready' || data.version !== 1) return;
      if (popup.closed) return disconnect();
      window.removeEventListener('message', ready);
      try {
        const { port1, port2 } = new window.MessageChannel();
        port = port1;
        port.onmessage = receive;
        port.onmessageerror = unavailable;
        port.addEventListener('close', disconnect);
        popup.postMessage({ type: 'rezics.game-saves.connect', version: 1, access }, rezics, [port2]);
      } catch {
        unavailable();
      }
    }

    function receive({ data }) {
      if (ended) return;
      if (hasFields(data, 'type', 'reason') && data.type === 'closed' && closeReasons.includes(data.reason)) {
        return finish(data.reason);
      }
      if (popup.closed) return disconnect();
      if (!grant) {
        if (!hasFields(data, 'type', 'access') || data.type !== 'connected') return unavailable();
        if (data.access !== 'read' && data.access !== access) return unavailable();
        grant = data.access;
        window.clearTimeout(approval);
        resolve(
          Object.freeze({
            access: grant,
            closed,
            disconnect,
            list: () => request('list'),
            read: (name) => request('read', name),
            write: (name, data, revision) => request('write', name, revision, data),
            remove: (name, revision) => request('remove', name, revision),
          }),
        );
        return;
      }
      const current = pending.get(data?.id);
      if (!current) return unavailable();
      if (hasFields(data, 'id', 'ok', 'error') && data.ok === false && requestErrors.includes(data.error)) {
        if (data.error === 'denied') return finish('denied');
        current.reject(new GameSaveError(data.error));
      } else {
        try {
          const value = result(current.op, data);
          if (!value) return unavailable();
          current.resolve(value);
        } catch {
          return unavailable();
        }
      }
      window.clearTimeout(current.timer);
      pending.delete(data.id);
    }

    async function request(op, name, revision, bytes) {
      // Reserve the final safe ID for disconnect.
      if (popup.closed || nextId === Number.MAX_SAFE_INTEGER) disconnect();
      if (ended) throw new GameSaveError('disconnected');
      const message = { op };
      if (op !== 'list') {
        if (!validName(name)) throw new GameSaveError('invalid');
        message.name = name;
      }
      if (op === 'write' || op === 'remove') {
        if (grant !== 'write') throw new GameSaveError('denied');
        if (!validNumber(revision)) throw new GameSaveError('invalid');
        message.revision = revision;
        if (op === 'write') message.data = encode(bytes);
      }
      return new Promise((resolve, reject) => {
        const id = nextId++;
        const timer = window.setTimeout(unavailable, 30_000);
        pending.set(id, { op, resolve, reject, timer });
        try {
          port.postMessage({ id, ...message });
        } catch {
          unavailable();
        }
      });
    }
  });
}
