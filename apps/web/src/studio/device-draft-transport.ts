export class DeviceDraftTransportError extends Error {}

/** Distinguish losing the browser's connection to Web from a response that could not verify the draft. */
export async function fetchStudioDeviceRead(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, { ...init, cache: 'no-store' });
  } catch (cause) {
    if (init?.signal?.aborted) throw cause;
    throw new DeviceDraftTransportError('Could not reach Studio Web', { cause });
  }
}
