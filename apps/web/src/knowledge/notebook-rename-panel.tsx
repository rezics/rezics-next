import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import type { OrganizationBinding, OrganizationOperations } from './organization-read';
import { isKnowledgeId } from './private-knowledge';

export type NotebookRenameMetadata = Readonly<{
  notebookId: string;
  subjectId: string;
  title: string;
  metadataRevisionId: string;
}>;
export type NotebookRenameReadResult =
  | { state: 'ready'; metadata: NotebookRenameMetadata }
  | { state: 'not-found' | 'denied' | 'unavailable' | 'signed-out' | 'retired' };
export type NotebookRenameIntent = Readonly<{
  notebookId: string;
  title: string;
  expectedMetadataRevisionId: string;
  idempotencyKey: string;
  binding: OrganizationBinding;
}>;
export type NotebookRenameReceipt = Readonly<{ notebookId: string; metadataRevisionId: string }>;
export type NotebookRenameResult =
  | { state: 'acknowledged'; receipt: NotebookRenameReceipt }
  | {
      state: 'conflict' | 'uncertain' | 'rejected' | 'denied' | 'unavailable' | 'not-found' | 'signed-out' | 'retired';
    };

type Props = {
  notebookId: string;
  locale: string;
  read: (notebookId: string) => Promise<NotebookRenameReadResult>;
  prepare: OrganizationOperations['prepare'];
  rename: (intent: NotebookRenameIntent) => Promise<NotebookRenameResult>;
  current: () => boolean;
  subscribeRetirement?: ((retire: () => void) => () => void) | undefined;
  onRename?: ((title: string, receipt: NotebookRenameReceipt) => void) | undefined;
};

type Editing = {
  stage: 'editing';
  metadata: NotebookRenameMetadata;
  draft: string;
  issue?: 'rejected' | 'unavailable';
};
type PanelState =
  | { stage: 'closed' | 'retired' }
  | { stage: 'reading'; draft: string | null }
  | { stage: 'read-error'; draft: string | null; denied: boolean }
  | Editing
  | { stage: 'preparing'; metadata: NotebookRenameMetadata; draft: string }
  | { stage: 'review' | 'sending' | 'uncertain'; metadata: NotebookRenameMetadata; intent: NotebookRenameIntent }
  | { stage: 'conflict'; draft: string }
  | { stage: 'saved'; title: string };

const closed: PanelState = { stage: 'closed' };
const retired: PanelState = { stage: 'retired' };
const control = 'h-auto min-h-8 max-w-full whitespace-normal break-words leading-snug';

function validTitle(title: string) {
  return Boolean(title.trim()) && title.length <= 256 && !title.includes('\0');
}

export function KnowledgeNotebookRenamePanel(props: Props) {
  return <NotebookRenameVisit key={props.notebookId} {...props} />;
}

