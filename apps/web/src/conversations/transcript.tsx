import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import type { ConversationFormat } from '@rezics/conversation-export';
import { downloadConversation } from './download';
import { documentTextWithoutSpoilers } from '@rezics/document';
import {
  conversationSubjects,
  type Conversation,
  type ConversationMessage,
  type PublishedConversation,
} from '@rezics/document/conversation';
import { Menu } from '@rezics/ui/menu';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  ChevronDown,
  Download,
  GitCompare,
  GitFork,
  Link2,
  Search,
  UserRound,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { DocumentBody } from '../document-body';
import { passageLabel } from '../passage-label';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { usePageFind } from '../search/header-search/page-find';
import { PageHeading } from '../shell/page-heading';
import { forkHref, readingHref } from './addresses';
import { CompareAnswers } from './compare';
import { reopenCitation, selectedCitation } from './citation';
import { field, help, row, SubjectLink, textLink, useSubjectLabels } from './common';

type Source = Pick<PublishedConversation, 'id' | 'revisionId'>;
type Actions = (message: ConversationMessage, index: number) => ReactNode;
const windowSize = 40;

function focusMessage(id: string) {
  const article = document.getElementById('message-' + id);
  article?.focus({ preventScroll: true });
  article?.scrollIntoView({ block: 'start' });
}

export function ExportConversation({ conversation }: { conversation: Conversation }) {
  const [format, setFormat] = useState<ConversationFormat>('json');
  return (
    <div className={row}>
      <ChoiceField
        value={format}
        className="w-fit"
        aria-label={m.conversation_format()}
        onValueChange={setFormat}
        items={(['json', 'md', 'html', 'txt', 'jsonl', 'docx'] as const).map((value) => ({
          value,
          label: value === 'md' ? 'Markdown' : value.toUpperCase(),
        }))}
      />
      <Button type="button" variant="outline" onClick={() => downloadConversation(conversation, format)}>
        <Download aria-hidden="true" />
        {m.conversation_download()}
      </Button>
    </div>
  );
}

