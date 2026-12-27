import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Label } from '@rezics/ui/shadcn/label';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useContext, useEffect, useEffectEvent, useRef, useState } from 'react';
import { ArrowUpRight, Ban, BookOpen, Cpu, List, Plus, Send, Star, X } from 'lucide-react';
import { capturePage, confirmPage, readableTab, permissionFor, type Excerpt } from '../agent/page';
import { answer, canContinue, endpoint, localGrant, models, type Turn } from '../agent/ollama';
import { errorText, type Workspace } from './library';
import { Workflows } from './Workflows';
import { ReviewSources } from './ReviewSources';
import { saveSources } from './store';
import { nativeMessaging } from '../native';
import { Dialog } from './common';
import { GrantedSites } from './GrantedSites';
import { Answer, AnswerNote } from './Answer';
import { openNote, saveNote } from './note-library';
import { Drafts, type Source } from './ReaderDrafts';

function reference(tab?: chrome.tabs.Tab): Source {
  return tab?.id != null && tab.url && readableTab(tab) ? { id: tab.id, url: tab.url } : undefined;
}

const prompts = [
  ['Summarize', 'Summarize the key points of each source.'],
  ['Compare', 'Where do the sources agree or disagree? Cite each source by number.'],
  ['Extract actions', 'List the actions and deadlines explicitly stated in the sources.'],
  ['Check claims', 'Which claims in this text would benefit from more evidence, and why?'],
];

