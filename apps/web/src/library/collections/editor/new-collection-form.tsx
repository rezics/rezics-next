import type { CollectionCapability } from '@rezics/definitions';
import { capabilityLabels } from '../collection-capabilities';
import { CollectionCapabilityFields } from './collection-capability-fields';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { CollectionPresentationSummary } from '../../showcase-collection/presentation';
import { useCollectionDraftNavigation } from './collection-draft-navigation';
import { collectionTextIssue } from './collection-text-input';
import { CollectionTextInputHelp, collectionTextInputAttributes } from './collection-text-input-field';
import { useLayoutEffect, useRef, useState, type FormEvent, type Ref } from 'react';
import type { createCollection } from './collection-edit';
import { useInitialRecordDefault } from '../../record-audience';
import { VisibilityField, visibilityLabel } from './collection-visibility-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import type { CollectionVisibility } from '../../reads';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { CollectionPresentationFields } from './collection-editor';
import type { CollectionTypeOption } from '../collection-presentation';

type CreateIntent = {
  sender: typeof createCollection;
  headers: { 'X-CSRF-Token': string };
  data: {
    title: string;
    description: string;
    visibility: CollectionVisibility;
    capabilities?: CollectionCapability[];
    presentationKind: string | null;
    idempotencyKey: string;
  };
};

