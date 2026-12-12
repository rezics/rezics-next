import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { createElement, type ReactNode } from 'react';
import { LibraryApplicationContext } from '../../src/library/application';
import { libraryApplication } from '../../src/session/library-application';

/** Bind the Web readers while retaining the lifetime and query cache controlled by the fixture. */
export function LibraryQueryProvider({ client, children }: { client: QueryClient; children?: ReactNode }) {
  return createElement(QueryClientProvider, {
    client,
    children: createElement(LibraryApplicationContext, { value: libraryApplication, children }),
  });
}
