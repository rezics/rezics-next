import { useEffect, useState } from 'react';
import type { Entry } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { items, text } from './messages';
import { Failure, useClient } from './ui';

// Revision IDs are immutable. Drop a previous selection synchronously, including when
// an access change replaces one of its versions with an unreadable marker.
export function useEntries(vault: string, ids: string[], heads: Entry[]) {
  const client = useClient();
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([vault, ids, attempt]);
  const [result, setResult] = useState<{ key: string; heads: Entry[]; rows?: Map<string, Entry>; failed?: boolean }>();
  useEffect(() => {
    let canceled = false;
    if (ids.length) {
      void client.entries(vault, ids).then(
        (rows) => {
          if (!canceled) setResult({ key, heads, rows: new Map(rows.map((row) => [row.id, row])) });
        },
        () => {
          if (!canceled) setResult({ key, heads, failed: true });
        },
      );
    } else setResult(undefined);
    return () => {
      canceled = true;
    };
  }, [client, key, heads]);
  const current = result?.key === key && result.heads === heads;
  return {
    rows: current ? result.rows : undefined,
    failed: current && result.failed,
    retry: () => setAttempt((value) => value + 1),
  };
}

export function ReadStatus({ retry }: { retry?: () => void }) {
  return retry ? (
    <div className="grid justify-items-start gap-2">
      <Failure message={items.unavailable} />
      <Button type="button" variant="outline" onClick={retry}>
        {text.retry}
      </Button>
    </div>
  ) : (
    <p role="status" className="text-sm text-muted-foreground">
      {items.loading}
    </p>
  );
}
