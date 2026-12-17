import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import {
  parseReferenceTarget,
  referenceBlocks,
  referenceIssues,
  referenceLabel,
  referenceLimit,
  referenceRoles,
  removeReference,
  repairReference,
  writeReference,
  type KnowledgeReference,
  type ReferenceDraft,
} from './reference-model';
import { LocalReferencePicker, type LocalReferenceSource } from './reference-local';
import { inspectPastedReference, referenceAddressLimit } from './reference-paste';
import { referenceCopy } from './reference-copy';
import {
  ConversationTurnPreview,
  KnowledgeReferenceList,
  ReferenceIdentity,
  referenceControl,
  referenceInput,
} from './reference-view';
import type { ReferenceInspector, ReferenceInspection } from './reference-read';

type Entry = {
  id: string;
  role: KnowledgeReference['role'];
  kind: 'subject' | 'document' | 'revision' | 'conversation' | 'unavailable';
  conversationId: string;
  messageId: string;
  subjectId: string;
  documentId: string;
  revisionId: string;
  sha256: string;
  blockId: string;
  sourceBlockId: string;
  label: string;
};
function entry(reference: KnowledgeReference, draft: ReferenceDraft): Entry {
  const target = reference.target;
  return {
    id: reference.id,
    role: reference.role,
    kind: target?.kind ?? 'unavailable',
    subjectId: target?.kind === 'subject' ? target.subjectId : '',
    documentId: target?.kind === 'document' || target?.kind === 'revision' ? target.documentId : '',
    conversationId: target?.kind === 'conversation' ? target.conversationId : '',
    messageId: target?.kind === 'conversation' ? target.messageId : '',
    revisionId: target?.kind === 'revision' || target?.kind === 'conversation' ? target.revisionId : '',
    sha256: target?.kind === 'revision' ? target.sha256 : '',
    blockId: target?.kind === 'revision' ? (target.blockId ?? '') : '',
    sourceBlockId: reference.sourceBlockId ?? '',
    label: referenceLabel(draft.body, reference.id),
  };
}

