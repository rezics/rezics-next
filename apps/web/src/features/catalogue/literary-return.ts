const prefix = '#studio-work-';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function literaryReturnFragment(ticket: string) {
  return prefix + ticket;
}

// No opener, stored draft or server-side return address. Each tab supplies its own admitted account.
function channel(ticket: string, reader: string) {
  if (!uuid.test(ticket) || !reader) return;
  try {
    return new window.BroadcastChannel(`rezics:literary:${ticket}:${reader}`);
  } catch {
    // The receipt's copyable ID also works in the original Subject picker.
    return;
  }
}

export function listenForLiteraryReceipt(ticket: string, reader: string, receive: (id: string) => void) {
  const port = channel(ticket, reader);
  if (!port) return;
  port.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (typeof data === 'string' && uuid.test(data)) {
      port.close();
      receive(data);
    }
  };
  return () => port.close();
}

export function returnLiteraryReceipt(reader: string, id: string, fragment = window.location.hash) {
  if (!fragment.startsWith(prefix) || !uuid.test(id)) return false;
  const ticket = fragment.slice(prefix.length);
  if (!uuid.test(ticket)) return false;
  const port = channel(ticket, reader);
  try {
    port?.postMessage(id);
  } catch {
    // A failed tab notification cannot invalidate an acknowledged creation.
  } finally {
    port?.close();
  }
  return true;
}
