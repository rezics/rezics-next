import type { PresenceEvent, PresenceSubscription } from '@rezics/operations/presence';

export function presenceTransport(subject: string, csrf: string) {
  async function call(
    path: 'preferences' | 'heartbeat' | 'leave' | 'stream' | 'snapshot',
    body: unknown,
    signal: AbortSignal,
    keepalive = false,
  ) {
    const response = await fetch('/api/presence/' + path, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      keepalive,
      headers: { 'content-type': 'application/json', 'X-CSRF-Token': csrf, 'X-Presence-Viewer': subject },
      body: JSON.stringify(body),
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Presence request failed', { cause: response.status });
    }
    return response;
  }

  async function listen(input: PresenceSubscription, signal: AbortSignal, apply: (event: PresenceEvent) => void) {
    const response = await call('stream', input, signal);
    if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream'))
      throw new Error('Expected event stream');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (!signal.aborted) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        let end: number;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          const frame = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (frame.startsWith('data: ')) apply(JSON.parse(frame.slice(6)) as PresenceEvent);
        }
        if (buffer.length > 262144) throw new Error('Invalid presence frame');
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
  return { call, listen };
}
