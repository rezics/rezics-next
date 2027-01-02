import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import type { ConversationFormat } from '@rezics/conversation-export';
import { downloadConversation } from './download';
import { documentTextWithoutSpoilers } from '@rezics/document';
import {
  conversationSubjects,
  branchIds,
  type Conversation,
  type ConversationMessage,
} from '@rezics/document/conversation';
import { Menu } from '@rezics/ui/menu';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bot,
  ChevronDown,
  Download,
  GitCompare,
  Search,
  UserRound,
  Wrench,
} from 'lucide-react';
import { memo, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DocumentBody } from '../document-body';
import { passageLabel } from '../passage-label';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { usePageFind } from '../search/header-search/page-find';
import { PageHeading } from '../shell/page-heading';
import { TurnActions, type Source } from './turn-actions';
import { readingHref } from './addresses';
import { CompareAnswers, type ComparisonSelection } from './compare';
import type { ArchiveFocus } from './archive-occurrence';
import { focusArchivePassage } from './archive-passage';
import { citationRange } from './citation';
import { field, help, Loading, row, SubjectLink, textLink, useSubjectLabels } from './common';

type Reference = { id: string; hash: string };
type Actions = (message: ConversationMessage, index: number) => ReactNode;
const windowSize = 40;
// Each article is keyed by message. Its public revision is immutable, even when a focus
// refresh returns new objects. Recreating these paragraphs collapses the selected range.
const PublishedBody = memo(
  DocumentBody,
  (previous, next) => previous.visitKey === next.visitKey && previous.locale === next.locale,
);

// Registering the draft's page search updates the shell on mount. Retain
// selected text across that render while still refreshing on every edit.
const LocalBody = memo(DocumentBody);

function focusMessage(id: string) {
  const article = document.getElementById('message-' + id);
  article?.focus({ preventScroll: true });
  article?.scrollIntoView({ block: 'start' });
}

