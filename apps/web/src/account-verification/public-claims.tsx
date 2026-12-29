import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { readPublicClaims } from './actions';
import { m } from '../paraglide/messages.js';
import { accountHref, subjectHref } from '../subject/subject-href';
import { ResourceIdentifier } from '../resource-identifier';

type PublicScope = { accountId: string } | { subjectId: string };

/** This projection never consults a signed-in viewer's inventory, even on their own profile. */
export function PublicClaims({ scope, locale }: { scope: PublicScope; locale: string }) {
  const [cursor, setCursor] = useState<string>();
  const query = useQuery({
    queryKey: ['public-agent-claims', scope, locale, cursor ?? null],
    queryFn: ({ signal }) => readPublicClaims({ data: { ...scope, ...(cursor ? { cursor } : {}) }, signal }),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    enabled: typeof window !== 'undefined',
  });
  const result = query.isError ? undefined : query.data;
  if (!result && !cursor) return null;
  if (!result?.next && !cursor && !result?.claims.length) return null;
  return (
    <div className="grid min-w-0 gap-1 text-sm wrap-anywhere">
      {query.isError && (
        <p role="alert">
          {m.av_public_unavailable()}{' '}
          <Button variant="ghost" className="ui-control" onClick={() => void query.refetch()}>
            {m.settings_retry()}
          </Button>
        </p>
      )}
      {result?.claims.map((row) => {
        const handle = row.handle;
        const peers = result.claims.filter((other) => other.label === row.label).map((other) => other.subjectId);
        return (
          <p key={[row.subjectId, handle, row.relationship].join(':')} className="flex flex-wrap items-center gap-x-2">
            <span className="text-muted-foreground">
              {row.relationship === 'pen_name' ? m.agentclaim_pen() : m.agentclaim_rep()}
            </span>
            <a
              className="ui-control inline-flex items-center font-medium underline underline-offset-4"
              href={
                handle ? accountHref(locale, handle) : subjectHref({ id: row.subjectId, label: row.label }, locale).href
              }
            >
              <bdi>{handle ? '@' + handle : row.label}</bdi>
            </a>
            {!handle && peers.length > 1 && <ResourceIdentifier value={row.subjectId} peers={peers} />}
            {row.origin === 'reviewed' && <span className="text-muted-foreground">{m.agentclaim_reviewed()}</span>}
          </p>
        );
      })}
      {(cursor || result?.next) && (
        <div className="flex flex-wrap gap-2">
          {cursor && (
            <Button className="ui-control" variant="ghost" onClick={() => setCursor(undefined)}>
              {m.av_first_page()}
            </Button>
          )}
          {result?.next && (
            <Button className="ui-control" variant="outline" onClick={() => setCursor(result.next!)}>
              {m.av_next_page()}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
