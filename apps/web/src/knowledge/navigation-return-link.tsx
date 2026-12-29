import { ArrowLeft } from 'lucide-react';
import { knowledgeActionLink, knowledgeControl, knowledgeLink } from './workspace';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useLayoutEffect, type MouseEvent } from 'react';
import { Link, useRouter } from '@tanstack/react-router';
import { readerSessionSource } from '../reader/lifetime';
import { m } from '../paraglide/messages.js';
import type { KnowledgePrivateAddress } from './private-knowledge';
import { KnowledgeNavigationReturn } from './navigation-return';
import { createAuthoringNavigationFocus } from '../editor/authoring-navigation-focus';

const returns = new WeakMap<QueryClient, KnowledgeNavigationReturn>();
export function knowledgeNavigationReturn(client: QueryClient) {
  let current = returns.get(client);
  if (!current) {
    current = new KnowledgeNavigationReturn();
    returns.set(client, current);
    const reading = current;
    // These existing observers retire the return path without a watcher, timer or native read.
    readerSessionSource(client).subscribe(() => reading.clear());
    client.getQueryCache().subscribe((event) => {
      if (
        event.query.queryKey[0] === 'exposure' &&
        event.query.queryKey[1] === 'viewer' &&
        (event.type === 'removed' || (event.type === 'updated' && event.action.type !== 'fetch'))
      )
        reading.clear();
    });
  }
  return current;
}

export function useKnowledgeNavigationReturn() {
  const client = useQueryClient();
  const router = useRouter();
  const returning = knowledgeNavigationReturn(client);
  useLayoutEffect(
    () =>
      router.subscribe('onBeforeNavigate', ({ toLocation }) =>
        returning.leave(toLocation.pathname, toLocation.search.view),
      ),
    [router, returning],
  );
  return returning;
}

export const knowledgeNavigationControl = knowledgeControl;
export const knowledgeNavigationLink = knowledgeLink;

export function routeReturnFocus(event: MouseEvent<HTMLAnchorElement>) {
  // The shell focuses main while the admitted outline or directory is still loading.
  const orientation = createAuthoringNavigationFocus({
    routeFocus: event.currentTarget.ownerDocument.getElementById('main-content'),
  });
  return orientation.request(event.currentTarget, event.detail === 0) ? orientation : undefined;
}

export function KnowledgeNavigationReturnLink({
  address,
  binding,
  locale,
  embedded = false,
}: {
  address: KnowledgePrivateAddress;
  binding: string;
  locale: string;
  embedded?: boolean;
}) {
  const returning = useKnowledgeNavigationReturn();
  returning.retireForAddress(binding, address);
  return (
    <div className={embedded ? 'min-w-0' : 'mx-auto w-full min-w-0 max-w-6xl px-4 pt-4 sm:px-6'}>
      <Link
        {...(returning.fromDirectory
          ? { to: '/knowledge' as const, search: { view: 'notebooks' as const } }
          : { to: '/knowledge/notebooks/$notebookId' as const, params: { notebookId: address.notebookId } })}
        activeOptions={{ exact: true }}
        preload={false}
        className={`${knowledgeActionLink} gap-2 text-sm`}
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          returning.returnTo(binding, address, routeReturnFocus(event));
        }}
      >
        <ArrowLeft aria-hidden className="size-4 shrink-0" />
        {returning.hasSearch
          ? m.knowledge_find_return({}, { locale: locale as never })
          : m.knowledge_navigation_return({}, { locale: locale as never })}
      </Link>
    </div>
  );
}
