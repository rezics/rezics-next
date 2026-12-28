import type { ReadingSource } from '@rezics/client/reading-choice';
import { ChoiceField } from '@rezics/ui/choice-field';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import { CollectionPicker, type CollectionChoice } from '../../library/collections/collection-picker';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { addressOrId } from '../../subject/pasted-reference';
import { contentSubjectPreset, contentSubjectSearch } from '../../threads/content-subject-search';
import { choiceCopy } from './copy';
import { sourceCopy } from './source-copy';

type Kind = ReadingSource['kind'];
export type SourceCapabilities = {
  shelf: boolean;
  overlay: boolean;
  progress: boolean;
  lists: boolean;
  catalogue: boolean;
  canContinue?: boolean;
};
type Props = {
  value: ReadingSource | null;
  onChange: (source: ReadingSource | null) => void;
  viewer: string | null;
  capabilities: SourceCapabilities;
};

export function sourceLabel(kind: Kind): string {
  if (kind === 'catalogue') return m.books_catalogue_title();
  if (kind === 'collection') return m.library_following_kind_collection();
  if (kind === 'next') return m.library_books_next();
  return sourceCopy[getLocale()][kind];
}

function sources(
  viewer: string | null,
  { catalogue, lists, shelf, overlay, progress, canContinue }: SourceCapabilities,
) {
  const kinds: Kind[] = [];
  if (catalogue) kinds.push('catalogue');
  if (viewer && shelf) {
    kinds.push('shelf', 'planned', 'owned');
    if (lists) kinds.push('next');
  }
  if (viewer && (canContinue ?? (shelf && progress))) kinds.push('stalled');
  if (viewer && progress && overlay) kinds.push('continuations');
  if (lists) kinds.push('collection');
  if (catalogue) kinds.push('series', 'editions');
  return kinds;
}

function CollectionSource({ value, viewer, onChange }: Omit<Props, 'capabilities'>) {
  const [selected, select] = useState<CollectionChoice | null>(null);
  const [editing, edit] = useState(false);
  const current =
    value?.kind === 'collection'
      ? selected?.id === value.id && selected.viewer === viewer
        ? selected
        : { id: value.id, title: '', detail: null, viewer }
      : editing
        ? selected
        : null;
  return (
    <CollectionPicker
      label={sourceLabel('collection')}
      viewer={viewer}
      value={current}
      onEditingChange={(open) => {
        // Retain the confirmed list on cancel. An unfinished lookup cannot start a review.
        edit(open);
        if (open) select(current);
        onChange(!open && current ? { kind: 'collection', id: current.id } : null);
      }}
      onValueChange={(next) => {
        select(next);
        onChange(next ? { kind: 'collection', id: next.id } : null);
      }}
    />
  );
}

