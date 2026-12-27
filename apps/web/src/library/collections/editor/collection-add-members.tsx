import { useCollectionDraftNavigation } from './collection-draft-navigation';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { collectionTextIssue } from './collection-text-input';
import { CollectionTextInputHelp, collectionTextInputAttributes } from './collection-text-input-field';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { MetaLine } from '@rezics/ui/meta-line';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useCollectionCurrentAdmission } from '../reader/collection-current-admission';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { useSession } from '../../../session';
import { searchSubjectChoices } from '../../../subject/choice-search';
import { addCollectionMember } from './collection-edit';
import { CollectionEditionLinkPaste } from './collection-edition-link-paste';
import { visibilityLabel } from './collection-visibility-field';
import type { CollectionVisibility } from '../../reads';

type CollectionAddMembersProps = {
  collectionId: string;
  title: string;
  visibility: CollectionVisibility;
  onReview: () => Promise<CollectionVisibility>;
  onAdded: (item?: { id: string; title: string }) => Promise<void>;
  onClose: () => void;
  /** Rejection from the enclosing page's native action/read lifetime. */
  isCurrent?: () => boolean;
};

/** Each explicit add creates an occurrence, including when the subject is already a member. */
export function CollectionAddMembers(props: CollectionAddMembersProps) {
  useSession();
  const admission = useCollectionCurrentAdmission(JSON.stringify([props.collectionId]));
  const currentCsrf = () => ((props.isCurrent?.() ?? true) ? admission.csrf('collection_member.create') : null);
  const ready = !!props.collectionId && !!currentCsrf();
  return (
    <CollectionAddMembersForm
      key={admission.owner}
      {...props}
      ready={ready}
      retained={admission.retained}
      currentCsrf={currentCsrf}
    />
  );
}

type AddReceipt = {
  sender: typeof addCollectionMember;
  headers: { 'X-CSRF-Token': string };
  data: {
    collectionId: string;
    subjectId: string;
    expectedVisibility: CollectionVisibility;
    note: string | null;
    idempotencyKey: string;
  };
  accepted: { id: string } | null;
  uncertain: boolean;
};