export function ExportConversation({
  conversation,
  privateCopy,
}: {
  conversation: Conversation;
  privateCopy?: boolean;
}) {
  const [format, setFormat] = useState<ConversationFormat>('json');
  const [invalid, setInvalid] = useState<Conversation>();
  function download() {
    try {
      downloadConversation(conversation, format);
      setInvalid(undefined);
    } catch {
      setInvalid(conversation);
    }
  }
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
      <Button type="button" variant="outline" onClick={download}>
        <Download aria-hidden="true" />
        {m.conversation_download()}
      </Button>
      {privateCopy && (
        <p className={help}>
          {m.conversation_count({ count: String(conversation.messages.length) })} · {m.conversation_txt_full()}
        </p>
      )}
      {invalid === conversation && <p role="alert">{m.conversation_invalid()}</p>}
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
  archiveMatch,
  author,
  selection,
}: {
  conversation: Conversation;
  source?: Source;
  actions?: Actions;
  heading?: boolean;
  archiveMatch?: ArchiveFocus | undefined;
  author?: { branch?: string | undefined; focus?: string | undefined; showInDraft: (id: string) => void };
  selection?: ComparisonSelection | undefined;
}) {
  const locale = getLocale();
  const { messages: all, participants } = conversation;
  const branch = author?.branch;
  const messages = useMemo(() => {
    if (!branch) return all;
    const history = new Set(branchIds(all, branch));
    return all.filter((message) => history.has(message.id));
  }, [all, branch]);
  // An author checking a path must see the same message numbers as in the full draft.
  const positions = useMemo(() => new Map(all.map((message, i) => [message.id, i])), [all]);
  const position = (index: number) => positions.get(messages[index]!.id)!;
  const labels = useSubjectLabels([...conversationSubjects(conversation).keys()], !!source);
  const subjectNames = identityPeers(
    conversation.subjectIds ?? [],
    (id) => id,
    (id) => [labels.get(id)],
  );
  const [query, setQuery] = useState('');
  const [hit, setHit] = useState(0);
  const [start, setStart] = useState(() => {
    const initial = author?.focus ?? archiveMatch?.id;
    const i = initial ? messages.findIndex((message) => message.id === initial) : 0;
    return Math.floor(Math.max(0, i) / windowSize) * windowSize;
  });
  const TurnTitle = source || author ? 'h2' : heading ? 'h4' : 'h3';
  const TurnBody = source ? PublishedBody : LocalBody;
  const [comparison, compare] = useState<{ id: string; answer: string | undefined; trigger: HTMLButtonElement }>();
  const [target, setTarget] = useState(author?.focus ?? '');
  const [reference, setReference] = useState<Reference | 'missing'>();
  const linked = reference === 'missing' ? undefined : reference;
  const unavailable = useRef<HTMLParagraphElement>(null);
  const [passage, setPassage] = useState<'checking' | 'unavailable' | 'ready'>('ready');
  const speaker = useMemo(() => new Map(participants.map((p) => [p.id, p])), [participants]);
  const indices = useMemo(
    () => (branch ? new Map(messages.map((message, i) => [message.id, i])) : positions),
    [branch, messages, positions],
  );
  const siblings = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const message of all)
      if (message.parentId) {
        const group = map.get(message.parentId) ?? [];
        group.push(message.id);
        map.set(message.parentId, group);
      }
    return map;
  }, [all]);
  const choices = comparison ? siblings.get(comparison.id) : undefined;
  function comparedTurn(id: string) {
    const index = positions.get(id)!;
    const message = all[index]!;
    return { message, speaker: speaker.get(message.participantId)!.displayName, number: index + 1 };
  }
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
  const prompts = messages.length > windowSize ? outline.filter(({ id }) => (siblings.get(id)?.length ?? 0) > 1) : [];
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
    enabled: !!(source || author) && messages.length > 1,
    query,
    onSubmit(text) {
      const first = find(text)[0];
      setQuery(text);
      setHit(first ? 0 : -1);
      if (first) go(first.id);
      else if (!linked) setTarget('');
    },
  });
  function focusTurn(id: string) {
    focusMessage(id);
    if (archiveMatch?.id !== id || !archiveMatch.passage) return;
    const body = document.getElementById('body-' + id);
    const index = indices.get(id);
    if (body && index !== undefined) focusArchivePassage(body, outline[index]!.body, archiveMatch.passage);
  }
  function go(id: string) {
    const index = indices.get(id);
    if (index === undefined) return;
    if (reference === 'missing') setReference(undefined);
    if (id === target) {
      focusTurn(id);
      return;
    }
    setStart(Math.floor(index / windowSize) * windowSize);
    setTarget(id);
  }
  // Renew the destination only on an address change. A focus refresh can supply fresh
  // message objects for the same publication while the reader is inspecting its parent.
  const locate = useEffectEvent(() => {
    const hash = window.location.hash;
    const id = /^#message-([\w-]{1,80})(?:\?|$)/.exec(hash)?.[1];
    if (id && indices.has(id)) {
      go(id);
      setReference({ id, hash });
    } else {
      setTarget('');
      setReference(hash.startsWith('#message-') ? 'missing' : undefined);
    }
  });
  useEffect(() => {
    if (!source) return;
    locate();
    window.addEventListener('hashchange', locate);
    return () => window.removeEventListener('hashchange', locate);
  }, [source?.id, source?.revisionId]);
  useLayoutEffect(() => {
    if (target) focusTurn(target);
    else if (reference === 'missing') {
      unavailable.current?.focus({ preventScroll: true });
      unavailable.current?.scrollIntoView({ block: 'center' });
    }
  }, [target, reference]);
  function jump(id: string, label: string) {
    const number = indices.get(id);
    if (number === undefined) return null;
    return (
      <Button key={id} variant="link" type="button" className="px-0 text-sm" onClick={() => go(id)}>
        {label} #{position(number) + 1}
      </Button>
    );
  }
  function changeHit(index: number) {
    const next = (index + matches.length) % matches.length;
    setHit(next);
    if (matches[next]) go(matches[next].id);
  }
  const quote = !comparison && linked?.id === target && linked.hash.includes('?') ? linked.hash : undefined;
  useLayoutEffect(() => {
    if (!quote) return;
    const body = document.getElementById('body-' + target);
    if (!body) return;
    setPassage('checking');
    let active = true;
    let selected: Range | undefined;
    void citationRange(body, quote)
      .catch(() => null)
      .then((range) => {
        if (!active || !body.isConnected || window.location.hash !== quote) return;
        const selection = body.ownerDocument.getSelection();
        if (!range || !selection) {
          setPassage('unavailable');
          return;
        }
        selection.removeAllRanges();
        selection.addRange(range);
        selected = range;
        setPassage('ready');
        const rect = range.getBoundingClientRect();
        window.scrollBy({ top: rect.top + (rect.height - window.innerHeight) / 2 });
      });
    return () => {
      active = false;
      const selection = body.ownerDocument.getSelection();
      if (selected && selection?.rangeCount && selection.getRangeAt(0) === selected) selection.removeAllRanges();
    };
  }, [quote, target]);
  const from = Math.min(start, Math.max(0, Math.floor((messages.length - 1) / windowSize) * windowSize));
  const origin = linked && indices.get(linked.id);
  const previous = messages[from - 1];
  const first = messages[from]!;
  return (
    <section className="grid min-w-0 gap-3">
      {comparison && choices && choices.length > 1 && (
        <CompareAnswers
          trigger={comparison.trigger}
          prompt={comparedTurn(comparison.id)}
          initial={comparison.answer}
          language={conversation.language}
          answers={choices.map(comparedTurn)}
          source={source}
          selection={selection}
          onClose={(id) => {
            compare(undefined);
            if (id && !indices.has(id)) author?.showInDraft(id);
            else if (id) go(id);
          }}
        />
      )}
      {reference === 'missing' && (
        <p role="alert" tabIndex={-1} ref={unavailable}>
          {m.knowledge_history_reference_unavailable()}
        </p>
      )}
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
      {(messages.length > 1 || archiveMatch) && (
        <div className="flex min-w-0 flex-wrap items-start gap-2">
          {archiveMatch && jump(archiveMatch.id, m.conversation_jump())}
          {messages.length > 1 && (
            <>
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
                  label: '#' + (position(index) + 1) + ' · ' + (model || speaker) + ' · ' + excerpt,
                  onSelect: () => go(id),
                }))}
              />
              {prompts.length > 0 && (
                <Menu
                  title={m.conversation_compare_prompts()}
                  closeOnNavigation
                  trigger={
                    <Button type="button" variant="outline">
                      <GitCompare aria-hidden />
                      {m.conversation_compare_prompts()}
                      <ChevronDown aria-hidden />
                    </Button>
                  }
                  entries={prompts.map(({ id, speaker, excerpt }) => ({
                    type: 'item',
                    label: '#' + (positions.get(id)! + 1) + ' · ' + speaker + ' · ' + excerpt,
                    onSelect: () => go(id),
                  }))}
                />
              )}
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
            </>
          )}
        </div>
      )}
      {previous &&
        !(first.id === linked?.id && first.parentId === previous.id) &&
        jump(previous.id, m.conversation_previous())}
      <div className="divide-y">
        {messages.slice(from, from + windowSize).map((message, i) => {
          const { id, body, generation, subjectIds, createdAt, activities, parentId, replyTo } = message;
          const person = speaker.get(message.participantId)!;
          const alternatives = siblings.get(id);
          const peers = parentId && siblings.get(parentId);
          const contextAnswer = branch ? messages[from + i + 1]?.id : linked?.id;
          const comparisonButton = (
            <>
              {alternatives && alternatives.length > 1 && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="justify-self-start"
                  aria-haspopup="dialog"
                  onClick={(event) =>
                    compare({
                      id,
                      answer: contextAnswer && alternatives.includes(contextAnswer) ? contextAnswer : undefined,
                      trigger: event.currentTarget,
                    })
                  }
                >
                  <GitCompare aria-hidden="true" />
                  {m.conversation_compare()} ({alternatives.length})
                </Button>
              )}
              {parentId && peers && peers.length > 1 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="justify-self-start"
                  aria-haspopup="dialog"
                  onClick={(event) => compare({ id: parentId, answer: id, trigger: event.currentTarget })}
                >
                  <GitCompare aria-hidden="true" />
                  {m.conversation_compare_others({ number: String(positions.get(parentId)! + 1) })}
                </Button>
              )}
            </>
          );
          const shared = linked?.id === id;
          const parent = shared && parentId ? indices.get(parentId) : undefined;
          const checking = shared && !!quote && passage === 'checking';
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
              aria-current={id === target ? 'location' : undefined}
              className="grid min-w-0 scroll-mt-24 gap-1 py-3 focus:outline-none focus-visible:[&>header]:bg-muted/60"
            >
              {id === target && !shared && linked && origin !== undefined && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mb-1 justify-self-start"
                  onClick={() => go(linked.id)}
                >
                  <ArrowLeft aria-hidden="true" />
                  {m.contribute_back()} · {m.conversation_message()} #{origin + 1}
                </Button>
              )}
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
                  <Menu
                    title={generation.sourceModelName || m.conversation_generation()}
                    trigger={
                      <Button
                        type="button"
                        variant="ghost"
                        className="ui-control-sm h-auto min-w-0 max-w-full gap-1 px-0 text-start font-normal whitespace-normal text-muted-foreground wrap-anywhere"
                      >
                        {generation.sourceModelName || m.conversation_generation()}
                        <ChevronDown aria-hidden className="size-4 shrink-0" />
                      </Button>
                    }
                    content={
                      <div className="space-y-2 text-sm wrap-anywhere">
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
                      </div>
                    }
                  />
                )}

                {replyTo && (!shared || replyTo !== parentId) && jump(replyTo, m.conversation_reply())}
                {!shared &&
                  parentId &&
                  parentId !== replyTo &&
                  (author || parentId !== messages[from + i - 1]?.id) &&
                  jump(parentId, m.conversation_parent())}
                {shared && (conversation.edited || conversation.excerpt) && (
                  <span className={help}>
                    {[conversation.edited && m.conversation_edited(), conversation.excerpt && m.conversation_excerpt()]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                )}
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
                  #{position(from + i) + 1}
                </span>
              </header>
              {parent !== undefined && parentId && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto min-h-10 min-w-0 flex-wrap justify-start gap-x-2 gap-y-0 rounded-none border-s-2 border-s-muted-foreground/50 px-3 py-1.5 text-start whitespace-normal"
                  onClick={() => go(parentId)}
                >
                  <span>
                    {m.conversation_parent()} #{parent + 1}
                    {replyTo === parentId && ' · ' + m.conversation_reply() + ' #' + (parent + 1)}
                  </span>
                  <bdi lang={conversation.language} className="min-w-0 font-normal text-muted-foreground wrap-anywhere">
                    {outline[parent]!.excerpt}
                  </bdi>
                </Button>
              )}
              {checking && <Loading />}
              {shared && quote && passage === 'unavailable' && <p role="alert">{m.quotation_unavailable()}</p>}
              {!!message.addressedTo?.length && (
                <p className={help}>
                  {message.addressedTo.map((id) => '@' + speaker.get(id)!.displayName).join(' · ')}
                </p>
              )}
              <div id={'body-' + id} lang={conversation.language} className="min-w-0">
                <TurnBody
                  document={body}
                  locale={locale}
                  {...(source && { visitKey: source.revisionId })}
                  className="mx-0! w-full min-w-0 max-w-full overflow-x-auto [overflow-wrap:anywhere]"
                />
              </div>
              {!source && comparisonButton}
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
                <TurnActions
                  key={id === target ? 'focused-' + (linked?.hash ?? '') : 'idle'}
                  source={source}
                  messageId={id}
                  checking={checking}
                >
                  {comparisonButton}
                </TurnActions>
              )}
              {actions?.(message, position(from + i))}
            </article>
          );
        })}
      </div>
      {from + windowSize < messages.length && jump(messages[from + windowSize]!.id, m.conversation_next())}
    </section>
  );
}