function TurnActions({ source, messageId, children }: { source: Source; messageId: string; children: ReactNode }) {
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
    <div className="flex flex-wrap items-center gap-x-4 text-muted-foreground">
      {children}
      <Button
        type="button"
        variant="ghost"
        className="px-0 text-sm"
        size="sm"
        onMouseDown={(event) => event.preventDefault()}
        onClick={cite}
      >
        <Link2 aria-hidden="true" />
        {m.conversation_cite()}
      </Button>
      <a
        className="ui-touch-target inline-flex min-h-9 items-center gap-1.5 text-sm font-medium hover:text-foreground"
        href={forkHref(locale, source, messageId)}
      >
        <GitFork aria-hidden="true" className="size-4" />
        {m.conversation_fork()}
      </a>
      {status && (
        <p className={help + ' w-full wrap-anywhere select-all'} role="status">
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
  const subjectNames = identityPeers(
    conversation.subjectIds ?? [],
    (id) => id,
    (id) => [labels.get(id)],
  );
  const [query, setQuery] = useState('');
  const [hit, setHit] = useState(0);
  const [start, setStart] = useState(0);
  const TurnTitle = source ? 'h2' : heading ? 'h4' : 'h3';
  const [comparison, compare] = useState<{ id: string; trigger: HTMLButtonElement }>();
  const [target, setTarget] = useState('');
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
  const choices = comparison && source ? siblings.get(comparison.id) : undefined;
  const outline = useMemo(
    () =>
      messages.map((message) => {
        const body = documentTextWithoutSpoilers(message.body);
        return {
          id: message.id,
          speaker: speaker.get(message.participantId)!.displayName,
          model: message.generation?.sourceModelName,
          body,
          excerpt: passageLabel(body.trim().replace(/\s+/g, ' ')),
        };
      }),
    [messages, speaker],
  );
  function find(text: string) {
    const term = text.trim().toLocaleLowerCase(locale);
    return term
      ? outline.filter(({ speaker, model, body }) =>
          [speaker, model, body].filter(Boolean).join(' ').toLocaleLowerCase(locale).includes(term),
        )
      : [];
  }
  const matches = useMemo(() => find(query), [locale, outline, query]);
  const inHeader = usePageFind({
    label: m.conversation_find(),
    enabled: !!source && messages.length > 1,
    query,
    onSubmit(text) {
      const first = find(text)[0];
      setQuery(text);
      setHit(first ? 0 : -1);
      if (first) go(first.id);
      else setTarget('');
    },
  });
  function go(id: string) {
    const index = indices.get(id);
    if (index === undefined) return;
    setCitation('');
    setMissing(false);
    if (id === target) {
      focusMessage(id);
      return;
    }
    setStart(Math.floor(index / windowSize) * windowSize);
    setTarget(id);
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
    if (target) focusMessage(target);
  }, [target]);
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
    <section className="grid min-w-0 gap-3">
      {comparison && choices && choices.length > 1 && (
        <CompareAnswers
          trigger={comparison.trigger}
          prompt={outline[indices.get(comparison.id)!]!.body}
          language={conversation.language}
          answers={choices.map((id) => {
            const index = indices.get(id)!;
            return { message: messages[index]!, speaker: outline[index]!.speaker, number: index + 1 };
          })}
          onClose={(id) => {
            compare(undefined);
            if (id) go(id);
          }}
        />
      )}
      {missing && <p role="alert">{m.knowledge_history_reference_unavailable()}</p>}
      {heading && (
        <header className="grid gap-2">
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
          <div className={row + ' empty:hidden'}>
            {conversation.forkOf && (
              <a className={textLink} href={readingHref(locale, conversation.forkOf, conversation.forkOf.messageId)}>
                {m.conversation_original()}
              </a>
            )}
            {conversation.subjectIds?.map((id) => (
              <span className="inline-flex min-w-0 flex-wrap items-center gap-1" key={id}>
                <SubjectLink labels={labels} id={id} fallback={m.knowledge_private_subject()} />
                {(!labels.has(id) || subjectNames.has(id)) && (
                  <ResourceIdentifier
                    value={id}
                    peers={subjectNames.get(id)}
                    label={labels.get(id) ?? m.knowledge_private_subject()}
                  />
                )}
              </span>
            ))}
          </div>
        </header>
      )}
      {messages.length > 1 && (
        <div className="flex min-w-0 flex-wrap items-start gap-2">
          <Menu
            title={m.conversation_jump()}
            closeOnNavigation
            trigger={
              <Button type="button" variant="outline">
                {m.conversation_jump()}
                <ChevronDown aria-hidden />
              </Button>
            }
            entries={outline.map(({ id, speaker, model, excerpt }, index) => ({
              type: 'item',
              label: '#' + (index + 1) + ' · ' + (model || speaker) + ' · ' + excerpt,
              onSelect: () => go(id),
            }))}
          />
          <div className={field + ' grow basis-48 empty:hidden'}>
            {!inHeader && (
              <label className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  className="ps-9"
                  aria-label={m.conversation_find()}
                  placeholder={m.conversation_find()}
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
            )}
            {query.trim() && (
              <div className={row}>
                <span role="status" className="wrap-anywhere">
                  {inHeader && <bdi>{query} · </bdi>}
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
          const SpeakerIcon =
            person.kind === 'agent'
              ? Bot
              : person.kind === 'human'
                ? UserRound
                : person.kind === 'tool'
                  ? Wrench
                  : undefined;
          return (
            <article
              key={id}
              id={'message-' + id}
              tabIndex={-1}
              className="grid min-w-0 scroll-mt-24 gap-1 py-3 focus:outline-none focus-visible:[&>header]:bg-muted/60"
            >
              <header className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                {SpeakerIcon && <SpeakerIcon aria-hidden="true" className="size-4 text-muted-foreground" />}
                <TurnTitle className="min-w-0 text-base font-semibold">
                  {person.subjectId ? (
                    <SubjectLink id={person.subjectId} labels={labels} fallback={person.displayName} />
                  ) : (
                    person.displayName
                  )}
                </TurnTitle>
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
                {generation && (
                  <NativeDisclosure
                    className="max-w-full text-muted-foreground wrap-anywhere open:order-last open:w-full"
                    label={generation.sourceModelName || m.conversation_generation()}
                  >
                    <p>
                      {generation.provenance === 'imported' ? m.conversation_imported() : m.conversation_declared()}
                    </p>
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

                {replyTo && jump(replyTo, m.conversation_reply())}
                {parentId &&
                  parentId !== replyTo &&
                  parentId !== messages[from + i - 1]?.id &&
                  jump(parentId, m.conversation_parent())}
                {createdAt && (
                  <time className={help} dateTime={createdAt}>
                    {new Date(createdAt).toLocaleString(locale)}
                  </time>
                )}
                <span
                  className={
                    'ms-auto rounded-md px-2 py-1 text-sm tabular-nums ' +
                    (id === target ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')
                  }
                >
                  #{from + i + 1}
                </span>
              </header>
              {!!message.addressedTo?.length && (
                <p className={help}>
                  {message.addressedTo.map((id) => '@' + speaker.get(id)!.displayName).join(' · ')}
                </p>
              )}
              <div id={'body-' + id} lang={conversation.language} className="min-w-0">
                <DocumentBody
                  document={body}
                  className="mx-0! w-full min-w-0 max-w-full overflow-x-auto [overflow-wrap:anywhere]"
                />
              </div>
              {!source && alternatives && alternatives.length > 1 && (
                <div className={row}>{alternatives.map((other) => jump(other, m.conversation_branch()))}</div>
              )}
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
              {source && (
                <TurnActions source={source} messageId={id}>
                  {alternatives && alternatives.length > 1 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="justify-self-start"
                      aria-haspopup="dialog"
                      onClick={(event) => compare({ id, trigger: event.currentTarget })}
                    >
                      <GitCompare aria-hidden="true" />
                      {m.conversation_compare()} ({alternatives.length})
                    </Button>
                  )}
                </TurnActions>
              )}
              {actions?.(message, from + i)}
            </article>
          );
        })}
      </div>
      {from + windowSize < messages.length && jump(messages[from + windowSize]!.id, m.conversation_next())}
    </section>
  );
}