function CollectionAddMembersForm({
  collectionId,
  title,
  visibility,
  onReview,
  onAdded,
  onClose,
  currentCsrf: admittedCsrf,
  retained,
  ready,
}: CollectionAddMembersProps & { currentCsrf: () => string | null; retained: () => boolean; ready: boolean }) {
  const closed = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const entered = useRef(false);
  useLayoutEffect(() => {
    if (ready && !entered.current) {
      entered.current = true;
      form.current?.querySelector<HTMLElement>('[role=combobox]')?.focus();
    }
  }, [ready]);
  const currentCsrf = () => (closed.current ? null : admittedCsrf());
  function close() {
    if (!currentCsrf()) return;
    closed.current = true;
    onClose();
  }
  const noteId = useId();
  const disclosure = useRef<HTMLDetailsElement>(null);
  const [selected, setSelected] = useState<EntityPickerSubject[]>([]);
  const subject = selected[0];
  const [notes, setNotes] = useState(() => new Map<string, string>());
  const note = (subject && notes.get(subject.id)) ?? '';
  const [textSubmitted, setTextSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [reviewed, setReviewed] = useState<CollectionVisibility | null>(visibility);
  const review = useRef<HTMLParagraphElement>(null);
  const focusReview = useRef(false);
  const [failure, setFailure] = useState('');
  const [pasting, setPasting] = useState(false);
  const locked = useRef<object | null>(null);
  const receipt = useRef<AddReceipt | null>(null);
  const accepted = receipt.current?.accepted ?? false;
  const frozen = Boolean(receipt.current?.uncertain || accepted);
  const needsReview = !frozen && reviewed !== visibility;
  const departure = useCollectionDraftNavigation({
    dirty: notes.size > 0,
    locked: pending || !!receipt.current?.uncertain,
    // A confirmed add can itself navigate on refresh when the guide has changed visibility.
    isCurrent: () => !pasting && !receipt.current?.accepted && !!currentCsrf(),
  });
  const pasteAllowed = visibility === 'private' && !needsReview;
  const audience = frozen ? receipt.current!.data.expectedVisibility : visibility;

  useLayoutEffect(() => {
    if (!focusReview.current || needsReview || pending || !ready) return;
    focusReview.current = false;
    const target = review.current ?? form.current?.querySelector<HTMLElement>('[role=combobox]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'start' });
  }, [needsReview, pending, ready]);

  async function reviewLatest() {
    if (!currentCsrf() || locked.current || !needsReview) return;
    const request = {};
    locked.current = request;
    setPending(true);
    setFailure('');
    try {
      const latest = await onReview();
      if (!currentCsrf()) return;
      receipt.current = null;
      focusReview.current = true;
      setReviewed(latest);
    } catch {
      if (currentCsrf()) setFailure(m.collection_save_basis_unavailable());
    } finally {
      if (locked.current === request) {
        locked.current = null;
        if (retained()) setPending(false);
      }
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    const csrfToken = currentCsrf();
    if (!csrfToken || locked.current || !subject || needsReview) return;
    if (!receipt.current) {
      setTextSubmitted(true);
      if (collectionTextIssue('note', note)) {
        if (disclosure.current) {
          disclosure.current.open = true;
          disclosure.current.querySelector('textarea')?.focus();
        }
        return;
      }
    }
    const request = {};
    locked.current = request;
    setPending(true);
    setFailure('');
    try {
      const captured: AddReceipt = (receipt.current ??= {
        sender: addCollectionMember,
        headers: { 'X-CSRF-Token': csrfToken },
        data: {
          collectionId,
          subjectId: subject.id,
          expectedVisibility: visibility,
          note: note || null,
          idempotencyKey: crypto.randomUUID(),
        },
        accepted: null,
        uncertain: true,
      });
      if (!captured.accepted) {
        if (!currentCsrf()) return;
        captured.uncertain = true;
        const result = await captured.sender({
          data: captured.data,
          headers: captured.headers,
        });
        if (!retained()) return;
        // A dispatched native success remains acknowledged during a permission gap. Publishing,
        // reload and close still require the originating permission episode below.
        if (result.ok) {
          captured.accepted = { id: result.id };
          captured.uncertain = false;
        }
        if (!currentCsrf()) return;
        if (!result.ok) {
          // Only a known refusal permits correcting this command. An unknown outcome keeps its exact input/key.
          captured.uncertain = result.reason === 'unavailable';
          if (result.reason === 'conflict') {
            receipt.current = null;
            setReviewed(null);
          } else setFailure(result.reason === 'full' ? m.library_collection_full() : m.error_message());
          return;
        }
      }
      if (!currentCsrf() || !captured.accepted) return;
      await onAdded({ id: captured.accepted.id, title: subject.title });
      if (!currentCsrf()) return;
      close();
    } catch {
      if (currentCsrf()) setFailure(m.error_message());
    } finally {
      if (locked.current === request) {
        locked.current = null;
        if (retained()) setPending(false);
      }
    }
  }

  if (pasting)
    return (
      <CollectionEditionLinkPaste
        collectionId={collectionId}
        canStart={pasteAllowed}
        currentCsrf={currentCsrf}
        retained={retained}
        onAdded={onAdded}
        onBack={() => {
          if (currentCsrf()) setPasting(false);
        }}
      />
    );

  return (
    <form
      method="post"
      ref={form}
      hidden={!ready}
      className="min-w-0 space-y-3 border-t border-border pt-4 [overflow-wrap:anywhere]"
      onSubmit={(event) => void add(event)}
      aria-label={m.library_collection_add_items()}
      aria-describedby={failure ? `${noteId}-error` : undefined}
    >
      <h2 className="min-w-0 font-semibold">{m.library_collection_add_items()}</h2>
      {departure}
      {pasteAllowed ? (
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={!ready || pending || frozen}
          onClick={() => {
            if (currentCsrf() && !locked.current && !frozen) setPasting(true);
          }}
        >
          {m.library_collection_paste_links()}
        </Button>
      ) : null}
      <EntityPicker
        className="[&_input]:min-w-0"
        label={m.library_collection_find_subject()}
        placeholder={m.subject_lookup_hint()}
        search={searchSubjectChoices}
        src={coverSrc}
        value={selected}
        onValueChange={(value) => {
          if (!currentCsrf() || locked.current || receipt.current?.accepted || receipt.current?.uncertain) return;
          receipt.current = null;
          setFailure('');
          setTextSubmitted(false);
          setSelected(value);
        }}
        disabled={!ready || pending || frozen}
      />
      {subject ? (
        <div className="min-w-0 space-y-2 rounded-lg bg-muted/40 p-3" data-collection-add-review>
          <p ref={review} tabIndex={-1} className="scroll-mt-24 text-sm" aria-live="polite">
            <span className="font-medium">{title}</span>
            {!needsReview && <> · {visibilityLabel(audience)}</>}
          </p>
          <p className="whitespace-pre-wrap font-medium">{subject.title}</p>
          <div className="text-sm text-muted-foreground">
            <MetaLine items={[subject.typeLabel, subject.year == null ? '' : String(subject.year)]} />
          </div>
          <p className="text-sm text-muted-foreground">{m.collection_review_add_help()}</p>
          {!needsReview && (
            <p className="text-sm">
              {audience === 'private' ? m.library_visibility_private_note() : m.collection_sharing_notes()}
            </p>
          )}
        </div>
      ) : null}
      {subject ? (
        <details ref={disclosure} key={subject.id} className="min-w-0" open={notes.has(subject.id) ? true : undefined}>
          <LibraryDisclosureSummary className="text-sm text-primary">
            {m.library_member_note()}
          </LibraryDisclosureSummary>
          <Field className="min-w-0">
            <FieldLabel htmlFor={noteId} className="sr-only">
              {m.library_member_note()}
            </FieldLabel>
            <Textarea
              id={noteId}
              className="min-w-0 max-w-full resize-y"
              value={note}
              {...collectionTextInputAttributes({ id: noteId, field: 'note', value: note, submitted: textSubmitted })}
              disabled={!ready || pending || frozen}
              onChange={(event) => {
                if (!currentCsrf() || locked.current || receipt.current?.accepted || receipt.current?.uncertain) return;
                receipt.current = null;
                const value = event.target.value;
                setNotes((previous) => {
                  const next = new Map(previous);
                  if (value) next.set(subject.id, value);
                  else next.delete(subject.id);
                  return next;
                });
              }}
            />
            <CollectionTextInputHelp id={noteId} field="note" value={note} submitted={textSubmitted} />
          </Field>
        </details>
      ) : null}
      {needsReview && (
        <p role="alert" className="text-sm">
          {m.collection_save_conflict_help()}
        </p>
      )}
      {failure ? (
        <p id={`${noteId}-error`} role="alert" className="min-w-0">
          {failure}
        </p>
      ) : null}
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {needsReview ? (
          <Button
            type="button"
            disabled={!ready || pending}
            className="ui-control min-w-0"
            onClick={() => void reviewLatest()}
          >
            {m.collection_save_review_current()}
          </Button>
        ) : (
          <Button
            type="submit"
            className="ui-control min-w-0"
            disabled={!ready || pending || selected.length === 0}
            aria-busy={pending}
            aria-describedby={failure ? `${noteId}-error` : undefined}
          >
            {accepted
              ? m.library_collection_reload()
              : receipt.current?.uncertain
                ? m.library_collection_add_retry_action()
                : m.library_collection_add_selected()}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          className="ui-control min-w-0"
          disabled={pending}
          onClick={() => {
            if (currentCsrf() && !locked.current) close();
          }}
        >
          {m.library_collection_cancel()}
        </Button>
      </div>
    </form>
  );
}
