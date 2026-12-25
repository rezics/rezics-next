import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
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
import { Answer } from './Answer';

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
  const [questions, ask] = useState([draft ?? prompts[0][1]]);
  const pages = tabs.filter(readableTab);
  const [selected, select] = useState(() => {
    const requested = source && pages.find((tab) => tab.id === source.id && tab.url === source.url);
    return [requested ? String(requested.id) : ''];
  });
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
  const approval = useRef<AbortController | undefined>(undefined);
  const [failure, fail] = useState('');
  const [busy, status] = useState('');
  const pending = useRef<AbortController | undefined>(undefined);
  const current = selected.map((id) => pages.find((t) => String(t.id) === id));
  const active = assistant ? pages.find((t) => t.active) : undefined;
  const canAdd = !selected.includes(String(active?.id)) && (selected.includes('') || selected.length < 4);
  const ready = current.every((t) => t?.url && t.id != null) && questions.every((q) => q.trim());
  const reply = history.at(-1);
  const more = canContinue(history);

  function clearConversation() {
    setHistory([]);
    setFollowUp('');
    setPartial('');
  }

  function edit(steps: string[]) {
    ask(steps);
    clearConversation();
  }

  function sources(ids: string[]) {
    reset();
    select(ids);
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
      {active && (
        <Button
          variant="secondary"
          className="current-source ui-control"
          disabled={!!busy || !canAdd}
          onClick={() => {
            const id = String(active.id);
            sources(selected.includes('') ? selected.map((value) => value || id) : [...selected, id]);
          }}
        >
          <Plus />
          <span>
            {selected.includes(String(active.id)) ? 'Selected' : 'Add current tab'}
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
          <Label className="grid min-w-0 gap-2 leading-snug">
            Model
            <NativeSelect
              className="w-full min-w-0"
              disabled={!!busy}
              value={model}
              onChange={(e) => {
                choose(e.target.value);
                clearConversation();
              }}
            >
              {names.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </NativeSelect>
          </Label>
        )}
        {current.map((tab, index) => (
          <div key={index} className="reader-row">
            <Label className="grid min-w-0 gap-2 leading-snug">
              Open page {index + 1}
              <NativeSelect
                className="w-full min-w-0"
                value={tab ? selected[index] : ''}
                disabled={!!busy}
                onChange={(event) => sources(selected.map((id, i) => (i === index ? event.target.value : id)))}
              >
                <option value="">{pages.length ? 'Choose an HTTPS tab' : 'Open a public HTTPS page first'}</option>
                {pages.map((t) => (
                  <option key={t.id} value={t.id} disabled={t !== tab && selected.includes(String(t.id))}>
                    {t.url}
                  </option>
                ))}
              </NativeSelect>
            </Label>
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
              disabled={!!busy || !current.every(Boolean)}
              onClick={() => sources([...selected, ''])}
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
            <Answer history={history} model={model} sources={excerpts} />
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
          Site access covers all ports until revoked. Use a trusted Ollama service at <code>{endpoint}</code>. Disable
          cloud features there for offline use.
        </p>
        {failure && <div role="alert">{failure}</div>}
        {busy && <div role="status">{busy}</div>}
        <div className="actions">
          {(!excerpts || model) && more && (
            <Button
              ref={submit}
              type="submit"
              className="ui-control"
              disabled={!ready || !!busy || (!!reply && !followUp.trim())}
            >
              {excerpts ? (
                <>
                  <Send />
                  {reply ? 'Send follow-up to ' : 'Send to '}
                  {model}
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
              {busy ? 'Stop' : 'Clear'}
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
      <Workflows
        space={space}
        questions={questions}
        busy={!!busy}
        load={(steps) => {
          sources(['']);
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
