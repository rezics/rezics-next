import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { readConversations, type Role } from './actions';
import { readingHref, studioHref } from './addresses';
import { help, Read, row, SubjectLink, textLink, useSubjectLabels } from './common';

type List = { accountId: string } | { subjectId: string; role?: Role };
export function ConversationList(props: List) {
  const locale = getLocale();
  const [history, setHistory] = useState<string[]>([]);
  const cursor = history.at(-1);
  return (
    <Read
      key={cursor ?? ''}
      load={(signal) => readConversations({ data: { ...props, ...(cursor ? { cursor } : {}) }, signal })}
      refresh
    >
      {({ items, nextCursor }) => (
        <section className="grid min-w-0 gap-3">
          {items.length === 0 && <p className={help}>{m.conversation_empty()}</p>}
          <ul className="divide-y">
            {items.map((item) => (
              <li key={item.id}>
                <a
                  className="flex min-h-14 items-center justify-between gap-4 py-3 hover:underline"
                  href={'accountId' in props ? studioHref(locale, item.id) : readingHref(locale, item)}
                >
                  <span className="min-w-0 font-medium">{item.title}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {m.conversation_count({ count: String(item.messageCount) })}
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <div className={row}>
            {history.length > 0 && (
              <Button type="button" variant="outline" onClick={() => setHistory(history.slice(0, -1))}>
                {m.contribute_back()}
              </Button>
            )}
            {nextCursor && nextCursor !== cursor && (
              <Button type="button" variant="outline" onClick={() => setHistory([...history, nextCursor])}>
                {m.knowledge_discovery_more()}
              </Button>
            )}
          </div>
        </section>
      )}
    </Read>
  );
}

export function SubjectConversations({ subjectId, role }: { subjectId: string; role?: Role }) {
  const labels = useSubjectLabels([subjectId]);
  const base = '/' + getLocale() + '/conversations?subjectId=' + encodeURIComponent(subjectId);
  const filters = [
    [undefined, m.conversation_all()],
    ['about', m.conversation_about()],
    ['generatedBy', m.conversation_generated()],
    ['participant', m.conversation_participant()],
    ['application', m.conversation_app()],
  ] as const;
  return (
    <>
      <header>
        <SubjectLink labels={labels} id={subjectId} fallback={m.knowledge_private_subject()} />
        <PageHeading>{m.conversation_title()}</PageHeading>
      </header>
      <nav className={row} aria-label={m.conversation_title()}>
        {filters.map(([name, label]) => (
          <a
            key={name ?? ''}
            className={textLink + ' aria-[current=page]:underline'}
            aria-current={role === name ? 'page' : undefined}
            href={name ? base + '&role=' + name : base}
          >
            {label}
          </a>
        ))}
      </nav>
      <ConversationList subjectId={subjectId} {...(role ? { role } : {})} />
    </>
  );
}
