import type { DriveCall, DriveOperation, DriveRequest, DriveResponse } from '@rezics/operations/drive';
import { createContext, useContext, useMemo } from 'react';
import { useSession } from '../session/query';

export const DriveTransportContext = createContext<DriveCall | null>(null);

export function useDriveTransport(guest: boolean) {
  const supplied = useContext(DriveTransportContext);
  const { state, subject, csrfToken } = useSession();
  return useMemo((): DriveCall | null => {
    if (supplied) return supplied;
    if (state === 'unknown') return null;
    const reader =
      !guest && state === 'signed-in' && subject && csrfToken
        ? { expectedReader: subject, expectedCredential: csrfToken }
        : null;
    if (!guest && !reader) return null;
    return async <K extends DriveOperation>(
      operation: K,
      input: DriveRequest[K],
      key?: string,
    ): Promise<DriveResponse[K]> => {
      const { driveOperation } = await import('./server');
      const result = await driveOperation({
        headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
        data: { reader, operation, input, ...(key ? { key } : {}) },
      });
      if (!result.ok) {
        const { DriveError } = await import('@rezics/client/drive');
        throw new DriveError(result.status);
      }
      return result.value as DriveResponse[K];
    };
  }, [guest, supplied, state, subject, csrfToken]);
}
