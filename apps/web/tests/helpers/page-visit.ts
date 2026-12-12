import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { createElement, type ReactNode } from 'react';
import { PageVisitBinding } from '../../src/subject/page-visit-binding';

/** Share each fixture's session, exposure and address lifetime with the Web page it mounts. */
export function PageVisitQueryProvider({ client, children }: { client: QueryClient; children?: ReactNode }) {
  return createElement(QueryClientProvider, { client, children: createElement(PageVisitBinding, { children }) });
}
