import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { useContext, useEffect, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { privateReaderSessionSource } from '../private-reader-lifetime';
import { workbenchDirectorySearch, workbenchReadKey, type WorkbenchSearch } from './scope';

// One label for the open queue, never a grant or a substitute for the next directory read.
type Visit = {
  revision: number;
  locale: string;
  directory: string;
  place: string | undefined;
  title: string;
  until: number;
  queue: WorkbenchSearch['queue'];
};
const visits = new WeakMap<QueryClient, Visit>();

export function rememberQueue(client: QueryClient, search: WorkbenchSearch, title: string, until: number) {
  visits.set(client, {
    revision: privateReaderSessionSource(client).snapshot(),
    locale: getLocale(),
    directory: workbenchReadKey(workbenchDirectorySearch(search)),
    place: search.place,
    title,
    until,
    queue: search.queue,
  });
}

function directoryVisit(client: QueryClient, search: WorkbenchSearch) {
  const visit = visits.get(client);
  if (
    !visit ||
    visit.revision !== privateReaderSessionSource(client).snapshot() ||
    visit.locale !== getLocale() ||
    visit.until <= Date.now() ||
    visit.directory !== workbenchReadKey(workbenchDirectorySearch(search))
  )
    return;
  if (search.directory && visit.place === search.place) return visit;
}

export function useDirectoryTitle(search?: WorkbenchSearch) {
  const client = useContext(QueryClientContext);
  const visit = client && search?.place ? directoryVisit(client, search) : undefined;
  const [, expire] = useState(0);
  useEffect(() => {
    if (!visit) return;
    const timer = setTimeout(() => expire((v) => v + 1), Math.max(0, visit.until - Date.now()));
    return () => clearTimeout(timer);
  }, [visit]);
  return visit?.title;
}

export function returningQueue(client: QueryClient, search: WorkbenchSearch) {
  const visit = visits.get(client);
  visits.delete(client);
  if (
    visit &&
    visit.revision === privateReaderSessionSource(client).snapshot() &&
    visit.locale === getLocale() &&
    visit.directory === workbenchReadKey(search)
  ) {
    return { place: visit.place, queue: visit.queue };
  }
}
