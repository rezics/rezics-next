import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { readDraft, readPublication, uuid } from '../conversations/actions';
import { studioHref } from '../conversations/addresses';
import { layout, Loading, Read, row, textLink } from '../conversations/common';
import { ConversationList } from '../conversations/discovery';
import { Fork, Studio } from '../conversations/studio';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { requireSignedIn } from '../session/guard';
import { useSession } from '../session/query';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { PageHeading } from '../shell/page-heading';
import { hostedId } from '../studio/hosted-contract';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';

const address = v.union([
  v.strictObject({ draftId: hostedId }),
  v.strictObject({ fork: uuid, revisionId: uuid, messageId: v.pipe(v.string(), v.regex(/^[\w-]{1,80}$/)) }),
  v.strictObject({ create: v.exactOptional(v.literal('1')) }),
]);
export const Route = createFileRoute('/studio_/conversations')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  beforeLoad: requireSignedIn,
  validateSearch: (input: unknown) => v.parse(address, input),
  head: ({ match }) =>
    pageHead({ title: m.conversation_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: ConversationStudio,
});

function ConversationStudio() {
  const session = useSession();
  const locale = getLocale();
  const search = Route.useSearch();
  if (session.state === 'unknown') return <Loading />;
  if (session.state !== 'signed-in' || !session.subject || !session.csrfToken)
    return <p role="alert">{m.studio_authorization_changed()}</p>;
  const viewer = { accountId: session.subject, csrf: session.csrfToken };
  const base = studioHref(locale);
  return (
    <AuthoringDepartureBoundary
      navigationContext={({ pathname, search }) => JSON.stringify([pathname, search])}
      key={JSON.stringify([viewer, search])}
    >
      <div className={layout}>
        <div className={row}>
          <a className={textLink} href={'/' + locale + '/studio'}>
            {m.studio_title()}
          </a>
          {Object.keys(search).length > 0 && (
            <a className={textLink} href={base}>
              {m.conversation_title()}
            </a>
          )}
        </div>
        <PageHeading>{m.conversation_title()}</PageHeading>
        {'draftId' in search ? (
          <Read load={(signal) => readDraft({ data: { accountId: viewer.accountId, id: search.draftId }, signal })}>
            {(draft) => <Studio viewer={viewer} draft={draft} />}
          </Read>
        ) : 'fork' in search ? (
          <Read
            load={(signal) => readPublication({ data: { id: search.fork, revisionId: search.revisionId }, signal })}
          >
            {(source) => <Fork viewer={viewer} source={source} messageId={search.messageId} />}
          </Read>
        ) : search.create ? (
          <Studio viewer={viewer} />
        ) : (
          <>
            <a className={textLink} href={base + '?create=1'}>
              {m.conversation_create()}
            </a>
            <ConversationList accountId={viewer.accountId} />
          </>
        )}
      </div>
    </AuthoringDepartureBoundary>
  );
}
