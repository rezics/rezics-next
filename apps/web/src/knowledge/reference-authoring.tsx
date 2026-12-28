import type { FollowInlineReference } from './reference-quick';
import { flushSync } from 'react-dom';
import { FactPreview } from './fact-preview';
import { factCitation, parseFactCitation } from './fact-citation';
import type { FactInspection } from '../features/catalogue/source-fields';
import type { SelectedFact } from '@rezics/composition';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { useSubjectLabels } from '../subject/public-labels';
import { m } from '../paraglide/messages.js';
import { browserPublicOrigin } from '../shell/origin';
import { isKnowledgeId } from './private-knowledge';
import { PassagePreview } from './passage-preview';
import { passageLabel } from '../passage-label';
import { identifiableNodeNames } from '@rezics/document';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { coverSrc } from '../media/cover-src';
import { contentSubjectPreset, searchContentSubjects } from '../threads/content-subject-search';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ChoiceField } from '@rezics/ui/choice-field';
import {
  parseReferenceTarget,
  referenceComponent,
  visitReferenceNodes,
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
import { LocalReferencePicker, type CheckedNote, type LocalReferenceSource } from './reference-local';
import { pastedChapter } from '../books/reader/address';
import { appendChapter, containsChapter } from './chapter-source';
import { inspectPastedReference, publicPasteOrigin, referenceAddressLimit } from './reference-paste';
import { referenceCopy } from './reference-copy';
import { ConversationTurnPreview, KnowledgeReferenceList, referenceControl, referenceInput } from './reference-view';
import type { ReferenceInspector, ReferenceInspection } from './reference-read';

type Entry = {
  originalCode?: string | undefined;
  id: string;
  role: KnowledgeReference['role'];
  kind: NonNullable<KnowledgeReference['target']>['kind'] | 'unavailable';
  fact?: SelectedFact;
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
    ...(target?.kind === 'fact' ? { fact: target } : {}),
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
  followInline,
  citation,
}: {
  citation?: string | undefined;
  draft: ReferenceDraft;
  locale: string;
  disabled: boolean;
  onChange: (draft: ReferenceDraft) => void;
  inspect?: ReferenceInspector | undefined;
  localSource?: LocalReferenceSource | undefined;
  onEditingChange: (editing: boolean) => void;
  followInline?: React.RefObject<FollowInlineReference | null>;
}) {
  const copy = referenceCopy(locale);
  const heading = useId();
  const fields = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const manual = useRef<HTMLDetailsElement>(null);
  const checkedReview = useRef<HTMLDivElement>(null);
  const pasteField = useRef<HTMLTextAreaElement>(null);
  const [selectedSubject, setSelectedSubject] = useState<EntityPickerSubject[]>([]);
  const [checked, setChecked] = useState<CheckedNote | null>(null);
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
  const options = { locale: locale as never };
  const live = editing?.kind === 'document';
  const pasteLabel = live ? m.knowledge_reference_livePaste({}, options) : copy.paste;
  const existingSubject =
    editing?.kind === 'subject' && isKnowledgeId(editing.subjectId) && !selectedSubject.length
      ? editing.subjectId
      : null;
  const subjectLabels = useSubjectLabels(existingSubject ? [existingSubject] : []);
  const [invalid, setInvalid] = useState(false);
  const [localEntry, setLocalEntry] = useState<string | null>(null);
  const [choosingLocal, setChoosingLocal] = useState(false);
  useLayoutEffect(() => {
    if (choosingLocal) setLocalEntry(null);
  }, [choosingLocal]);
  const [address, setAddress] = useState('');
  const [pasteState, setPasteState] = useState<'idle' | 'loading' | 'invalid' | 'unavailable' | 'ready'>('idle');
  const [turnPreview, setTurnPreview] = useState<Extract<ReferenceInspection, { state: 'turn' }> | null>(null);
  const [factReview, setFactReview] = useState<FactInspection | null>(null);
  const pasteSequence = useRef(0);
  const canInspect = !!inspect;
  useLayoutEffect(() => {
    if (!canInspect) setAddress('');
    setPasteState('idle');
    setTurnPreview(null);
    setFactReview(null);
    setChecked(null);
    return () => {
      pasteSequence.current++;
    };
  }, [locale, disabled, canInspect, citation]);
  useLayoutEffect(() => {
    function leave() {
      if (editing?.kind !== 'fact') return;
      pasteSequence.current++;
      flushSync(() => {
        setFactReview(null);
        setPasteState('unavailable');
      });
    }
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [editing?.kind]);
  const incomingFact = parseFactCitation(citation);
  const alreadyCited =
    incomingFact && draft.references.some(({ target }) => target?.kind === 'fact' && factCitation(target) === citation);
  const issues = referenceIssues(draft);
  const editingIndex = editing ? draft.references.findIndex((item) => item.id === editing.id) : -1;
  const adding = !!editing && editingIndex === -1;
  const addingSource = editing?.kind === 'revision' && adding;
  const chapter =
    addingSource && inspect && address && typeof window !== 'undefined'
      ? pastedChapter(address, publicPasteOrigin(address.trim()))
      : undefined;
  const blocks: { value: string; label: string; text: string }[] = [];
  const attachments = new Map<string, string | undefined>();
  for (const { target, sourceBlockId } of draft.references)
    if (sourceBlockId && (target?.kind === 'fact' || target?.kind === 'revision'))
      attachments.set(sourceBlockId, undefined);
  if (editing || attachments.size) {
    let position = 0;
    visitReferenceNodes(draft.body.doc, (node) => {
      if (!identifiableNodeNames.has(node.type) || referenceComponent(node)) return;
      const value = node.attrs!.id as string;
      position++;
      if (!editing && !attachments.has(value)) return;
      let text = '';
      for (const child of node.content ?? []) {
        text += child.text && !child.marks?.some((mark) => mark.type === 'spoiler') ? child.text : ' ';
      }
      const excerpt = text.trim().replace(/\s+/g, ' ');
      const label = `${position}. ${passageLabel(excerpt) || '—'}`;
      if (editing) blocks.push({ value, text: excerpt, label });
      if (attachments.has(value)) attachments.set(value, label);
    });
  }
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
      if (!disabledRef.current && focusable(target)) {
        target.focus();
        if (target === checkedReview.current) target.scrollIntoView({ block: 'center' });
      }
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
    requestFocus(() => checkedReview.current ?? pasteField.current ?? entryKindRef.current ?? entryLegendRef.current);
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
    setFactReview(null);
    setChecked(null);
  }
  function replaceAddress(value: string) {
    changeAddress(value);
    setEditing((current) =>
      current
        ? { ...current, documentId: '', revisionId: '', sha256: '', blockId: '', messageId: '', conversationId: '' }
        : current,
    );
  }
  async function checkFact(target: SelectedFact) {
    if (!inspect || disabled) return;
    const ticket = ++pasteSequence.current;
    setFactReview(null);
    setPasteState('loading');
    const result = await inspect({ target, locale, notebookId: null }).catch(() => null);
    if (ticket !== pasteSequence.current || disabledRef.current) return;
    if (
      (result?.state === 'fact' || result?.state === 'changed') &&
      factCitation(result.target) === factCitation(target)
    ) {
      setFactReview(result);
      setPasteState('ready');
    } else setPasteState('unavailable');
  }
  async function fillTarget(selected = editing, link = address) {
    if (
      !inspect ||
      disabled ||
      (selected?.kind !== 'revision' && selected?.kind !== 'conversation' && selected?.kind !== 'document') ||
      pasteState === 'loading'
    )
      return;
    const ticket = ++pasteSequence.current;
    setPasteState('loading');
    const result = await inspectPastedReference(link, publicPasteOrigin(link), locale, inspect, selected.kind);
    if (ticket !== pasteSequence.current || disabledRef.current) return;
    setPasteState(result.state);
    if (result.state !== 'ready') return;
    const { target } = result;
    if ('turn' in result) setTurnPreview(result.turn ?? null);
    if ('title' in result && typeof result.title === 'string') {
      const excerpt = 'excerpt' in result ? result.excerpt : undefined;
      setChecked({ title: result.title, ...(excerpt ? { excerpt } : {}) });
      if (pasteField.current?.closest('[data-slot="field"]')?.contains(document.activeElement)) {
        requestFocus(() => checkedReview.current);
      }
    }
    setEditing((current) =>
      current?.id === selected.id && current.kind === target.kind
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
    setSelectedSubject([]);
    onEditingChange(false);
    setInvalid(false);
    if (event.detail === 0) requestFocus(() => returnFocusTarget(origin));
    else cancelFocusRequest();
  }
  function beginAdd(event: MouseEvent<HTMLButtonElement>, source = '', notebook = false) {
    originAction.current = event.currentTarget;
    onEditingChange(true);
    setInvalid(false);
    const fact = parseFactCitation(source);
    changeAddress(fact ? '' : source);
    const next = entry({ id: crypto.randomUUID(), role: 'cites', target: fact ?? null }, draft);
    if (!fact) next.kind = notebook ? 'document' : 'revision';
    setLocalEntry(notebook ? next.id : null);
    setEditing(next);
    if (fact) void checkFact(fact);
    else if (source) void fillTarget(next, source);
    if (fact || event.detail === 0) orientEntry();
    else cancelFocusRequest();
  }
  function beginEdit(event: MouseEvent<HTMLButtonElement>, reference: KnowledgeReference, originalCode?: string) {
    originAction.current = event.currentTarget;
    onEditingChange(true);
    setInvalid(false);
    setEditing({ ...entry(reference, draft), originalCode });
    if (reference.target?.kind === 'fact') void checkFact(reference.target);
    if (event.detail === 0) orientEntry();
    else requestFocus(() => entryLegendRef.current);
  }
  function field(name: Exclude<keyof Entry, 'fact'>, title: string, maxLength = 256) {
    return (
      <label className="block min-w-0 space-y-2" htmlFor={`${fields}-${name}`}>
        <span className="block text-sm font-medium">{title}</span>
        <Input
          id={`${fields}-${name}`}
          className={referenceInput}
          value={editing![name]}
          maxLength={maxLength}
          autoComplete="off"
          disabled={disabled || (choosingLocal && name !== 'label')}
          onChange={(event) => {
            setInvalid(false);
            if (name !== 'label') changeAddress('');
            if (name === 'subjectId') setSelectedSubject([]);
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
    return (
      <ChoiceField
        id={`${fields}-${name}`}
        label={title}
        ref={name === 'kind' ? entryKindRef : name === 'sourceBlockId' ? sourceBlockRef : undefined}
        value={editing![name]}
        items={options}
        disabled={disabled}
        onValueChange={(value) => {
          setInvalid(false);
          if (name === 'kind') changeAddress('');
          const changedIdentity = name === 'kind' && (value === 'conversation' || editing!.kind === 'conversation');
          setEditing({
            ...editing!,
            ...(changedIdentity ? { revisionId: '', conversationId: '', messageId: '' } : {}),
            [name]: value,
          });
        }}
      />
    );
  }
  function apply(event: MouseEvent<HTMLButtonElement>) {
    if (!editing || address || choosingLocal) return;
    const e = editing;
    const target = parseReferenceTarget(
      e.kind === 'fact'
        ? e.fact
        : e.kind === 'unavailable'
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
      if (manual.current) manual.current.open = true;
      setInvalid(true);
      return;
    }
    const reference: KnowledgeReference = {
      id: e.id,
      role: e.role,
      target,
      ...(e.sourceBlockId ? { sourceBlockId: e.sourceBlockId } : {}),
    };
    onChange(writeReference(draft, reference, e.kind === 'fact' ? copy.fact : e.label));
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
        if (editing) return pasteField.current ?? entryKindRef.current ?? entryLegendRef.current;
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
    <section
      id={localSource ? 'knowledge-references' : undefined}
      className="min-w-0 space-y-4 border-t border-border pt-5"
      aria-labelledby={heading}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h2 id={heading} ref={headingRef} tabIndex={-1} className="text-base font-semibold">
          {copy.title}
          {draft.references.length ? ` (${draft.references.length})` : null}
        </h2>
        {citation && inspect && !alreadyCited && (
          <Button
            type="button"
            className={referenceControl}
            disabled={disabled || draft.references.length >= referenceLimit || !!editing}
            hidden={!!incomingFact && adding && !!editing?.fact}
            onClick={(event) => beginAdd(event, citation)}
          >
            {incomingFact ? copy.factReview : copy.cite}
          </Button>
        )}
        {localSource && inspect && (
          <Button
            type="button"
            variant="outline"
            className={`${referenceControl} ms-auto`}
            disabled={disabled || draft.references.length >= referenceLimit || !!editing}
            onClick={(event) => beginAdd(event, '', true)}
          >
            {m.knowledge_outline_link({}, options)}
          </Button>
        )}
        <Button
          ref={addRef}
          type="button"
          variant="outline"
          className={referenceControl}
          disabled={disabled || draft.references.length >= referenceLimit || !!editing}
          onClick={(event) => beginAdd(event)}
        >
          {copy.add}
        </Button>
      </div>
      {draft.references.length >= referenceLimit && <p role="status">{copy.max}</p>}
      <div className="min-w-0">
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
                      <ResourceIdentifier
                        locale={locale}
                        label={m.rwkbfix_occurrence({}, options)}
                        value={issue.id}
                        peers={issues.map((item) => item.id)}
                      />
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
                {adding && editing.fact ? copy.factReview : copy.edit}
                {editingIndex >= 0 && draft.references[editingIndex]?.target?.kind === 'revision' && (
                  <>
                    {' '}
                    [{editingIndex + 1}]
                    {editing.originalCode && (
                      <bdi dir="ltr" className="ms-2 font-mono text-xs [overflow-wrap:anywhere]">
                        {editing.originalCode}
                      </bdi>
                    )}
                  </>
                )}
              </legend>
              {editing.fact && (
                <div
                  ref={checkedReview}
                  tabIndex={-1}
                  className="space-y-3 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {factReview ? (
                    <FactPreview locale={locale} result={factReview} />
                  ) : pasteState === 'loading' ? (
                    <p role="status">{copy.loading}</p>
                  ) : (
                    <p role="alert">{adding ? copy.factNotAdded : copy.unavailable}</p>
                  )}
                  {pasteState !== 'loading' && factReview?.state !== 'fact' && (
                    <Button
                      type="button"
                      className={referenceControl}
                      variant="outline"
                      onClick={() => void checkFact(editing.fact!)}
                    >
                      {m.knowledge_retry({}, options)}
                    </Button>
                  )}
                </div>
              )}
              <div className={chapter ? 'hidden' : 'grid min-w-0 gap-4 sm:grid-cols-2'}>
                {!editing.fact &&
                  select('kind', copy.kind, [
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
              {(editing.kind === 'revision' || live) && inspect && localSource && !disabled && !address && (
                <LocalReferencePicker
                  key={JSON.stringify([
                    localSource.notebookId,
                    localSource.documentId,
                    !!localSource.findTitles,
                    !!localSource.findBodies,
                    editing.id,
                    editing.kind,
                    locale,
                  ])}
                  initiallyOpen={localEntry === editing.id}
                  live={live}
                  onOpenChange={setChoosingLocal}
                  source={localSource}
                  locale={locale}
                  inspect={inspect}
                  destination={editing}
                  onChoose={(target, note) => {
                    setChecked(note);
                    setPasteState('ready');
                    setInvalid(false);
                    setEditing((current) =>
                      current?.id === editing.id && current.kind === editing.kind
                        ? live
                          ? { ...current, documentId: target.documentId, revisionId: '', sha256: '', blockId: '' }
                          : { ...current, ...target, blockId: target.blockId ?? '' }
                        : current,
                    );
                  }}
                />
              )}
              {(editing.kind === 'revision' || editing.kind === 'conversation' || live) &&
                inspect &&
                !choosingLocal &&
                (checked && pasteState === 'ready' ? (
                  <div
                    ref={checkedReview}
                    tabIndex={-1}
                    className="min-w-0 space-y-2 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <p role="status" className="text-sm text-muted-foreground">
                      {copy.pasteReview}
                    </p>
                    <p className="font-medium [overflow-wrap:anywhere]">
                      <bdi>{checked.title}</bdi>
                      {editing.kind === 'revision' && (
                        <span className="text-sm font-normal text-muted-foreground">
                          {' · '}
                          {checked.position
                            ? m.knowledge_series_passage({ position: checked.position }, options)
                            : editing.blockId
                              ? copy.passage
                              : copy.whole}
                        </span>
                      )}
                    </p>
                    {checked.preceding && (
                      <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                        <bdi>{m.knowledge_reference_after({ text: checked.preceding }, options)}</bdi>
                      </p>
                    )}
                    <PassagePreview text={checked.excerpt} />
                    <Button
                      type="button"
                      variant="link"
                      className={`${referenceControl} px-0`}
                      onClick={() => {
                        replaceAddress('');
                        requestFocus(() => pasteField.current);
                      }}
                    >
                      {pasteLabel}
                    </Button>
                  </div>
                ) : (
                  <Field className="min-w-0">
                    <FieldLabel htmlFor={`${fields}-address`}>{pasteLabel}</FieldLabel>
                    <Textarea
                      ref={pasteField}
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
                      onChange={(event) => replaceAddress(event.currentTarget.value)}
                    />
                    {turnPreview && <ConversationTurnPreview result={turnPreview} locale={locale} />}
                    <p id={`${fields}-paste-hint`} className="text-sm text-muted-foreground">
                      {chapter
                        ? copy.chapterScope
                        : addingSource
                          ? copy.chapterHint
                          : editing.kind === 'conversation'
                            ? copy.turnHint
                            : live
                              ? copy.liveHint
                              : copy.pasteHint}
                    </p>
                    {pasteState === 'invalid' && (
                      <p role="alert">
                        {editing.kind === 'conversation'
                          ? copy.turnInvalid
                          : live
                            ? m.knowledge_reference_liveInvalid({}, options)
                            : copy.pasteInvalid}
                      </p>
                    )}
                    {chapter ? (
                      <a href={browserPublicOrigin() + chapter} target="_blank" rel="noreferrer" className="underline">
                        {copy.chapterOpen}
                      </a>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        className={referenceControl}
                        disabled={!address || disabled || pasteState === 'loading'}
                        onClick={() => void fillTarget()}
                      >
                        {copy.pasteFill}
                      </Button>
                    )}
                    {pasteState === 'loading' && <p role="status">{copy.loading}</p>}
                    {pasteState === 'ready' && <p role="status">{copy.pasteReview}</p>}
                    {pasteState === 'unavailable' && <p role="alert">{copy.pasteUnavailable}</p>}
                  </Field>
                ))}
              {editing.kind === 'subject' && (
                <EntityPicker
                  label={copy.subject}
                  value={
                    existingSubject
                      ? [
                          contentSubjectPreset(
                            existingSubject,
                            subjectLabels.get(existingSubject) ?? shortenIdentifier(existingSubject),
                          ),
                        ]
                      : selectedSubject
                  }
                  search={searchContentSubjects}
                  src={coverSrc}
                  disabled={disabled}
                  onValueChange={(subjects) => {
                    setInvalid(false);
                    setSelectedSubject(subjects);
                    setEditing({ ...editing, subjectId: subjects[0]?.id ?? '' });
                  }}
                />
              )}
              {!chapter && !choosingLocal && (
                <>
                  {!editing.fact && (
                    <details
                      ref={manual}
                      key={editing.kind}
                      className="min-w-0 space-y-3"
                      open={(!inspect && editing.kind !== 'subject') || undefined}
                    >
                      <NativeDisclosureSummary className={`${referenceControl} cursor-pointer`}>
                        {copy.manual}
                      </NativeDisclosureSummary>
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
                      <ResourceIdentifier
                        label={m.rwkbfix_occurrence({}, options)}
                        value={editing.id}
                        locale={locale}
                      />
                    </details>
                  )}
                  {select(
                    'sourceBlockId',
                    editing.kind === 'revision' && localSource
                      ? m.knowledge_reference_attachHere({}, options)
                      : copy.sourceBlock,
                    [
                      { value: '', label: copy.whole },
                      ...(editing.sourceBlockId && !blocks.some((block) => block.value === editing.sourceBlockId)
                        ? [{ value: editing.sourceBlockId, label: shortenIdentifier(editing.sourceBlockId) }]
                        : []),
                      ...blocks,
                    ],
                  )}
                  <PassagePreview text={blocks.find((block) => block.value === editing.sourceBlockId)?.text} />
                  {!editing.fact && field('label', copy.label, 512)}
                  <p className="text-sm text-muted-foreground">
                    {editing.kind === 'revision'
                      ? copy.exactHint
                      : editing.kind === 'document' && (!inspect || checked)
                        ? copy.liveHint
                        : null}
                  </p>
                  {invalid ? (
                    <p role="alert">{editing.kind === 'conversation' ? copy.turnInvalid : copy.invalid}</p>
                  ) : null}
                </>
              )}
              <div className="flex flex-wrap gap-3">
                {chapter ? (
                  <Button
                    type="button"
                    className={referenceControl}
                    disabled={containsChapter(draft.body, browserPublicOrigin() + chapter)}
                    onClick={(event) => {
                      const body = appendChapter(draft.body, chapter, browserPublicOrigin(), copy.chapterOpen);
                      onChange({ ...draft, body });
                      finishEntry(event);
                    }}
                  >
                    {copy.chapterInsert}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    className={referenceControl}
                    hidden={choosingLocal}
                    disabled={!!address || choosingLocal || (!!editing.fact && factReview?.state !== 'fact' && adding)}
                    onClick={apply}
                  >
                    {copy.apply}
                  </Button>
                )}
                <Button type="button" variant="outline" className={referenceControl} onClick={finishEntry}>
                  {copy.cancel}
                </Button>
              </div>
            </fieldset>
          ) : null}
        </div>
        {draft.references.length > 0 && (
          <KnowledgeReferenceList
            openInNewTab
            followInline={followInline}
            linkToPublicFact
            body={draft.body}
            references={draft.references}
            locale={locale}
            inspect={inspect}
            privateTargets={!!inspect}
            localNotebookId={localSource?.notebookId}
            embedded
            inspectable={editing?.kind !== 'fact'}
            sourcePassage={({ sourceBlockId, target }) =>
              sourceBlockId ? attachments.get(sourceBlockId) : target?.kind === 'fact' ? copy.whole : undefined
            }
            actions={(reference, passage, distinction) => (
              <>
                <Button
                  ref={(button) => {
                    if (button) editActions.current.set(reference.id, button);
                    else editActions.current.delete(reference.id);
                  }}
                  type="button"
                  variant="outline"
                  className={referenceControl}
                  disabled={disabled || !!editing}
                  aria-describedby={passage}
                  onClick={(event) => beginEdit(event, reference, distinction)}
                >
                  {copy.edit}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={referenceControl}
                  disabled={disabled || !!editing}
                  aria-describedby={passage}
                  onClick={(event) => remove(event, reference.id)}
                >
                  {copy.remove}
                </Button>
              </>
            )}
          />
        )}
      </div>
    </section>
  );
}
