import { createFileRoute, notFound } from '@tanstack/react-router';
import * as v from 'valibot';
import { readPublication, uuid } from '../../conversations/actions';
import { AuthorEntry } from '../../conversations/discovery';
import { readingHref } from '../../conversations/addresses';
import { preparePrivatePage } from '../../kernel/client';
import { ResourceMoreActions } from '../../report/content-actions';
import { getLocale } from '../../paraglide/runtime.js';
import { layout, Read, row } from '../../conversations/common';
import { ExportConversation, Transcript } from '../../conversations/transcript';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/conversations/$id')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  beforeLoad: ({ params }) => {
    preparePrivatePage();
    if (!v.is(uuid, params.id)) throw notFound();
  },
  validateSearch: (input: unknown) => v.parse(v.strictObject({ revisionId: v.exactOptional(uuid) }), input),
  head: ({ match }) =>
    pageHead({ title: m.conversation_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: Reader,
});
function Reader() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const session = useSession();
  return (
    <div className={layout}>
      <Read
        key={JSON.stringify([session.state, session.subject, id, search])}
        load={(signal) => readPublication({ data: { id, ...search }, signal })}
        recovery={<AuthorEntry />}
        refresh
      >
        {(source) => (
          <div key={source.revisionId} className="grid min-w-0 gap-5">
            <div className={row + ' text-sm text-muted-foreground'}>
              <span>
                {[
                  m.conversation_title(),
                  source.anonymous && m.conversation_anonymous(),
                  source.excerpt && m.conversation_excerpt(),
                  source.edited && m.conversation_edited(),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <AuthorEntry />
              <div className="ms-auto flex items-center gap-2">
                <ExportConversation conversation={source.conversation} />
                <ResourceMoreActions
                  target={{ kind: 'conversation', id: source.id }}
                  canonicalHref={readingHref(getLocale(), source)}
                  shareTitle={source.conversation.title}
                />
              </div>
            </div>
            <Transcript conversation={source.conversation} source={source} />
          </div>
        )}
      </Read>
    </div>
  );
}
