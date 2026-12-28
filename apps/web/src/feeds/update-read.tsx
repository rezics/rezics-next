import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { assertReaderCurrent, useReaderCurrentOrigin } from '../session/reader';

export const operations = ['follow.list'] as const;

export function useUpdateRead<T>(
  key: unknown,
  enabled: boolean,
  read: (options: {
    data: { subject: string; locale: ReturnType<typeof getLocale> };
    headers: { 'X-CSRF-Token': string };
    signal: AbortSignal;
  }) => Promise<T>,
  networkMode: 'online' | 'always' = 'online',
) {
  const locale = getLocale();
  const origin = useReaderCurrentOrigin('author-updates', operations);
  return useQuery(
    {
      queryKey: ['author-updates', origin.boundary.id, origin.admissionKey(0), locale, key],
      enabled: enabled && origin.current(0, false),
      networkMode,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
      queryFn: async ({ signal }) => {
        const { subject } = origin;
        const token = origin.credential(0);
        assertReaderCurrent(() => origin.current(0), signal);
        if (!subject || !token) throw new Error('Feed session unavailable');
        const result = await read({ data: { subject, locale }, headers: { 'X-CSRF-Token': token }, signal });
        assertReaderCurrent(() => origin.current(0), signal);
        return result;
      },
    },
    origin.client,
  );
}

export function Retry({ retry, message = m.feeds_unavailable() }: { retry: () => void; message?: string }) {
  return (
    <p role="alert" className="text-sm">
      {message}{' '}
      <Button variant="outline" className="ui-control" onClick={retry}>
        {m.library_follow_retry()}
      </Button>
    </p>
  );
}
