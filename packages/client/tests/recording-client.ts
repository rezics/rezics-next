import { createKernelClient, type KernelClientOptions } from '@rezics/client';

/** Exercise the installed client with a fresh viewer and capture its actual wire requests. */
export function recordingClient(
  replies?: readonly Response[] | ((request: Request, requestNumber: number) => Response),
  options: Omit<KernelClientOptions, 'fetch'> = {},
) {
  const sent: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    ...options,
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      sent.push(request);
      if (typeof replies === 'function') return replies(request, sent.length);
      if (!replies) return Response.json({});
      const response = replies[sent.length - 1];
      if (!response) throw new Error(`Unexpected request #${sent.length}`);
      return response;
    }) as typeof fetch,
  });
  return { client, sent };
}

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': status < 400 ? 'application/json' : 'application/problem+json', ...headers },
  });