type Reference = 'schema:Book' | 'bf:Instance' | 'schema:BookSeries';
type Target = Extract<ReadingSource, { kind: 'series' | 'editions' }>;
function BookSource({
  kind,
  value,
  onChange,
}: {
  kind: Target['kind'];
  value: Target | null;
  onChange: Props['onChange'];
}) {
  const copy = sourceCopy[getLocale()];
  const id = useId();
  const previous = value?.kind === 'series' ? value.after : undefined;
  const [type, setType] = useState<Reference>(previous === undefined ? 'schema:Book' : 'schema:BookSeries');
  const [selection, select] = useState<EntityPickerSubject | null>(null);
  const [number, setNumber] = useState(previous?.toString() ?? '');
  const current = value && value.id !== selection?.id ? contentSubjectPreset(value.id, value.id) : selection;
  const named = type === 'schema:BookSeries';
  const valid = (text: string) => /^\d{1,4}$/.test(text) && Number(text) <= 9998;
  const invalid = number !== '' && !valid(number);
  const label = named
    ? m.work_franchise_kind_book_series()
    : type === 'bf:Instance'
      ? m.library_books_edition()
      : m.library_books_work();

  function update(book: EntityPickerSubject | null, text: string) {
    select(book);
    setNumber(text);
    if (!book || (named && !valid(text))) onChange(null);
    else if (kind === 'editions') onChange({ kind, id: book.id });
    else onChange({ kind, id: book.id, ...(named && { after: Number(text) }) });
  }

  return (
    <>
      {kind === 'series' && (
        <ChoiceField<Reference>
          label={copy.reference}
          value={type}
          wrap
          items={[
            { value: 'schema:Book', label: m.library_books_work() },
            { value: 'bf:Instance', label: m.library_books_edition() },
            { value: 'schema:BookSeries', label: copy.byNumber },
          ]}
          onValueChange={(next) => {
            if (type === next) return;
            setType(next);
            update(null, '');
          }}
        />
      )}
      <Field className="min-w-0 gap-1.5">
        {kind === 'editions' && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
        <EntityPicker
          key={type}
          inputId={id}
          inlineResults
          label={label}
          placeholder={copy.lookup}
          value={current ? [current] : []}
          search={contentSubjectSearch(type)}
          src={coverSrc}
          onValueChange={([book]) => update(book ?? null, number)}
        />
      </Field>
      {named && (
        <Field className="min-w-0 gap-1.5">
          <FieldLabel htmlFor={id + '-after'}>{copy.after}</FieldLabel>
          <Input
            id={id + '-after'}
            inputMode="numeric"
            className="max-w-32 tabular-nums"
            required
            value={number}
            aria-invalid={invalid}
            aria-describedby={id + '-range'}
            onChange={(event) => update(current, event.currentTarget.value)}
          />
          <p id={id + '-range'} className={invalid ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
            {copy.range}
          </p>
        </Field>
      )}
    </>
  );
}

function CatalogueSource({ value, onChange }: Pick<Props, 'value' | 'onChange'>) {
  const copy = sourceCopy[getLocale()];
  const id = useId();
  const query = value?.kind === 'catalogue' ? (value.query ?? '') : undefined;
  const [draft, setText] = useState(query ?? '');
  const text = query === undefined || draft.trim() === query ? draft : query;
  const invalid = addressOrId(text);
  return (
    <Field className="min-w-0 gap-1.5">
      <FieldLabel htmlFor={id}>{copy.keywords}</FieldLabel>
      <Input
        id={id}
        maxLength={512}
        value={text}
        aria-invalid={invalid}
        aria-describedby={invalid ? id + '-help' : undefined}
        onChange={(event) => {
          const text = event.currentTarget.value;
          setText(text);
          const query = text.trim();
          onChange(addressOrId(text) ? null : { kind: 'catalogue', ...(query && { query }) });
        }}
      />
      {invalid && (
        <p id={id + '-help'} role="status" className="text-sm text-destructive">
          {copy.wordsOnly}
        </p>
      )}
    </Field>
  );
}

export function SourcePicker({ value, onChange, viewer, capabilities }: Props) {
  const copy = sourceCopy[getLocale()];
  const [draft, setDraft] = useState<Kind | ''>(value?.kind ?? '');
  const options = sources(viewer, capabilities);
  if (!options.length) return <p role="status">{choiceCopy[getLocale()].noSource}</p>;
  const active = value?.kind ?? draft;
  const kind = active && options.includes(active) ? active : '';
  const items = options.map((value) => ({ value, label: sourceLabel(value) }));
  function update(source: ReadingSource | null) {
    setDraft(kind);
    onChange(source);
  }
  return (
    <div className="grid min-w-0 gap-3">
      <ChoiceField<Kind | ''>
        label={copy.lookIn}
        items={[{ value: '', label: copy.choose }, ...items]}
        value={kind}
        wrap
        disabled={!items.length}
        onValueChange={(next) => {
          if (kind === next) return;
          setDraft(next);
          onChange(
            next === '' || next === 'collection' || next === 'series' || next === 'editions' ? null : { kind: next },
          );
        }}
      />
      {kind === 'catalogue' && <CatalogueSource value={value} onChange={update} />}
      {kind === 'collection' && <CollectionSource value={value} viewer={viewer} onChange={update} />}
      {(kind === 'series' || kind === 'editions') && (
        <BookSource key={kind} kind={kind} value={value?.kind === kind ? value : null} onChange={update} />
      )}
      {(kind === 'stalled' || kind === 'continuations') && (
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {kind === 'stalled' ? copy.inactive : copy.nextVolume}
        </p>
      )}
    </div>
  );
}
