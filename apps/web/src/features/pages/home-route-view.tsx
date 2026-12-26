import { createIsomorphicFn } from '@tanstack/react-start';
import { HomeCatalogue as ServerHomeCatalogue } from './home-catalogue';
import { homeCatalogueObservation } from './home-catalogue-observation';
import { m } from '../../paraglide/messages.js';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useState, useSyncExternalStore } from 'react';
import { readerSessionSource } from '../../reader/lifetime';
import { useSession } from '../../session/query';
import { getLocale } from '../../paraglide/runtime.js';
import {
  homePageQuery,
  readPrivateHomePage,
  readPublicHomePage,
  readHomeKinds,
  readHomeRealmChoice,
  readHomeQuestions,
} from './home-queries';
import { HomeFeedConsumer } from './home-feed';
import type { HomeRealmRequest } from './home-feed-realms';
import { homeFeedViewer, type FeedInput } from './home-feed-read';

// Keep recovery links in the initial HTML. A healthy feed never needs the full page composer in the browser.
const ClientHomeCatalogue = lazy(async () => ({ default: (await import('./home-catalogue')).HomeCatalogue }));
const homeCatalogue = createIsomorphicFn()
  .server(() => ServerHomeCatalogue)
  .client(() => ClientHomeCatalogue);

export function Home() {
  const HomeCatalogue = homeCatalogue();
  const locale = getLocale();
  const { data: loaded } = useSuspenseQuery(homePageQuery(locale));
  const sessionSource = readerSessionSource(useQueryClient());
  // A replacement QueryClient can have the same credentials and session revision.
  const [owner, setOwner] = useState({ sessionSource, generation: 0 });
  if (owner.sessionSource !== sessionSource) setOwner({ sessionSource, generation: owner.generation + 1 });
  const session = useSession();
  const sessionRevision = useSyncExternalStore(
    sessionSource.subscribe,
    sessionSource.snapshot,
    sessionSource.serverSnapshot,
  );
  const settledSession = sessionSource.read();
  const viewer = settledSession ? homeFeedViewer(session) : null;
  const subject = viewer?.subject;
  const csrf = session.csrfToken;
  const read = useCallback(
    (input: FeedInput, signal: AbortSignal, focus?: string) =>
      subject && csrf
        ? readPrivateHomePage({
            data: { locale, viewer: subject, ...input, ...(focus && { focus }) },
            headers: { 'X-CSRF-Token': csrf },
            signal,
          })
        : readPublicHomePage({ data: { locale, ...input }, signal }),
    [locale, subject, csrf],
  );
  const readKinds = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      readHomeKinds({ data: { locale, ...(cursor === undefined ? {} : { cursor }) }, signal }),
    [locale],
  );
  const readRealm = useCallback(
    (input: HomeRealmRequest, signal: AbortSignal) =>
      readHomeRealmChoice({
        data: { locale, ...(subject ? { viewer: subject } : {}), ...input },
        signal,
      }),
    [locale, subject],
  );
  const readQuestions = useCallback(
    async (cursor: string | undefined, signal: AbortSignal) => {
      const result = await readHomeQuestions({
        data: { locale, ...(subject ? { viewer: subject } : {}), ...(cursor === undefined ? {} : { cursor }) },
        signal,
      });
      return result.status === 'ready' && !('page' in result)
        ? { status: 'unavailable' as const, code: 'invalid_question_response' }
        : result;
    },
    [locale, subject],
  );
  const readQuestion = useCallback(
    async (questionId: string, signal: AbortSignal) => {
      const result = await readHomeQuestions({
        data: { locale, ...(subject ? { viewer: subject } : {}), questionId },
        signal,
      });
      return result.status === 'ready' && !('question' in result)
        ? { status: 'unavailable' as const, code: 'invalid_question_response' }
        : result;
    },
    [locale, subject],
  );
  return (
    <HomeFeedConsumer
      as="div"
      key={`${owner.generation}:${locale}:${viewer ? `${viewer.scope}:${sessionRevision}` : 'public'}`}
      initial={loaded.feed}
      catalogue={
        loaded.catalogue === undefined ? undefined : (
          <Suspense fallback={<p role="status">{m.route_loading_page()}</p>}>
            <HomeCatalogue result={loaded.catalogue} locale={locale} />
          </Suspense>
        )
      }
      locale={locale}
      signedIn={viewer !== null}
      signedOut={settledSession?.state === 'signed-out'}
      read={read}
      readKinds={readKinds}
      readRealm={readRealm}
      readQuestions={readQuestions}
      readQuestion={readQuestion}
      origin={loaded.origin}
      reader={viewer?.subject ?? null}
      credentialEpoch={viewer?.scope ?? null}
      catalogueObservation={homeCatalogueObservation(loaded.catalogue)}
      verification={loaded.verification}
    />
  );
}
