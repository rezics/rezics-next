import type { ConversationFormat } from '@rezics/conversation-export';
import { downloadConversation } from './download';
import { documentTextWithoutSpoilers } from '@rezics/document';
import {
  conversationSubjects,
  type Conversation,
  type ConversationMessage,
  type PublishedConversation,
} from '@rezics/document/conversation';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { ArrowDown, ArrowUp, Download, GitFork, Link2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { forkHref, readingHref } from './addresses';
import { reopenCitation, selectedCitation } from './citation';
import { field, help, row, SubjectLink, textLink, useSubjectLabels } from './common';

type Source = Pick<PublishedConversation, 'id' | 'revisionId'>;
type Actions = (message: ConversationMessage, index: number) => ReactNode;
const windowSize = 40;

export function ExportConversation({ conversation }: { conversation: Conversation }) {
  const [format, setFormat] = useState<ConversationFormat>('json');
  return (
    <div className={row}>
      <NativeSelect
        value={format}
        aria-label={m.conversation_format()}
        onChange={(e) => setFormat(e.target.value as ConversationFormat)}
      >
        {['json', 'md', 'html', 'txt', 'jsonl', 'docx'].map((value) => (
          <NativeSelectOption key={value} value={value}>
            {value === 'md' ? 'Markdown' : value.toUpperCase()}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button type="button" variant="outline" onClick={() => downloadConversation(conversation, format)}>
        <Download aria-hidden="true" />
        {m.conversation_download()}
      </Button>
    </div>
  );
}

function TurnActions({ source, messageId }: { source: Source; messageId: string }) {
  const locale = getLocale();
  const [status, setStatus] = useState<string>();
  async function cite() {
    const href = new URL(readingHref(locale, source, messageId), window.location.origin).href;
    const body = document.getElementById('body-' + messageId);
    const citation = body ? await selectedCitation(body, href).catch(() => href) : href;
    if (!body?.isConnected) return;
    try {
      await navigator.clipboard.writeText(citation);
      setStatus(m.knowledge_citation_copied());
    } catch {
      setStatus(citation);
    }
  }
  return (
    <div className={row}>
      <Button
        type="button"
        variant="ghost"
        className="px-0 text-sm"
        onMouseDown={(event) => event.preventDefault()}
        onClick={cite}
      >
        <Link2 aria-hidden="true" />
        {m.conversation_cite()}
      </Button>
      <a className={textLink} href={forkHref(locale, source, messageId)}>
        <GitFork aria-hidden="true" className="size-4" />
        {m.conversation_fork()}
      </a>
      {status && (
        <p className={help} role="status">
          {status}
        </p>
      )}
    </div>
  );
}

function References({ links, title }: { links: { title: string; url: string }[] | undefined; title: string }) {
  if (!links?.length) return null;
  return (
    <NativeDisclosure label={title + ' (' + links.length + ')'}>
      <ul>
        {links.map(({ url, title }, i) => (
          <li key={i}>
            <a className={textLink} href={url} target="_blank" rel="noreferrer nofollow ugc">
              {title}
            </a>
          </li>
        ))}
      </ul>
    </NativeDisclosure>
  );
}

export function Transcript({
  conversation,
  source,
  actions,
  heading = true,
}: {
  conversation: Conversation;
  source?: Source;
  actions?: Actions;
  heading?: boolean;
}) {
  const locale = getLocale();
  const { messages, participants } = conversation;
  const labels = useSubjectLabels([...conversationSubjects(conversation).keys()]);
  const [query, setQuery] = useState('');
  const [hit, setHit] = useState(0);
  const [start, setStart] = useState(0);
  const [target, setTarget] = useState('');
  const focus = useRef('');
  const [citation, setCitation] = useState('');
  const [missing, setMissing] = useState(false);
  const speaker = useMemo(() => new Map(participants.map((p) => [p.id, p])), [participants]);
  const indices = useMemo(() => new Map(messages.map((message, i) => [message.id, i])), [messages]);
  const siblings = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const message of messages)
      if (message.parentId) {
        const group = map.get(message.parentId) ?? [];
        group.push(message.id);
        map.set(message.parentId, group);
      }
    return map;
  }, [messages]);
  const outline = useMemo(
    () =>
      messages.map((message) => ({
        id: message.id,
        speaker: speaker.get(message.participantId)!.displayName,
        body: documentTextWithoutSpoilers(message.body),
      })),
    [messages, speaker],
  );
  const matches = useMemo(() => {
    const term = query.trim().toLocaleLowerCase(locale);
    return term
      ? outline.filter(({ speaker, body }) => (speaker + ' ' + body).toLocaleLowerCase(locale).includes(term))
      : [];
  }, [locale, outline, query]);
  function go(id: string) {
    const index = indices.get(id);
    if (index === undefined) return;
    setCitation('');
    setMissing(false);
    focus.current = id;
    setStart(Math.floor(index / windowSize) * windowSize);
    setTarget(id);
    if (id === target) document.getElementById('message-' + id)?.focus();
  }
  useEffect(() => {
    if (!source) return;
    function locate() {
      const hash = window.location.hash;
      const id = /^#message-([\w-]{1,80})(?:\?|$)/.exec(hash)?.[1];
      if (id && indices.has(id)) {
        go(id);
        setCitation(hash);
      } else if (id) setMissing(true);
    }
    locate();
    window.addEventListener('hashchange', locate);
    return () => window.removeEventListener('hashchange', locate);
  }, [indices, source?.id, source?.revisionId]);
  useEffect(() => {
    if (!focus.current) return;
    const article = document.getElementById('message-' + focus.current);
    if (article) {
      article.focus({ preventScroll: true });
      article.scrollIntoView({ block: 'start' });
      focus.current = '';
    }
  }, [start, target]);
  function jump(id: string, label: string) {
    const number = indices.get(id);
    if (number === undefined) return null;
    return (
      <Button key={id} variant="link" type="button" className="px-0 text-sm" onClick={() => go(id)}>
        {label} #{number + 1}
      </Button>
    );
  }
  function changeHit(index: number) {
    const next = (index + matches.length) % matches.length;
    setHit(next);
    if (matches[next]) go(matches[next].id);
  }
  useEffect(() => {
    if (!citation || !target) return;
    const body = document.getElementById('body-' + target);
    if (!body) return;
    let active = true;
    void reopenCitation(body, citation)
      .catch(() => false)
      .then((found) => {
        if (active) setMissing(!found);
      });
    return () => {
      active = false;
    };
  }, [citation, target]);
  const from = Math.min(start, Math.max(0, Math.floor((messages.length - 1) / windowSize) * windowSize));
  return (
    <section className="grid min-w-0 gap-4">
      {missing && <p role="alert">{m.knowledge_history_reference_unavailable()}</p>}
      {heading && (
        <header className="grid gap-3">
          {source ? (
            <PageHeading>{conversation.title}</PageHeading>
          ) : (
            <h3 className="text-2xl font-semibold">{conversation.title}</h3>
          )}
          {conversation.description && <p className="whitespace-pre-wrap">{conversation.description}</p>}
          <p className={help}>
            {participants.map((p) => p.displayName).join(' · ')} ·{' '}
            {m.conversation_count({ count: String(messages.length) })}
          </p>
          {conversation.source && <p className={help}>{conversation.source}</p>}
          <div className={row}>
            {conversation.forkOf && (
              <a className={textLink} href={readingHref(locale, conversation.forkOf, conversation.forkOf.messageId)}>
                {m.conversation_original()}
              </a>
            )}
            {conversation.subjectIds?.map((id) => (
              <SubjectLink key={id} labels={labels} id={id} fallback={m.knowledge_private_subject()} />
            ))}
          </div>
        </header>
      )}
      {messages.length > 1 && (
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <label className={field}>
            {m.conversation_jump()}
            <NativeSelect
              className="w-full"
              value={target || messages[from]!.id}
              onChange={(e) => go(e.currentTarget.value)}
            >
              {outline.map(({ id, speaker, body }, index) => (
                <NativeSelectOption value={id} key={id}>
                  #{index + 1} · {speaker} · {body.slice(0, 72)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <div className={field}>
            <label>
              {m.conversation_find()}
              <Input
                className="mt-1.5"
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.currentTarget.value);
                  setHit(-1);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && matches.length) {
                    e.preventDefault();
                    changeHit(hit + 1);
                  }
                }}
              />
            </label>
            {query.trim() && (
              <div className={row}>
                <span role="status">
                  {hit < 0 ? '' : hit + 1 + ' / '}
                  {matches.length}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!matches.length}
                  aria-label={m.conversation_previous()}
                  onClick={() => changeHit(hit <= 0 ? matches.length - 1 : hit - 1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!matches.length}
                  aria-label={m.conversation_next()}
                  onClick={() => changeHit(hit + 1)}
                >
                  <ArrowDown />
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
      {from > 0 && jump(messages[from - 1]!.id, m.conversation_previous())}
      <div className="divide-y">
        {messages.slice(from, from + windowSize).map((message, i) => {
          const { id, body, generation, subjectIds, createdAt, activities, parentId, replyTo } = message;
          const person = speaker.get(message.participantId)!;
          const alternatives = siblings.get(id);
          return (
            <article
              key={id}
              id={'message-' + id}
              tabIndex={-1}
              className="grid min-w-0 scroll-mt-24 gap-2 py-5 focus-visible:outline-2 focus-visible:outline-ring target:bg-muted/40"
            >
              <header className={row}>
                <h3 className="min-w-0 text-base font-semibold">
                  {person.subjectId ? (
                    <SubjectLink id={person.subjectId} labels={labels} fallback={person.displayName} />
                  ) : (
                    person.displayName
                  )}
                </h3>
                {person.role && <span className={help}>{person.role}</span>}
                {generation?.modelSubjectId && (
                  <SubjectLink id={generation.modelSubjectId} labels={labels} fallback={m.conversation_model()} />
                )}
                {generation?.modelReleaseSubjectId && (
                  <SubjectLink
                    id={generation.modelReleaseSubjectId}
                    labels={labels}
                    fallback={m.conversation_release()}
                  />
                )}
                {generation?.applicationSubjectId && (
                  <SubjectLink id={generation.applicationSubjectId} labels={labels} fallback={m.conversation_app()} />
                )}
                {generation?.sourceModelName && <span className={help}>{generation.sourceModelName}</span>}
                {createdAt && (
                  <time className={help} dateTime={createdAt}>
                    {new Date(createdAt).toLocaleString(locale)}
                  </time>
                )}
                <span className="ms-auto text-sm tabular-nums text-muted-foreground">#{from + i + 1}</span>
              </header>
              {!!message.addressedTo?.length && (
                <p className={help}>
                  {message.addressedTo.map((id) => '@' + speaker.get(id)!.displayName).join(' · ')}
                </p>
              )}
              {(replyTo || parentId || (alternatives?.length ?? 0) > 1) && (
                <div className={row}>
                  {replyTo && jump(replyTo, m.conversation_reply())}
                  {parentId &&
                    parentId !== replyTo &&
                    parentId !== messages[from + i - 1]?.id &&
                    jump(parentId, m.conversation_parent())}
                  {alternatives &&
                    alternatives.length > 1 &&
                    alternatives.map((other) => jump(other, m.conversation_branch()))}
                </div>
              )}
              <div id={'body-' + id} lang={conversation.language} className="min-w-0">
                <DocumentBody
                  document={body}
                  className="mx-0! w-full min-w-0 max-w-full overflow-x-auto [overflow-wrap:anywhere]"
                />
              </div>
              {subjectIds?.length ? (
                <div className={row}>
                  {subjectIds.map((subjectId) => (
                    <SubjectLink
                      key={subjectId}
                      id={subjectId}
                      labels={labels}
                      fallback={m.knowledge_private_subject()}
                    />
                  ))}
                </div>
              ) : null}
              {generation && (
                <NativeDisclosure label={m.conversation_generation()}>
                  <p>{generation.provenance === 'imported' ? m.conversation_imported() : m.conversation_declared()}</p>
                  <div className={row}>
                    {generation.reasoningEffort && <span>{generation.reasoningEffort}</span>}
                    {generation.durationMs !== undefined && <span>{generation.durationMs} ms</span>}
                    {generation.inputTokens !== undefined && (
                      <span>{m.conversation_input_tokens({ count: String(generation.inputTokens) })}</span>
                    )}
                    {generation.outputTokens !== undefined && (
                      <span>{m.conversation_output_tokens({ count: String(generation.outputTokens) })}</span>
                    )}
                  </div>
                </NativeDisclosure>
              )}
              {activities?.length ? (
                <NativeDisclosure label={m.conversation_tools()}>
                  <ul>
                    {activities.map(({ title, detail }, i) => (
                      <li key={i}>
                        <strong>{title}</strong>
                        {detail && <p className="whitespace-pre-wrap">{detail}</p>}
                      </li>
                    ))}
                  </ul>
                </NativeDisclosure>
              ) : null}
              <References links={message.references} title={m.conversation_sources()} />
              <References links={message.attachments} title={m.conversation_attachments()} />
              {source && <TurnActions source={source} messageId={id} />}
              {actions?.(message, from + i)}
            </article>
          );
        })}
      </div>
      {from + windowSize < messages.length && jump(messages[from + windowSize]!.id, m.conversation_next())}
    </section>
  );
}
