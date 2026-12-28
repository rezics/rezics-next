import { walkReadingTaste } from '@rezics/client/reading-choice';
import { useLocation } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useReaderVisit } from '../../reader/lifetime/index';
import { useOperation, useWorkspaceAdmission } from '../../session/reader';
import { useSession } from '../../session/query';
import { BookChoice } from './view';
import type { ChoicePort, ChoiceStart } from './port';

const operations = [
  'library_entry.list',
  'library_entry.get',
  'copy.list',
  'progress_session.list',
  'collection.list',
  'collection_member.list',
  'collection_member.create',
  'collection.create',
] as const;

export function BookChoiceReader({
  start,
  draft,
  onQueueChange,
}: {
  start: ChoiceStart;
  draft: string;
  onQueueChange?: (() => void) | undefined;
}) {
  const session = useSession();
  const { store, value, exposure } = useWorkspaceAdmission(operations);
  const locale = getLocale();
  const address = useLocation({ select: (location) => location.publicHref });
  const visit = useReaderVisit(address, locale, getLocale);
  // The fixed Book and Edition filter is the public catalogue slice.
  // The native route still checks text and every subject disclosure.
  const catalogue = true;
  const lists = useOperation('collection_member.list');
  const reader =
    value.subject &&
    value.observation &&
    session.state === 'signed-in' &&
    session.subject === value.subject &&
    session.csrfToken
      ? { expectedReader: value.subject, expectedCredential: session.csrfToken }
      : null;
  const headers = reader ? { 'x-csrf-token': reader.expectedCredential } : undefined;
  const current = () =>
    visit.current() &&
    store.read() === value &&
    (!reader || store.headers(reader.expectedReader)?.['x-csrf-token'] === reader.expectedCredential);
  const progress = !!reader && store.allowed('progress_session.list');
  const personal = !!reader && store.allowed('library_entry.list');
  const overlay = personal && store.allowed('library_entry.get') && store.allowed('copy.list');
  const shelf = overlay && store.allowed('collection_member.list');
  const port: ChoicePort = {
    viewer: reader?.expectedReader ?? null,
    current,
    capabilities: { shelf, overlay, progress, lists, catalogue, canContinue: personal && progress },
    async load(selection, signal) {
      const { choiceWindow } = await import('./server');
      if (!current()) throw new Error('Reading context changed');
      return choiceWindow({ data: { reader, selection }, signal, ...(headers && { headers }) });
    },
  };
  if (reader && headers && progress) {
    port.taste = async (year, signal) => {
      const { tasteFromYear } = await import('./server');
      return walkReadingTaste(
        year,
        async (query, request) => {
          if (!current()) throw new Error('Reading context changed');
          const page = await tasteFromYear({ data: { ...reader, ...query }, signal: request, headers });
          if (!current()) throw new Error('Reading context changed');
          return page;
        },
        signal,
      );
    };
  }
  if (reader && headers && store.allowed('collection.list') && store.allowed('collection_member.create')) {
    port.readQueue = async (signal) => {
      const { readQueueRevision } = await import('./server');
      if (!current()) throw new Error('Reading context changed');
      const revision = await readQueueRevision({ signal, data: reader, headers });
      return revision === 0 && !store.allowed('collection.create') ? null : revision;
    };
    port.add = async (choice) => {
      const { saveBookChoice } = await import('../../library/reading-shelf/server');
      if (
        !current() ||
        !store.allowed('collection_member.create') ||
        (!choice.revision && !store.allowed('collection.create'))
      )
        return 'changed';
      try {
        return await saveBookChoice({
          headers,
          data: { viewer: reader.expectedReader, change: { action: 'add', ...choice } },
        });
      } finally {
        // The list can advance even if the caller never received the acknowledgement.
        onQueueChange?.();
      }
    };
  }
  if (session.state === 'unknown' || (reader && exposure.isPending)) return <p role="status">{m.access_loading()}</p>;
  return (
    <BookChoice
      key={JSON.stringify([address, locale, value.observation?.id, value.viewer, value.dispatch, catalogue, lists])}
      port={port}
      start={start}
      draft={draft}
    />
  );
}