export function Reader({
  tabs,
  space,
  assistant = false,
  draft,
  source,
}: {
  tabs: chrome.tabs.Tab[];
  space: Workspace;
  source?: chrome.tabs.Tab;
  assistant?: boolean;
  draft?: string;
}) {
  const pages = tabs.filter(readableTab);
  const drafts = useContext(Drafts);
  const [previous, setPrevious] = useState(() => drafts?.get(space.id));
  const incoming = !!source || !!draft;
  const [questions, ask] = useState(() => (!incoming && previous ? previous.questions : [draft ?? prompts[0][1]]));
  const [selected, select] = useState<Source[]>(() =>
    !incoming && previous ? previous.selected : [reference(source)],
  );

  const changed =
    selected.length > 1 || !!selected[0] || questions.length > 1 || (!!questions[0] && questions[0] !== prompts[0][1]);
  useEffect(() => {
    if (changed) drafts?.set(space.id, { questions, selected });
    else drafts?.delete(space.id);
  }, [drafts, space.id, changed, questions, selected]);
  const firstQuestion = useRef<HTMLTextAreaElement>(null);
  const [names, list] = useState<string[]>([]);
  const [model, choose] = useState('');
  const previewTitle = useRef<HTMLHeadingElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const [excerpts, preview] = useState<Excerpt[]>();
  const [history, setHistory] = useState<Turn[]>([]);
  const [followUp, setFollowUp] = useState('');
  const [partial, setPartial] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reviewingNote, reviewNote] = useState(false);
  const [savedNote, setSavedNote] = useState<string>();
  const note = space.notes?.find((item) => item.id === savedNote);
  const approval = useRef<AbortController | undefined>(undefined);
  const [failure, fail] = useState('');
  const [busy, status] = useState('');
  const pending = useRef<AbortController | undefined>(undefined);
  // A tab ID alone survives navigation. Never silently retarget a saved question.
  const current = selected.map((item) => item && pages.find((tab) => tab.id === item.id && tab.url === item.url));
  // Keep the removal controls for a multi-page draft even when all its tabs become unavailable.
  const sourceRows = pages.length || selected.length > 1 ? current : [];
  const active = assistant ? pages.find((t) => t.active) : undefined;
  const canAdd = !current.includes(active) && (current.includes(undefined) || current.length < 4);
  const available = current.every(Boolean);
  const ready = available && questions.every((q) => q.trim());
  const reply = history.at(-1);
  const more = canContinue(history);

  function clearConversation() {
    setHistory([]);
    reviewNote(false);
    setSavedNote(undefined);
    setFollowUp('');
    setPartial('');
  }

  function edit(steps: string[]) {
    ask(steps);
    clearConversation();
  }

  function sources(next: Source[]) {
    reset();
    select(next);
  }

  function replaceDraft(restore = false) {
    sources(restore && previous ? previous.selected : [undefined]);
    ask(restore && previous ? previous.questions : ['']);
    setPrevious(undefined);
    requestAnimationFrame(() => firstQuestion.current?.focus());
  }

  function reset(message = '') {
    approval.current?.abort();
    setSaving(false);
    setSaved(false);
    pending.current?.abort();
    pending.current = undefined;
    preview(undefined);
    clearConversation();
    status('');
    fail(message);
  }

  useEffect(() => {
    function hidden() {
      if (assistant && document.hidden) reset();
    }
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      pending.current?.abort();
    };
  }, [assistant]);
  const revoke = useEffectEvent(({ origins }: chrome.permissions.Permissions) => {
    if (origins?.includes(localGrant)) {
      list([]);
      choose('');
    }
    if (origins?.length && (excerpts || pending.current)) reset('Access changed. Review the page again.');
  });
  useEffect(() => {
    const removed = (permissions: chrome.permissions.Permissions) => revoke(permissions);
    chrome.permissions.onRemoved.addListener(removed);
    return () => chrome.permissions.onRemoved.removeListener(removed);
  }, []);
  useEffect(() => {
    // A source can move to another workspace without navigating or closing.
    if (!available && excerpts) reset('Choose a loaded page in this workspace.');
  }, [available, excerpts]);
  useEffect(() => {
    if (!excerpts) return;
    previewTitle.current?.focus();
    const controller = new AbortController();
    approval.current = controller;
    const includes = (id: number) => excerpts.some((e) => e.tabId === id);
    const changed = (id: number, change: chrome.tabs.OnUpdatedInfo) => {
      if (includes(id) && (change.status === 'loading' || change.url || change.discarded))
        reset('The page changed. Review it again.');
    };
    const closed = (id: number) => {
      if (includes(id)) reset('The selected page closed.');
    };
    const timer = setTimeout(() => reset('Review expired. Select the page again.'), 300000);
    chrome.tabs.onUpdated.addListener(changed);
    chrome.tabs.onRemoved.addListener(closed);
    chrome.tabs.onDetached.addListener(closed);
    return () => {
      controller.abort();
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(changed);
      chrome.tabs.onRemoved.removeListener(closed);
      chrome.tabs.onDetached.removeListener(closed);
    };
  }, [excerpts]);

  async function run(label: string, action: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    status(label);
    fail('');
    try {
      await action(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) fail(errorText(error));
    } finally {
      if (pending.current === controller) {
        pending.current = undefined;
        status('');
      }
    }
  }

  // Android can show a permission prompt without the host list during startup.
  // The gesture that opens the native prompt must come from this exact review.
  const [access, setAccess] = useState<{ origins: string[]; request: () => Promise<void>; cancel: () => void }>();
  async function permission(origins: string[], signal: AbortSignal) {
    if (nativeMessaging()) return chrome.permissions.request({ origins });
    const allowed = await Promise.all(origins.map((origin) => chrome.permissions.contains({ origins: [origin] })));
    signal.throwIfAborted();
    const missing = origins.filter((_, i) => !allowed[i]);
    if (!missing.length) return true;
    return new Promise<boolean>((resolve, reject) => {
      const close = () => {
        signal.removeEventListener('abort', cancel);
        setAccess(undefined);
      };
      const cancel = () => {
        close();
        if (pending.current?.signal === signal) pending.current.abort();
        resolve(false);
      };
      signal.addEventListener('abort', cancel, { once: true });
      setAccess({
        origins: missing,
        cancel,
        request: async () => {
          if (document.hidden || signal.aborted) return cancel();
          try {
            resolve(await chrome.permissions.request({ origins: missing }));
          } catch (error) {
            reject(error);
          } finally {
            close();
          }
        },
      });
    });
  }

  function load() {
    void run('Looking for models…', async (signal) => {
      if (!(await permission([localGrant], signal))) throw new Error('Local model access declined.');
      signal.throwIfAborted();
      const found = await models(signal);
      signal.throwIfAborted();
      list(found);
      clearConversation();
      choose(found[0]);
    });
  }

  function review() {
    if (!ready || document.hidden) return;
    const inputs = current.map((t) => ({ tabId: t!.id!, url: t!.url! }));
    const origins = [...new Set(inputs.map((t) => permissionFor(new URL(t.url).origin)))];
    void run('Preparing sources…', async (signal) => {
      if (!(await permission(origins, signal))) throw new Error('Site access declined.');
      signal.throwIfAborted();
      const copies = await Promise.all(inputs.map((t) => capturePage(t.tabId, t.url)));
      signal.throwIfAborted();
      const limit = Math.floor(24000 / copies.length);
      preview(copies.map((copy) => ({ ...copy, text: copy.text.slice(0, limit) })));
    });
  }

  function send() {
    if (!excerpts || !ready || !model || document.hidden || !more || (reply && !followUp.trim())) return;
    const next = reply ? [followUp.trim()] : questions.map((q) => q.trim());
    void run('Waiting for ' + model + '…', async (signal) => {
      try {
        await Promise.all(excerpts.map(confirmPage));
      } catch (error) {
        if (!signal.aborted) reset(errorText(error));
        return;
      }
      signal.throwIfAborted();
      try {
        const text = await answer(
          model,
          next,
          excerpts.map((e) => e.text),
          history,
          signal,
          setPartial,
        );
        signal.throwIfAborted();
        setSavedNote(undefined);
        setHistory([...history, { questions: next, answer: text }]);
        setFollowUp('');
      } finally {
        if (!signal.aborted) setPartial('');
      }
    });
  }

  return (
    <section className="reader">
      <div className="section-head">
        <h2>Ask about your tabs</h2>
        <GrantedSites />
      </div>
      {incoming && previous && (
        <div className="actions mb-3">
          <p>
            This replaces your previous draft in <bdi>{space.name}</bdi>.
          </p>
          <Button variant="outline" className="ui-control" disabled={!!busy} onClick={() => replaceDraft(true)}>
            Restore previous draft
          </Button>
          <Button
            variant="ghost"
            className="ui-control"
            onClick={() => {
              setPrevious(undefined);
            }}
          >
            Dismiss
          </Button>
        </div>
      )}
      {active && (
        <Button
          variant="secondary"
          className="current-source ui-control"
          disabled={!!busy || !canAdd}
          onClick={() => {
            const blank = current.indexOf(undefined);
            sources(
              blank < 0
                ? [...selected, reference(active)]
                : selected.map((item, i) => (i === blank ? reference(active) : item)),
            );
          }}
        >
          <Plus />
          <span>
            {current.includes(active) ? 'Selected' : 'Add current tab'}
            <bdi>{active.url}</bdi>
          </span>
        </Button>
      )}
      <form
        className="task"
        onSubmit={(event) => {
          event.preventDefault();
          if (event.nativeEvent.isTrusted && ready && !busy) excerpts ? send() : review();
        }}
      >
        {!!names.length && (
          <ChoiceField
            label="Model"
            disabled={!!busy}
            value={model}
            items={names.map((value) => ({ value, label: value }))}
            onValueChange={(value) => {
              choose(value);
              clearConversation();
            }}
          />
        )}
        {!pages.length && (
          <div role="status" className="grid gap-1 wrap-anywhere">
            <h3>{selected.some(Boolean) ? 'Your selection is unavailable' : 'Choose a reading page'}</h3>
            <p>
              Open a public HTTPS page in another tab in this window’s <bdi>{space.name}</bdi> workspace. Choose an
              address without <code>?</code> or <code>#</code>. After the page loads, return to{' '}
              {assistant ? 'Ask REZICS' : 'Agents'} and select the tab.
            </p>
          </div>
        )}
        {sourceRows.map((tab, index) => (
          <div key={index} className="reader-row">
            <ChoiceField
              label={'Open page ' + (index + 1)}
              value={String(tab?.id ?? '')}
              disabled={!!busy || !pages.length}
              items={[
                { value: '', label: pages.length ? 'Choose an HTTPS tab' : 'No available tabs' },
                ...pages.map((page) => ({
                  value: String(page.id),
                  label: page.url,
                  disabled: page !== tab && current.includes(page),
                })),
              ]}
              onValueChange={(id) => {
                const page = pages.find((page) => String(page.id) === id);
                sources(selected.map((item, i) => (i === index ? reference(page) : item)));
              }}
            />
            {tab && (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="ui-touch-target"
                aria-label={'View page ' + (index + 1)}
                onClick={() => void chrome.tabs.update(tab.id!, { active: true })}
              >
                <ArrowUpRight />
              </Button>
            )}
            {current.length > 1 && (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="ui-touch-target"
                aria-label={'Remove page ' + (index + 1)}
                disabled={!!busy}
                onClick={() => sources(selected.filter((_, i) => i !== index))}
              >
                <X />
              </Button>
            )}
            {!tab && selected[index] && !!pages.length && (
              <p className="w-full" role="status">
                This page is no longer available here. Choose a loaded tab.
              </p>
            )}
            {tab && (
              <code>
                <bdi>{tab.url}</bdi>
              </code>
            )}
          </div>
        ))}
        {selected.length < 4 && selected.length < pages.length && (
          <div className="actions">
            <Button
              variant="outline"
              className="ui-control"
              type="button"
              disabled={!!busy || !available}
              onClick={() => sources([...selected, undefined])}
            >
              <Plus />
              Add page
            </Button>
          </div>
        )}
        {questions.map((q, index) => (
          <div key={index} className="reader-row">
            <Label className="grid min-w-0 gap-2 leading-snug">
              Question {index + 1}
              <Textarea
                rows={2}
                ref={index === 0 ? firstQuestion : undefined}
                autoComplete="off"
                placeholder="What would you like to know?"
                value={q}
                required
                maxLength={2000}
                disabled={!!busy}
                autoFocus={draft === '' && index === 0}
                onChange={(event) => edit(questions.map((old, i) => (i === index ? event.target.value : old)))}
              />
            </Label>
            {questions.length > 1 && (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="ui-touch-target"
                aria-label={'Remove question ' + (index + 1)}
                disabled={!!busy}
                onClick={() => edit(questions.filter((_, i) => i !== index))}
              >
                <X />
              </Button>
            )}
          </div>
        ))}
        <div className="actions">
          {questions.length < 6 && (
            <Button
              variant="outline"
              className="ui-control"
              type="button"
              disabled={!!busy || !questions.at(-1)?.trim()}
              onClick={() => edit([...questions, ''])}
            >
              <Plus />
              Add question
            </Button>
          )}
          <Menu
            title="Question templates"
            entries={prompts.map(([label, prompt]) => ({
              type: 'item',
              label,
              current: questions.at(-1) === prompt,
              disabled: !!busy,
              onSelect: () => edit([...questions.slice(0, -1), prompt]),
            }))}
            trigger={
              <Button type="button" variant="ghost" className="ui-control" disabled={!!busy}>
                <List />
                Templates
              </Button>
            }
          />
          {changed && (
            <Button
              type="button"
              variant="ghost"
              className="ui-control"
              disabled={!!busy}
              onClick={() => replaceDraft()}
            >
              Clear draft
            </Button>
          )}
        </div>
        {excerpts && !reply && (
          <div>
            <div className="section-head">
              <h3 tabIndex={-1} ref={previewTitle}>
                Review {excerpts.length === 1 ? 'excerpt' : 'excerpts'}
              </h3>
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={!!busy}
                onClick={() => {
                  reset();
                  requestAnimationFrame(() => submit.current?.focus());
                }}
              >
                Cancel preview
              </Button>
            </div>
            <p>
              Sending includes all questions and numbered excerpts. The addresses below are labels only. Check for
              private details. The service may keep a copy.
            </p>
            {excerpts.map((e, i) => (
              <div className="source-preview" key={e.documentId}>
                <code>
                  [{i + 1}] <bdi dir="ltr">{e.url}</bdi>
                </code>
                <pre className="agent-excerpt" dir="auto">
                  {e.text}
                </pre>
              </div>
            ))}
          </div>
        )}
        {excerpts && reply && (
          <>
            <Answer
              history={history}
              model={model}
              sources={excerpts}
              busy={!!busy}
              saved={!!note}
              onNote={() => {
                if (note) void openNote(space.id, note.id).catch((error) => fail(errorText(error)));
                else reviewNote(true);
              }}
            />
            {more ? (
              <>
                <Label className="grid min-w-0 gap-2 leading-snug">
                  Follow-up question
                  <Textarea
                    rows={2}
                    maxLength={2000}
                    required
                    disabled={!!busy}
                    autoComplete="off"
                    value={followUp}
                    onChange={(event) => setFollowUp(event.target.value)}
                  />
                </Label>
                <p>
                  Sending again includes the same excerpts and all questions and answers above. Edit the original
                  questions to start over.
                </p>
              </>
            ) : (
              <p>Conversation limit reached. Clear to start again.</p>
            )}
          </>
        )}
        <p>
          Site access covers all ports until revoked. You can preview text without a model. Use a trusted Ollama service
          at <code>{endpoint}</code>. Disable its cloud features for offline answers.
        </p>
        {failure && <div role="alert">{failure}</div>}
        {busy && <div role="status">{busy}</div>}
        <div className="actions">
          {(!excerpts || model) && more && (
            <Button
              ref={submit}
              type="submit"
              className="ui-control h-auto max-w-full min-w-0 whitespace-normal"
              disabled={!ready || !!busy || (!!reply && !followUp.trim())}
            >
              {excerpts ? (
                <>
                  <Send />
                  <span className="min-w-0 wrap-anywhere">
                    {reply ? 'Send follow-up to ' : 'Send to '}
                    <bdi>{model}</bdi>
                  </span>
                </>
              ) : (
                <>
                  <BookOpen />
                  Preview text
                </>
              )}
            </Button>
          )}
          <Button
            type="button"
            variant={excerpts && !model ? 'default' : 'outline'}
            className="ui-control"
            disabled={!!busy}
            onClick={load}
          >
            <Cpu />
            {names.length ? 'Refresh models' : 'Find models'}
          </Button>
          {excerpts && (
            <Button
              variant="outline"
              className="ui-control"
              type="button"
              disabled={!!busy}
              onClick={() => setSaving(true)}
            >
              <Star />
              Save sources
            </Button>
          )}
          {(busy || reply) && (
            <Button variant="destructive" className="ui-control" type="button" onClick={() => reset()}>
              <Ban />
              {busy ? 'Stop' : 'Clear answer'}
            </Button>
          )}
        </div>
        {saved && <div role="status">Links saved. Open the workspace switcher to find them.</div>}
        {partial && (
          <pre className="agent-excerpt" dir="auto" aria-busy="true">
            {partial}
          </pre>
        )}
      </form>
      {reviewingNote && reply && excerpts && (
        <AnswerNote
          space={space}
          text={reply.answer}
          urls={excerpts.map((excerpt) => excerpt.url)}
          close={() => reviewNote(false)}
          save={async (name, body, sources) => {
            const signal = approval.current?.signal;
            if (!signal) throw new Error('Review the answer again.');
            const id = await saveNote(
              space.id,
              { name, body, references: sources.map((source) => source.id) },
              undefined,
              { sources, signal },
            );
            if (!signal.aborted) setSavedNote(id);
          }}
        />
      )}
      {access && (
        <Dialog title="Review site access" close={access.cancel} save={access.request} label="Continue">
          <p>
            {access.origins.includes(localGrant)
              ? 'Find models on this device. This only requests the model list.'
              : 'Read the selected pages for a local preview. Sending the text requires another choice.'}
          </p>
          <ul>
            {access.origins.map((origin) => (
              <li key={origin}>
                <bdi dir="ltr" className="wrap-anywhere font-semibold">
                  {new URL(origin).origin}
                </bdi>
              </li>
            ))}
          </ul>
          <p>
            Workspace access covers all ports on these hosts until revoked in Site access. If the browser prompt omits a
            host or shows an unexpected one, choose Deny.
          </p>
        </Dialog>
      )}
      {changed && (
        <p className="mt-3 text-xs">
          Only this {assistant ? 'reader' : 'tab'} keeps your draft for <bdi>{space.name}</bdi>. Leaving clears previews
          and answers.
        </p>
      )}
      <Workflows
        space={space}
        questions={questions}
        busy={!!busy}
        load={(steps) => {
          sources([undefined]);
          edit(steps);
        }}
      />
      {saving && excerpts && !busy && (
        <ReviewSources
          urls={[...new Set(excerpts.map((e) => e.url))]}
          close={() => setSaving(false)}
          save={async (name, links) => {
            const signal = approval.current?.signal;
            if (!signal) throw new Error('Review the sources again.');
            await saveSources(name, links, () => signal.throwIfAborted());
            if (!signal.aborted) setSaved(true);
          }}
        />
      )}
    </section>
  );
}