/** Knowledge's manifest and opaque component need a domain editor; shadcn supplies its controls. */
export function KnowledgeReferenceAuthoring({
  draft,
  locale,
  disabled,
  onChange,
  inspect,
  localSource,
  onEditingChange,
}: {
  draft: ReferenceDraft;
  locale: string;
  disabled: boolean;
  onChange: (draft: ReferenceDraft) => void;
  inspect?: ReferenceInspector | undefined;
  localSource?: LocalReferenceSource | undefined;
  onEditingChange: (editing: boolean) => void;
}) {
  const copy = referenceCopy(locale);
  const heading = useId();
  const fields = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const entryInputRef = useRef<HTMLInputElement>(null);
  const entryKindRef = useRef<HTMLButtonElement>(null);
  const sourceBlockRef = useRef<HTMLButtonElement>(null);
  const entryLegendRef = useRef<HTMLLegendElement>(null);
  const repairHeadingRef = useRef<HTMLHeadingElement>(null);
  const editActions = useRef(new Map<string, HTMLButtonElement>());
  const originAction = useRef<HTMLElement | null>(null);
  const pendingFocus = useRef<{ token: number; frame: number } | null>(null);
  const focusToken = useRef(0);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const [editing, setEditing] = useState<Entry | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [choosingLocal, setChoosingLocal] = useState(false);
  const [address, setAddress] = useState('');
  const [pasteState, setPasteState] = useState<'idle' | 'loading' | 'invalid' | 'unavailable' | 'ready'>('idle');
  const [turnPreview, setTurnPreview] = useState<Extract<ReferenceInspection, { state: 'turn' }> | null>(null);
  const pasteSequence = useRef(0);
  const canInspect = !!inspect;
  useLayoutEffect(() => {
    if (!canInspect) setAddress('');
    setPasteState('idle');
    setTurnPreview(null);
    return () => {
      pasteSequence.current++;
    };
  }, [locale, disabled, canInspect]);
  const issues = referenceIssues(draft);
  const blocks = referenceBlocks(draft.body);
  const cancelFocusRequest = useCallback(() => {
    if (pendingFocus.current) cancelAnimationFrame(pendingFocus.current.frame);
    pendingFocus.current = null;
    focusToken.current++;
  }, []);
  function focusable(target: HTMLElement | null): target is HTMLElement {
    return (
      !!target?.isConnected &&
      target.getClientRects().length > 0 &&
      !target.hasAttribute('hidden') &&
      target.getAttribute('aria-disabled') !== 'true' &&
      !target.matches(':disabled')
    );
  }
  function requestFocus(resolve: () => HTMLElement | null) {
    cancelFocusRequest();
    if (disabledRef.current) return;
    const token = ++focusToken.current;
    const frame = requestAnimationFrame(() => {
      if (pendingFocus.current?.token !== token) return;
      pendingFocus.current = null;
      const target = resolve();
      if (!disabledRef.current && focusable(target)) target.focus();
    });
    pendingFocus.current = { token, frame };
  }
  useEffect(() => {
    const onWindowBlur = () => cancelFocusRequest();
    const onPointerDown = () => cancelFocusRequest();
    const onKeyDown = () => cancelFocusRequest();
    const onFocusIn = (event: FocusEvent) => {
      if (event.target !== document.body && event.target !== document.documentElement) cancelFocusRequest();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') cancelFocusRequest();
    };
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      cancelFocusRequest();
    };
  }, [cancelFocusRequest]);
  useEffect(() => {
    if (disabled) cancelFocusRequest();
  }, [cancelFocusRequest, disabled]);
  function orientEntry() {
    requestFocus(() => entryInputRef.current ?? entryKindRef.current ?? entryLegendRef.current);
  }
  function returnFocusTarget(origin: HTMLElement | null) {
    if (focusable(origin)) return origin;
    const add = addRef.current;
    if (focusable(add)) return add;
    return headingRef.current;
  }
  function changeAddress(value: string) {
    pasteSequence.current++;
    setAddress(value);
    setPasteState('idle');
    setTurnPreview(null);
  }
  async function fillTarget() {
    if (
      !inspect ||
      disabled ||
      (editing?.kind !== 'revision' && editing?.kind !== 'conversation') ||
      pasteState === 'loading'
    )
      return;
    const ticket = ++pasteSequence.current;
    setPasteState('loading');
    const result = await inspectPastedReference(address, window.location.origin, locale, inspect, editing.kind);
    if (ticket !== pasteSequence.current || disabledRef.current) return;
    setPasteState(result.state);
    if (result.state !== 'ready') return;
    const { target } = result;
    if ('turn' in result) setTurnPreview(result.turn ?? null);
    setEditing((current) =>
      current?.id === editing.id && current.kind === target.kind
        ? { ...current, ...target, blockId: target.kind === 'revision' ? (target.blockId ?? '') : '' }
        : current,
    );
    setAddress('');
    setInvalid(false);
  }
  function finishEntry(event: MouseEvent<HTMLButtonElement>) {
    const origin = originAction.current;
    originAction.current = null;
    changeAddress('');
    setEditing(null);
    onEditingChange(false);
    setInvalid(false);
    if (event.detail === 0) requestFocus(() => returnFocusTarget(origin));
    else cancelFocusRequest();
  }
  function beginAdd(event: MouseEvent<HTMLButtonElement>) {
    originAction.current = event.currentTarget;
    onEditingChange(true);
    setInvalid(false);
    setEditing({ ...entry({ id: crypto.randomUUID(), role: 'cites', target: null }, draft), kind: 'subject' });
    if (event.detail === 0) orientEntry();
    else cancelFocusRequest();
  }
  function beginEdit(event: MouseEvent<HTMLButtonElement>, reference: KnowledgeReference) {
    originAction.current = event.currentTarget;
    onEditingChange(true);
    setInvalid(false);
    setEditing(entry(reference, draft));
    if (event.detail === 0) orientEntry();
    else cancelFocusRequest();
  }
  function field(name: keyof Entry, title: string, maxLength = 256) {
    return (
      <label className="block min-w-0 space-y-2" htmlFor={`${fields}-${name}`}>
        <span className="block text-sm font-medium">{title}</span>
        <Input
          id={`${fields}-${name}`}
          ref={name === 'subjectId' || name === 'documentId' || name === 'conversationId' ? entryInputRef : undefined}
          className={referenceInput}
          value={editing![name]}
          maxLength={maxLength}
          autoComplete="off"
          disabled={disabled || (choosingLocal && name !== 'label')}
          onChange={(event) => {
            setInvalid(false);
            if (name !== 'label') changeAddress('');
            setEditing({ ...editing!, [name]: event.currentTarget.value });
          }}
        />
      </label>
    );
  }
  function select(
    name: 'kind' | 'role' | 'sourceBlockId',
    title: string,
    options: readonly { value: string; label: string }[],
  ) {
    const selected = editing![name];
    return (
      <Field className="min-w-0">
        <FieldLabel htmlFor={`${fields}-${name}`}>{title}</FieldLabel>
        <SharedSelect.Select
          value={selected === '' ? null : selected}
          items={options.map((option) => ({ value: option.value === '' ? null : option.value, label: option.label }))}
          disabled={disabled}
          onValueChange={(value) => {
            setInvalid(false);
            if (name === 'kind') changeAddress('');
            const changedIdentity = name === 'kind' && (value === 'conversation' || editing!.kind === 'conversation');
            setEditing({
              ...editing!,
              ...(changedIdentity ? { revisionId: '', conversationId: '', messageId: '' } : {}),
              [name]: value ?? '',
            });
          }}
        >
          <SharedSelect.SelectTrigger
            id={`${fields}-${name}`}
            className="w-full max-w-full"
            ref={name === 'kind' ? entryKindRef : name === 'sourceBlockId' ? sourceBlockRef : undefined}
          >
            <SharedSelect.SelectValue />
          </SharedSelect.SelectTrigger>
          <SharedSelect.SelectContent>
            <SharedSelect.SelectGroup>
              {options.map((option) => (
                <SharedSelect.SelectItem key={option.value || 'none'} value={option.value === '' ? null : option.value}>
                  {option.label}
                </SharedSelect.SelectItem>
              ))}
            </SharedSelect.SelectGroup>
          </SharedSelect.SelectContent>
        </SharedSelect.Select>
      </Field>
    );
  }
  function apply(event: MouseEvent<HTMLButtonElement>) {
    if (!editing || address || choosingLocal) return;
    const e = editing;
    const target = parseReferenceTarget(
      e.kind === 'unavailable'
        ? null
        : e.kind === 'subject'
          ? { kind: e.kind, subjectId: e.subjectId }
          : e.kind === 'conversation'
            ? { kind: e.kind, conversationId: e.conversationId, revisionId: e.revisionId, messageId: e.messageId }
            : e.kind === 'document'
              ? { kind: e.kind, documentId: e.documentId }
              : {
                  kind: e.kind,
                  documentId: e.documentId,
                  revisionId: e.revisionId,
                  sha256: e.sha256,
                  ...(e.blockId ? { blockId: e.blockId } : {}),
                },
    );
    if (target === undefined) {
      setInvalid(true);
      return;
    }
    const reference: KnowledgeReference = {
      id: e.id,
      role: e.role,
      target,
      ...(e.sourceBlockId ? { sourceBlockId: e.sourceBlockId } : {}),
    };
    onChange(writeReference(draft, reference, e.label));
    finishEntry(event);
  }
  function repair(issue: (typeof issues)[number], event: MouseEvent<HTMLButtonElement>) {
    const repaired = repairReference(draft, issue);
    if (issue.kind === 'source') {
      const sourceBlockId = repaired.references.find((reference) => reference.id === issue.id)?.sourceBlockId ?? '';
      setEditing((current) => (current?.id === issue.id ? { ...current, sourceBlockId } : current));
    }
    onChange(repaired);
    if (event.detail === 0) {
      requestFocus(() => {
        if (editing?.id === issue.id && issue.kind === 'source') return sourceBlockRef.current;
        if (editing) return entryInputRef.current ?? entryKindRef.current ?? entryLegendRef.current;
        return repairHeadingRef.current ?? headingRef.current;
      });
    } else cancelFocusRequest();
  }
  function remove(event: MouseEvent<HTMLButtonElement>, referenceId: string) {
    const index = draft.references.findIndex((reference) => reference.id === referenceId);
    const nextId = draft.references[index + 1]?.id ?? draft.references[index - 1]?.id;
    onChange(removeReference(draft, referenceId));
    if (event.detail === 0) {
      requestFocus(() => {
        if (nextId) {
          const next = editActions.current.get(nextId);
          if (next && focusable(next)) return next;
        }
        const add = addRef.current;
        return focusable(add) ? add : headingRef.current;
      });
    } else cancelFocusRequest();
  }
  return (
    <section className="min-w-0 space-y-4 border-t border-border pt-5" aria-labelledby={heading}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h2 id={heading} ref={headingRef} tabIndex={-1} className="text-base font-semibold">
          {copy.title} ({draft.references.length}/{referenceLimit})
        </h2>
        <Button
          ref={addRef}
          type="button"
          variant="outline"
          className={referenceControl}
          disabled={disabled || draft.references.length >= referenceLimit || !!editing}
          onClick={beginAdd}
        >
          {copy.add}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{copy.max}</p>
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {issues.length ? (
            <section className="min-w-0 space-y-3" role="alert" aria-labelledby={`${heading}-repairs`}>
              <h3 id={`${heading}-repairs`} ref={repairHeadingRef} tabIndex={-1} className="font-medium">
                {copy.repairReview}
              </h3>
              <ul role="list" className="min-w-0 divide-y divide-border">
                {issues.map((issue) => (
                  <li key={`${issue.kind}:${issue.id}`} className="min-w-0 space-y-2 py-3">
                    <details className="min-w-0">
                      <NativeDisclosureSummary className={`${referenceControl} cursor-pointer`}>
                        {copy.inspect}
                      </NativeDisclosureSummary>
                      <p className="break-all pt-2 text-sm text-muted-foreground">{issue.id}</p>
                    </details>
                    <Button
                      type="button"
                      variant="outline"
                      className={referenceControl}
                      disabled={disabled || (issue.kind === 'unlisted' && draft.references.length >= referenceLimit)}
                      onClick={(event) => repair(issue, event)}
                    >
                      {copy[issue.kind]}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {editing ? (
            <fieldset className="min-w-0 space-y-4 border-t border-border pt-4" disabled={disabled}>
              <legend ref={entryLegendRef} tabIndex={-1} className="px-1 font-medium">
                {copy.edit}
              </legend>
              <details className="min-w-0">
                <NativeDisclosureSummary className={`${referenceControl} cursor-pointer`}>
                  {copy.inspect}
                </NativeDisclosureSummary>
                <p className="break-all pt-2 text-sm text-muted-foreground">{editing.id}</p>
              </details>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                {select('kind', copy.kind, [
                  ...(editing.kind === 'unavailable' ? [{ value: 'unavailable', label: copy.unavailable }] : []),
                  { value: 'subject', label: copy.subject },
                  { value: 'document', label: copy.live },
                  { value: 'revision', label: copy.exact },
                  { value: 'conversation', label: copy.turn },
                ])}
                {select(
                  'role',
                  copy.role,
                  referenceRoles.map((role) => ({ value: role, label: copy.roles[role] })),
                )}
              </div>
              {editing.kind === 'revision' && inspect && localSource && !disabled && !address && (
                <LocalReferencePicker
                  key={JSON.stringify([localSource.notebookId, localSource.documentId, editing.id, locale])}
                  onOpenChange={setChoosingLocal}
                  source={localSource}
                  locale={locale}
                  inspect={inspect}
                  onChoose={(target) => {
                    setPasteState('ready');
                    setInvalid(false);
                    setEditing((current) =>
                      current?.id === editing.id && current.kind === 'revision'
                        ? { ...current, ...target, blockId: '' }
                        : current,
                    );
                  }}
                />
              )}
              {(editing.kind === 'revision' || editing.kind === 'conversation') && inspect && !choosingLocal && (
                <Field className="min-w-0">
                  <FieldLabel htmlFor={`${fields}-address`}>{copy.paste}</FieldLabel>
                  <Textarea
                    id={`${fields}-address`}
                    value={address}
                    className={referenceInput}
                    rows={2}
                    dir="ltr"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={referenceAddressLimit + 1}
                    aria-describedby={`${fields}-paste-hint`}
                    aria-invalid={pasteState === 'invalid'}
                    onChange={(event) => changeAddress(event.currentTarget.value)}
                  />
                  {turnPreview && <ConversationTurnPreview result={turnPreview} locale={locale} />}
                  <p id={`${fields}-paste-hint`} className="text-sm text-muted-foreground">
                    {editing.kind === 'conversation' ? copy.turnHint : copy.pasteHint}
                  </p>
                  {pasteState === 'invalid' && (
                    <p role="alert">{editing.kind === 'conversation' ? copy.turnInvalid : copy.pasteInvalid}</p>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    className={referenceControl}
                    disabled={!address || disabled || pasteState === 'loading'}
                    onClick={() => void fillTarget()}
                  >
                    {copy.pasteFill}
                  </Button>
                  {pasteState === 'loading' && <p role="status">{copy.loading}</p>}
                  {pasteState === 'unavailable' && <p role="alert">{copy.pasteUnavailable}</p>}
                  {pasteState === 'ready' && <p role="status">{copy.pasteReview}</p>}
                </Field>
              )}
              {editing.kind === 'subject' ? (
                field('subjectId', copy.subjectId, 36)
              ) : editing.kind === 'conversation' ? (
                <>
                  {field('conversationId', copy.conversationId, 36)}
                  {field('revisionId', copy.revisionId, 36)}
                  {field('messageId', copy.messageId, 80)}
                </>
              ) : editing.kind !== 'unavailable' ? (
                field('documentId', copy.documentId, 36)
              ) : null}
              {editing.kind === 'revision' ? (
                <>
                  {field('revisionId', copy.revisionId, 36)}
                  {field('sha256', copy.digest, 64)}
                  {field('blockId', copy.blockId)}
                </>
              ) : null}
              {select('sourceBlockId', copy.sourceBlock, [
                { value: '', label: copy.whole },
                ...(editing.sourceBlockId && !blocks.includes(editing.sourceBlockId)
                  ? [{ value: editing.sourceBlockId, label: editing.sourceBlockId }]
                  : []),
                ...blocks.map((block) => ({ value: block, label: block })),
              ])}
              {field('label', copy.label, 512)}
              <p className="text-sm text-muted-foreground">
                {editing.kind === 'revision' ? copy.exactHint : editing.kind === 'document' ? copy.liveHint : null}
              </p>
              {invalid ? <p role="alert">{editing.kind === 'conversation' ? copy.turnInvalid : copy.invalid}</p> : null}
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  className={referenceControl}
                  disabled={!!address || choosingLocal}
                  onClick={apply}
                >
                  {copy.apply}
                </Button>
                <Button type="button" variant="outline" className={referenceControl} onClick={finishEntry}>
                  {copy.cancel}
                </Button>
              </div>
            </fieldset>
          ) : null}
          {draft.references.length ? (
            <ul role="list" className="min-w-0 divide-y divide-border" aria-label={copy.title}>
              {draft.references.map((reference) => {
                const label = referenceLabel(draft.body, reference.id);
                const targetName =
                  reference.target === null
                    ? copy.unavailable
                    : reference.target.kind === 'subject'
                      ? copy.subject
                      : reference.target.kind === 'conversation'
                        ? copy.turn
                        : reference.target.kind === 'document'
                          ? copy.live
                          : copy.exact;
                return (
                  <li key={reference.id} className="min-w-0 py-3">
                    <div className="min-w-0 space-y-2">
                      {label ? (
                        <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
                          <span className="font-medium">{copy.label}: </span>
                          {label}
                        </p>
                      ) : null}
                      <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
                        <span className="font-medium">{copy.role}: </span>
                        {copy.roles[reference.role]}
                        <span aria-hidden="true"> · </span>
                        <span className="font-medium">{copy.kind}: </span>
                        {targetName}
                      </p>
                      <details className="min-w-0">
                        <NativeDisclosureSummary className={`${referenceControl} cursor-pointer`}>
                          {copy.inspect}
                        </NativeDisclosureSummary>
                        <div className="min-w-0 pt-3">
                          <ReferenceIdentity reference={reference} locale={locale} />
                        </div>
                      </details>
                    </div>
                    <div className="mt-3 flex min-w-0 flex-wrap items-center gap-3">
                      <Button
                        ref={(button) => {
                          if (button) editActions.current.set(reference.id, button);
                          else editActions.current.delete(reference.id);
                        }}
                        type="button"
                        variant="outline"
                        className={referenceControl}
                        disabled={disabled || !!editing}
                        onClick={(event) => beginEdit(event, reference)}
                      >
                        {copy.edit}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className={referenceControl}
                        disabled={disabled || !!editing}
                        onClick={(event) => remove(event, reference.id)}
                      >
                        {copy.remove}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{copy.empty}</p>
          )}
        </div>
        {draft.references.length ? (
          <aside className="min-w-0 border-t border-border pt-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
            <KnowledgeReferenceList
              openInNewTab
              body={draft.body}
              references={draft.references}
              locale={locale}
              inspect={inspect}
              privateTargets={!!inspect}
              embedded
            />
          </aside>
        ) : null}
      </div>
    </section>
  );
}
