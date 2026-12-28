import { createServerOnlyFn } from '@tanstack/react-start';

export type ExposureReadState = 'ready' | 'denied' | 'unavailable';
export type ExposureResult = { state: ExposureReadState; admitted: readonly string[] };

const closed: string[] = [];
const closedResult: ExposureResult = { state: 'unavailable', admitted: closed };

export const readAdmittedResult = createServerOnlyFn(
  async (authorization?: string, studioFeature?: string): Promise<ExposureResult> => {
    const { kernelClient } = await import('./client');
    try {
      const result = await kernelClient().platform.exposure.get({
        headers: {
          ...(authorization ? { authorization } : {}),
          ...(studioFeature ? { 'x-rezics-studio-feature': studioFeature } : {}),
        },
        fetch: { signal: AbortSignal.timeout(2_000) },
      });
      if (!result.error && result.status === 200 && Array.isArray(result.data?.admitted))
        return { state: 'ready', admitted: result.data.admitted };
      if (result.status === 401 || result.status === 403) return { state: 'denied', admitted: closed };
      return closedResult;
    } catch {
      return closedResult;
    }
  },
);
export const readAdmitted = createServerOnlyFn(
  async (authorization?: string): Promise<string[]> => (await readAdmittedResult(authorization)).admitted as string[],
);
