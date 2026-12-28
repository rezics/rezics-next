import { useParams, useSearch } from '@tanstack/react-router';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { ResourceMoreActions } from '../report/content-actions';
import { useSession } from '../session/query';
import { readPublication } from './actions';
import { readingHref } from './addresses';
import { layout, Read, row } from './common';
import { AuthorEntry } from './discovery';
import { ExportConversation, Transcript } from './transcript';

export function PublishedConversationVisit() {
  const { id } = useParams({ from: '/conversations/$id' });
  const search = useSearch({ from: '/conversations/$id' });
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