function NotebookRenameVisit({
  notebookId,
  locale,
  read,
  prepare,
  rename,
  current,
  subscribeRetirement,
  onRename,
}: Props) {
  const [state, setState] = useState<PanelState>(closed);
  const latest = useRef<PanelState>(closed);
  const lifetime = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const headingId = useId();
  const inputId = useId();
  const options = { locale: locale as never };

  function publish(next: PanelState) {
    latest.current = next;
    setState(next);
  }

  useLayoutEffect(() => {
    const retire = () => {
      if (current()) return;
      lifetime.current++;
      latest.current = retired;
      setState(retired);
    };
    const unsubscribe = subscribeRetirement?.(retire);
    retire();
    return () => {
      lifetime.current++;
      unsubscribe?.();
    };
  }, [current, subscribeRetirement]);

  useLayoutEffect(() => {
    if (state.stage === 'closed' && returnFocus.current) {
      returnFocus.current = false;
      opener.current?.focus();
    } else if (state.stage === 'editing') titleInput.current?.focus();
    else if (state.stage !== 'closed' && state.stage !== 'retired') heading.current?.focus();
  }, [state.stage]);

  function active(expected: PanelState, generation = lifetime.current) {
    return lifetime.current === generation && latest.current === expected && current();
  }

  async function load(draft: string | null) {
    if (!active(state)) return;
    const pending = { stage: 'reading', draft } as const;
    const generation = lifetime.current;
    publish(pending);
    let result: NotebookRenameReadResult;
    try {
      result = await read(notebookId);
    } catch {
      result = { state: 'unavailable' };
    }
    if (!active(pending, generation)) return;
    if (result.state === 'signed-out' || result.state === 'retired') return publish(retired);
    if (result.state === 'denied' || result.state === 'not-found')
      return publish({ stage: 'read-error', draft: null, denied: true });

    const metadata = result.state === 'ready' ? result.metadata : null;
    if (
      metadata?.notebookId !== notebookId ||
      !isKnowledgeId(metadata.subjectId) ||
      !isKnowledgeId(metadata.metadataRevisionId) ||
      typeof metadata.title !== 'string' ||
      !validTitle(metadata.title)
    )
      return publish({ stage: 'read-error', draft, denied: false });
    publish({ stage: 'editing', metadata, draft: draft ?? metadata.title });
  }

  async function review(editing: Editing) {
    if (!active(editing)) return;
    const { metadata, draft: title } = editing;
    if (!validTitle(title) || title === metadata.title) return;
    const pending = { stage: 'preparing', metadata, draft: title } as const;
    const generation = lifetime.current;
    publish(pending);
    let result: Awaited<ReturnType<Props['prepare']>>;
    try {
      result = await prepare();
    } catch {
      result = { state: 'unavailable' };
    }
    if (!active(pending, generation)) return;
    if (result.state === 'signed-out' || result.state === 'retired') return publish(retired);
    if (result.state !== 'ready') return publish({ ...editing, issue: 'unavailable' });
    const intent = Object.freeze({
      notebookId,
      title,
      expectedMetadataRevisionId: metadata.metadataRevisionId,
      idempotencyKey: crypto.randomUUID(),
      binding: Object.freeze({ ...result.binding }),
    });
    publish({ stage: 'review', metadata, intent });
  }

  async function submit(reviewed: Extract<PanelState, { intent: NotebookRenameIntent }>) {
    if (!active(reviewed)) return;
    const { metadata, intent } = reviewed;
    const pending = { stage: 'sending', metadata, intent } as const;
    const generation = lifetime.current;
    publish(pending);
    let result: NotebookRenameResult;
    try {
      result = await rename(intent);
    } catch {
      result = { state: 'uncertain' };
    }
    if (!active(pending, generation)) return;
    if (result.state === 'signed-out' || result.state === 'retired') return publish(retired);
    if (result.state === 'denied' || result.state === 'not-found')
      return publish({ stage: 'read-error', draft: null, denied: true });
    if (result.state === 'conflict') return publish({ stage: 'conflict', draft: intent.title });
    if (result.state === 'rejected')
      return publish({ stage: 'editing', metadata, draft: intent.title, issue: 'rejected' });
    if (
      result.state === 'acknowledged' &&
      result.receipt?.notebookId === intent.notebookId &&
      isKnowledgeId(result.receipt.metadataRevisionId) &&
      result.receipt.metadataRevisionId !== intent.expectedMetadataRevisionId
    ) {
      publish({ stage: 'saved', title: intent.title });
      onRename?.(intent.title, result.receipt);
      return;
    }
    publish({ stage: 'uncertain', metadata, intent });
  }

  function close() {
    if (!active(state)) return;
    returnFocus.current = true;
    publish(closed);
  }

  if (!current() || state.stage === 'retired') return null;
  if (state.stage === 'closed')
    return (
      <Button ref={opener} size="sm" variant="outline" className={control} onClick={() => void load(null)}>
        {m.knowledge_notebook_rename_open({}, options)}
      </Button>
    );

  const editing = state.stage === 'editing' ? state : null;
  const reviewing = 'intent' in state ? state : null;
  const canClose = state.stage !== 'sending' && state.stage !== 'uncertain';
  const draftLabel = m.knowledge_private_notebook_title({}, options);
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-4">
      <h2 id={headingId} ref={heading} tabIndex={-1} className="text-base font-semibold">
        {m.knowledge_notebook_rename_open({}, options)}
      </h2>
      {(state.stage === 'reading' || state.stage === 'preparing') && (
        <p role="status">{m.knowledge_navigation_preparing({}, options)}</p>
      )}
      {'metadata' in state && (
        <dl className="space-y-1 text-sm">
          <dt className="text-muted-foreground">{m.knowledge_notebook_rename_current_title({}, options)}</dt>
          <dd className="break-words">
            <bdi>{state.metadata.title}</bdi>
          </dd>
          {reviewing && (
            <>
              <dt className="text-muted-foreground">{draftLabel}</dt>
              <dd className="break-words">
                <bdi>{reviewing.intent.title}</bdi>
              </dd>
            </>
          )}
        </dl>
      )}
      {editing && (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void review(editing);
          }}
        >
          <div className="space-y-1">
            <label htmlFor={inputId} className="text-sm font-medium">
              {draftLabel}
            </label>
            <Input
              id={inputId}
              ref={titleInput}
              type="text"
              dir="auto"
              maxLength={256}
              required
              value={editing.draft}
              onChange={(event) => {
                if (active(editing))
                  publish({ stage: 'editing', metadata: editing.metadata, draft: event.currentTarget.value });
              }}
            />
          </div>
          {editing.issue && (
            <p role="alert">
              {editing.issue === 'rejected'
                ? m.knowledge_notebook_rename_rejected({}, options)
                : m.knowledge_navigation_unavailable({}, options)}
            </p>
          )}
          <Button
            type="submit"
            size="sm"
            className={control}
            disabled={!validTitle(editing.draft) || editing.draft === editing.metadata.title}
          >
            {m.knowledge_notebook_rename_review({}, options)}
          </Button>
        </form>
      )}
      {state.stage === 'read-error' && (
        <div className="space-y-3">
          <p role="alert">
            {state.denied
              ? m.knowledge_navigation_denied({}, options)
              : m.knowledge_navigation_unavailable({}, options)}
          </p>
          {!state.denied && (
            <Button size="sm" className={control} onClick={() => void load(state.draft)}>
              {m.knowledge_notebook_rename_refresh({}, options)}
            </Button>
          )}
        </div>
      )}
      {state.stage === 'conflict' && (
        <div className="space-y-3">
          <p role="alert">{m.knowledge_notebook_rename_conflict({}, options)}</p>
          <dl className="space-y-1 text-sm">
            <dt className="text-muted-foreground">{draftLabel}</dt>
            <dd className="break-words">
              <bdi>{state.draft}</bdi>
            </dd>
          </dl>
          <Button size="sm" className={control} onClick={() => void load(state.draft)}>
            {m.knowledge_notebook_rename_refresh({}, options)}
          </Button>
        </div>
      )}
      {state.stage === 'review' && reviewing && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className={control} onClick={() => void submit(reviewing)}>
            {m.knowledge_notebook_rename_save({}, options)}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className={control}
            onClick={() => {
              if (active(reviewing))
                publish({ stage: 'editing', metadata: reviewing.metadata, draft: reviewing.intent.title });
            }}
          >
            {m.action_cancel({}, options)}
          </Button>
        </div>
      )}
      {state.stage === 'sending' && <p role="status">{m.knowledge_notebook_rename_saving({}, options)}</p>}
      {state.stage === 'uncertain' && reviewing && (
        <div className="space-y-3">
          <p role="alert">{m.knowledge_lifecycle_uncertain({}, options)}</p>
          <Button size="sm" className={control} onClick={() => void submit(reviewing)}>
            {m.knowledge_notebook_rename_retry({}, options)}
          </Button>
        </div>
      )}
      {state.stage === 'saved' && (
        <p role="status" className="break-words">
          {m.knowledge_notebook_rename_saved({}, options)} <bdi>{state.title}</bdi>
        </p>
      )}
      {canClose && state.stage !== 'review' && (
        <Button size="sm" variant="ghost" className={control} onClick={close}>
          {state.stage === 'saved' ? m.exposure_close({}, options) : m.action_cancel({}, options)}
        </Button>
      )}
    </section>
  );
}