export function NewCollectionForm({
  csrfToken,
  types,
  sender,
  onCreated,
  confirmDeparture,
}: {
  csrfToken: string;
  types: CollectionTypeOption[] | null;
  sender: typeof createCollection;
  onCreated?: (target: { id: string; title: string; visibility: CollectionVisibility }) => void;
  confirmDeparture?: Ref<() => Promise<boolean>>;
}) {
  // The loader UUID is public, not a viewer lifetime. Every admitted mount gets a fresh command key.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const preferred = useInitialRecordDefault('collection');
  const [choice, setVisibility] = useState<CollectionVisibility>();
  const visibility = choice ?? preferred ?? '';
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [retired, setRetired] = useState(false);
  const [capabilities, setCapabilities] = useState<CollectionCapability[]>([]);
  const [kind, setKind] = useState<string | null>(null);
  const [failure, setFailure] = useState('');
  const [textSubmitted, setTextSubmitted] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const feedback = useRef<HTMLParagraphElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const notice = feedback.current;
    if (!notice || pending) return;
    const doc = notice.ownerDocument;
    if (doc.activeElement !== doc.body && doc.activeElement !== submit.current) return;
    notice.focus({ preventScroll: true });
    notice.parentElement?.scrollIntoView?.({ block: 'nearest' });
  }, [failure, pending]);
  const lifetime = useRef({ active: false, locked: false, intent: null as CreateIntent | null });
  useLayoutEffect(() => {
    const current = { active: true, locked: false, intent: null as CreateIntent | null };
    lifetime.current = current;
    return () => {
      // Native IO may still commit. Its callbacks and private intent no longer belong to any current UI.
      current.active = false;
      current.locked = false;
      current.intent = null;
    };
  }, []);

  function retire() {
    const current = lifetime.current;
    current.active = false;
    current.locked = false;
    current.intent = null;
    setRetired(true);
  }
  const draftNavigation = useCollectionDraftNavigation({
    ...(confirmDeparture && { confirmDeparture }),
    dirty:
      !retired &&
      (Boolean(title.trim() || description.trim()) || choice !== undefined || kind !== null || capabilities.length > 0),
    locked: !retired && (pending || uncertain),
    isCurrent: () => lifetime.current.active,
    creation: { commandMayHaveApplied: pending || uncertain, discard: retire },
  });

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = lifetime.current;
    // This mounted lifetime exists only while the observed subject, CSRF and operation are admitted.
    if (!current.active || current.locked || !csrfToken || visibility === '') return;
    current.locked = true;
    setPending(true);
    setFailure('');
    try {
      if (!current.intent) {
        const form = new FormData(event.currentTarget);
        const title = String(form.get('title') ?? '');
        const description = String(form.get('description') ?? '');
        setTextSubmitted(true);
        const invalid = collectionTextIssue('title', title)
          ? 'title'
          : collectionTextIssue('description', description)
            ? 'description'
            : null;
        if (invalid) {
          const field = event.currentTarget.querySelector<HTMLElement>(`[name="${invalid}"]`);
          field?.focus();
          field?.scrollIntoView({ block: 'center' });
          return;
        }
        current.intent = {
          sender,
          headers: { 'X-CSRF-Token': csrfToken },
          data: {
            title,
            description,
            visibility,
            ...(capabilities.length ? { capabilities } : {}),
            presentationKind: kind,
            idempotencyKey,
          },
        };
      }
      const intent = current.intent;
      const result = await intent.sender({ data: intent.data, headers: intent.headers });
      if (!current.active) return;
      if (result.ok) {
        // Retire synchronously before navigation so beforeunload and an older departure cannot compete.
        retire();
        if (onCreated) onCreated({ id: result.id, title: intent.data.title, visibility: intent.data.visibility });
        else window.location.assign(`/${getLocale()}/collections/${encodeURIComponent(result.id)}`);
        return;
      }
      if (result.reason === 'unavailable') {
        setUncertain(true);
        setFailure(m.library_collection_create_unknown());
      } else {
        // A definite refusal permits correction; an uncertain request must first recover its exact outcome.
        current.intent = null;
        setUncertain(false);
        setIdempotencyKey(crypto.randomUUID());
        setFailure(m.library_collection_create_refused());
      }
    } catch {
      if (current.active) {
        setUncertain(true);
        setFailure(m.library_collection_create_unknown());
      }
    } finally {
      if (current.active) {
        current.locked = false;
        setPending(false);
      }
    }
  }

  return (
    <form
      method="post"
      noValidate
      className="min-w-0 space-y-5"
      onSubmit={(event) => void create(event)}
      data-collection-create-workbench
    >
      {draftNavigation}
      <input name="idempotencyKey" type="hidden" value={idempotencyKey} />
      <fieldset className="min-w-0 space-y-4" disabled={retired || pending || uncertain}>
        <section className="min-w-0 space-y-4" aria-label={m.library_collection_details()}>
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor="collection-new-title">{m.library_collection_title()}</FieldLabel>
            <Input
              id="collection-new-title"
              name="title"
              required
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              {...collectionTextInputAttributes({
                id: 'collection-new-title',
                field: 'title',
                value: title,
                submitted: textSubmitted,
              })}
            />
            <CollectionTextInputHelp id="collection-new-title" field="title" value={title} submitted={textSubmitted} />
          </Field>
          <VisibilityField onChange={setVisibility} value={visibility} disabled={retired || pending || uncertain} />
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor="collection-new-description">{m.library_collection_description()}</FieldLabel>
            <Textarea
              id="collection-new-description"
              className="min-h-20"
              name="description"
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              {...collectionTextInputAttributes({
                id: 'collection-new-description',
                field: 'description',
                value: description,
                submitted: textSubmitted,
              })}
            />
            <CollectionTextInputHelp
              id="collection-new-description"
              field="description"
              value={description}
              submitted={textSubmitted}
            />
          </Field>
        </section>
        <aside className="min-w-0 space-y-4" aria-label={m.collection_capabilities_heading()}>
          <details className="min-w-0 border-t border-border pt-2" data-collection-presentation-settings>
            <NativeDisclosureSummary className="cursor-pointer font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {m.collection_capabilities_heading()}
            </NativeDisclosureSummary>
            <div className="space-y-4 pt-3">
              <CollectionCapabilityFields
                value={capabilities}
                onChange={setCapabilities}
                disabled={retired || pending || uncertain}
              />
              <CollectionPresentationFields
                types={types}
                kind={kind}
                onKindChange={setKind}
                coverMediaId={null}
                disabled={retired || pending || uncertain}
              />
            </div>
          </details>
        </aside>
      </fieldset>
      {capabilities.length > 0 && <p className="text-sm">{capabilityLabels(capabilities)}</p>}
      {kind ? <CollectionPresentationSummary kind={kind} types={types} /> : null}
      <div className="min-w-0 scroll-my-20 space-y-3 border-t border-border py-3">
        {title && <bdi className="block font-medium wrap-anywhere whitespace-pre-wrap">{title}</bdi>}
        {failure && (
          <p
            ref={feedback}
            role="alert"
            tabIndex={-1}
            className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {failure}
          </p>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Button
            ref={submit}
            className="ui-control scroll-mb-20"
            disabled={retired || pending || visibility === ''}
            aria-busy={pending}
            type="submit"
          >
            {pending
              ? m.library_collection_save_pending()
              : uncertain
                ? m.library_collection_create_retry()
                : m.library_collection_create()}
          </Button>
          {visibility && (
            <span data-collection-create-review className="text-sm text-muted-foreground">
              {visibilityLabel(visibility)}
            </span>
          )}
        </div>
      </div>
    </form>
  );
}
