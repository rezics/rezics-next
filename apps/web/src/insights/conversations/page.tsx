import { insightHeaders } from '../reader-visit';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { getLocale } from '../../paraglide/runtime.js';
import { readerSessionSource, useReaderVisit } from '../../reader/lifetime';
import type { Result, Selection } from './contract';
import { loadCreatorConversations } from './server';
import { ConversationView } from './view';
import { observeConversations } from './visit';

type Props = Pick<Selection, 'kind' | 'cursor' | 'order'>;

export function CreatorConversationsPage({ kind, cursor, order }: Props) {
  const client = useQueryClient();
  const source = readerSessionSource(client);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const origin = privateReaderSessionSource(client);
  const generation = useSyncExternalStore(origin.subscribe, origin.snapshot, source.serverSnapshot);
  const locale = getLocale();
  const location = useLocation();
  const owner = JSON.stringify(['creator-conversations', origin.id, generation, revision, locale, kind, order, cursor]);
  const [restored, setRestored] = useState(0);
  useEffect(() => {
    function resume(event: PageTransitionEvent) {
      if (event.persisted) setRestored((count) => count + 1);
    }
    window.addEventListener('pageshow', resume);
    return () => window.removeEventListener('pageshow', resume);
  }, []);
  const reader = source.read();
  const [openedFor, setOpenedFor] = useState(reader?.subject);
  if (!openedFor && reader?.state === 'signed-in' && reader.subject) setOpenedFor(reader.subject);
  // A cursor belongs to the original author. A new account starts from a fresh first page by choice.
  if (reader?.state !== 'signed-in' || !reader.subject || (openedFor && reader.subject !== openedFor)) {
    return (
      <ConversationView
        owner={owner}
        kind={kind}
        order={order}
        result={!reader ? null : { kind: 'denied' }}
        replaced={!!openedFor && reader?.state === 'signed-in' && reader.subject !== openedFor}
        busy={!reader}
        current={() => false}
      />
    );
  }
  return (
    <Visit
      key={JSON.stringify([owner, location.publicHref, location.state.__TSR_key, restored])}
      owner={owner}
      selection={{ locale, kind, order, cursor }}
      revision={revision}
      generation={generation}
    />
  );
}

function Visit({
  owner,
  selection,
  revision,
  generation,
}: {
  owner: string;
  selection: Selection;
  revision: number;
  generation: number;
}) {
  const client = useQueryClient();
  const source = readerSessionSource(client);
  const origin = privateReaderSessionSource(client);
  const visit = useReaderVisit(owner, selection.locale, getLocale);
  const [version, setVersion] = useState(0);
  const [applied, setApplied] = useState<{ version: number; result: Result }>();
  const current = () => visit.isCurrent() && source.snapshot() === revision && origin.snapshot() === generation;
  const busy = applied?.version !== version;
  useLoadingFeedback(busy, applied ? 'activity' : 'cover');

  useEffect(() => {
    if (!current()) return;
    const controller = new AbortController();
    const { signal } = controller;
    function retire() {
      controller.abort();
      setApplied(undefined);
    }
    const stop = visit.subscribe(retire);
    const stopReader = source.subscribe(retire);
    const stopOrigin = origin.subscribe(retire);
    const accept = (result: Result) => {
      if (!signal.aborted && current()) setApplied({ version, result });
    };
    void observeConversations(
      client,
      selection,
      async () =>
        loadCreatorConversations({ data: selection, signal, headers: await insightHeaders(client, selection, signal) }),
      signal,
    ).then(accept, () => accept({ kind: 'unavailable' }));
    return () => {
      controller.abort();
      stop();
      stopReader();
      stopOrigin();
    };
    // A different reader, address, kind or cursor always mounts a new visit.
  }, [client, visit, source, origin, version]);

  if (!current()) return null;
  return (
    <ConversationView
      owner={owner}
      pagingScope={JSON.stringify([origin.id, generation, revision, selection.locale, selection.kind, selection.order])}
      cursor={selection.cursor}
      order={selection.order}
      kind={selection.kind}
      result={applied?.result ?? null}
      busy={busy}
      current={current}
      onRead={() => {
        if (!busy && current()) setVersion((value) => value + 1);
      }}
    />
  );
}
