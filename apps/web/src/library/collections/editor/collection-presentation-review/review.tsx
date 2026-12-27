import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { coverSrc } from '../../../../media/cover-src';
import { Cover, type CoverRatio, type CoverSummary } from '@rezics/ui/cover';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectLabel,
  SelectSeparator,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@rezics/ui/shadcn/select';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { pageText } from '../../../../features/pages/shared';
import { libraryTitleValue } from '../../../title';
import type { CollectionMember } from '../../../reads';
import type { CollectionComparisonDefinitions } from '../../collection-comparison/model';
import {
  collectionMemberRatio,
  type CollectionListPresentations,
  type CollectionPresentationData,
  type CollectionTypeOption,
} from '../../collection-presentation';
import {
  draftCoverPreview,
  loadedTypeContexts,
  loadedCoverOptions,
  presentationChanges,
  presentationTypeChoice,
} from './model';
import { TypeChoiceMeaning } from './choice-summary';
import { CoverComparison, LoadedCoverGallery } from './cover-review';
import { ReleasedTypeChoices } from './type-options';
import { LoadedOccurrencePreview } from './loaded-preview';

export type CollectionPresentationFieldsProps = {
  types: readonly CollectionTypeOption[] | null | undefined;
  kind: string | null;
  onKindChange: (kind: string | null) => void;
  coverMediaId: string | null;
  onCoverChange?: (id: string | null) => void;
  members?: readonly CollectionMember[];
  disabled?: boolean;
  savedKind?: string | null;
  savedCoverMediaId?: string | null;
  savedCover?: CoverSummary | null;
  savedCoverSource?: CollectionPresentationData['coverSource'];
  listPresentations?: CollectionListPresentations | undefined;
  comparisonDefinitions?: CollectionComparisonDefinitions | undefined;
  typeRatios?: Readonly<Record<string, string>> | undefined;
  firstPage?: boolean;
};

const selectClass = 'w-full min-w-0';

function CoverThumbnail({ cover, ratio }: { ratio: CoverRatio; cover: CoverSummary | null | undefined }) {
  if (!cover || cover.withheld) return null;
  return (
    <span className="block w-8 shrink-0">
      <Cover
        subject={{ id: cover.media, title: '', types: [] }}
        cover={cover}
        size="fill"
        src={coverSrc}
        ratio={ratio}
        decorative
      />
    </span>
  );
}

/** This region edits the existing metadata draft. Opening, closing and reviewing never submit the form. */
export function CollectionPresentationFields({
  types,
  kind,
  onKindChange,
  coverMediaId,
  onCoverChange,
  members = [],
  disabled = false,
  savedKind = kind,
  savedCoverMediaId = coverMediaId,
  savedCover = null,
  savedCoverSource,
  listPresentations,
  comparisonDefinitions,
  typeRatios,
  firstPage = true,
}: CollectionPresentationFieldsProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [handoffUnavailable, setHandoffUnavailable] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const kindControl = useRef<HTMLButtonElement>(null);
  const coverControl = useRef<HTMLButtonElement>(null);
  const focusAfterRender = useRef<'heading' | 'trigger' | 'kind' | 'cover' | null>(null);
  const coverOptions = loadedCoverOptions(members);
  const savedType = presentationTypeChoice(savedKind, savedKind, types, listPresentations);
  const draftType = presentationTypeChoice(savedKind, kind, types, listPresentations);
  const changes = presentationChanges({ kind: savedKind, coverMediaId: savedCoverMediaId }, { kind, coverMediaId });
  const coverPreview = draftCoverPreview({
    saved: savedCoverMediaId,
    selected: coverMediaId,
    nativeCover: savedCover,
    nativeSource: savedCoverSource,
    options: coverOptions,
  });

  useLayoutEffect(() => {
    const next = focusAfterRender.current;
    focusAfterRender.current = null;
    if (next === 'heading') heading.current?.focus();
    if (next === 'trigger') trigger.current?.focus();
    if (next === 'kind') kindControl.current?.focus();
    if (next === 'cover') coverControl.current?.focus();
  });

  function review() {
    focusAfterRender.current = 'heading';
    setHandoffUnavailable(false);
    setOpen(true);
  }
  function close(target: 'trigger' | 'kind' | 'cover' = 'trigger') {
    focusAfterRender.current = target;
    setHandoffUnavailable(false);
    setOpen(false);
  }
  function returnToSave() {
    // The page handles the save. This control returns focus to it.
    const form = trigger.current?.closest('form');
    const save = form?.ownerDocument.querySelector<HTMLButtonElement>(
      'button[type="submit"][form="collection-edit-form"]',
    );
    if (!save || save.disabled) {
      setHandoffUnavailable(true);
      return;
    }
    setOpen(false);
    setHandoffUnavailable(false);
    save.focus();
  }
  function changeKind(value: string | null) {
    if (!disabled) onKindChange(value);
  }
  function changeCover(value: string | null) {
    if (!disabled) onCoverChange?.(value);
  }

  const counts = new Map(
    loadedTypeContexts(members, types, listPresentations).types.map(({ type, occurrences }) => [type, occurrences]),
  );
  const released = (types ?? []).map((type) => ({
    value: type.id,
    label: type.label || m.collection_choice_type_unavailable(),
    count: counts.get(type.id) ?? 0,
  }));
  const present = released.filter((option) => option.count).sort((a, b) => b.count - a.count);
  const remaining = released.filter((option) => !option.count);
  const defaults = [
    { value: null, label: `${m.library_collection_auto()} · ${m.library_collection_mixed_label()}` },
    ...(kind && !types?.some((type) => type.id === kind)
      ? [{ value: kind, label: m.collection_choice_type_unavailable() }]
      : []),
  ];
  const collectionKindOptions = [...defaults, ...present, ...remaining];
  const ratio = collectionMemberRatio(kind ? { type: kind } : null, typeRatios, listPresentations);
  const automaticCover = savedCoverMediaId === null && savedCoverSource === 'member' ? savedCover : null;
  const collectionCoverOptions = [
    { value: null, label: m.library_collection_auto(), cover: automaticCover },
    ...(coverMediaId && !coverOptions.some((option) => option.mediaId === coverMediaId)
      ? [{ value: coverMediaId, cover: null, label: m.collection_choice_selected_cover_unavailable() }]
      : []),
    ...coverOptions.map((option) => ({
      value: option.mediaId,
      cover: option.cover,
      label: pageText(libraryTitleValue(option.subject.label), getLocale()).text,
    })),
  ];
  return (
    <section className="min-w-0 space-y-4 [overflow-wrap:anywhere]" data-collection-presentation-fields>
      <div className={onCoverChange ? 'grid max-w-3xl min-w-0 gap-4 sm:grid-cols-2' : 'min-w-0'}>
        <div className="min-w-0 space-y-2">
          <Field className="min-w-0 gap-2">
            <FieldLabel id={`${id}-type-label`} htmlFor={`${id}-type`}>
              {m.library_collection_kind()}
            </FieldLabel>
            <Select<string, false>
              items={collectionKindOptions}
              disabled={disabled}
              value={kind}
              onValueChange={changeKind}
            >
              <SelectTrigger
                ref={kindControl}
                id={`${id}-type`}
                aria-labelledby={`${id}-type-label`}
                aria-describedby={`${id}-type-help`}
                className={selectClass}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {defaults.map(({ value, label }) => (
                    <SelectItem key={value ?? ''} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
                {present.length > 0 ? (
                  <SelectGroup>
                    <SelectLabel>{m.library_subject_chooser_types()}</SelectLabel>
                    {present.map(({ value, label, count }) => (
                      <SelectItem key={value} value={value}>
                        {label} · {count}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ) : null}
                {present.length && remaining.length ? <SelectSeparator /> : null}
                <SelectGroup>
                  {remaining.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <div id={`${id}-type-help`} className="space-y-2 text-sm text-muted-foreground">
            {types == null ? (
              <p role="status">{m.library_collection_types_unavailable()}</p>
            ) : types.length === 0 ? (
              <p>{m.collection_choice_no_released_types()}</p>
            ) : null}
            {draftType.availability === 'unavailable' ? (
              <p>{m.collection_choice_retained_type_help()}</p>
            ) : (
              <p>
                {kind === null ? m.collection_choice_automatic_type_help() : m.collection_choice_explicit_type_help()}
              </p>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap gap-2">
            {kind !== null ? (
              <Button
                type="button"
                variant="outline"
                className="ui-control text-start"
                disabled={disabled}
                onClick={() => changeKind(null)}
              >
                {m.collection_choice_reset_type()}
              </Button>
            ) : null}
            {changes.type && savedKind !== null ? (
              <Button
                type="button"
                variant="ghost"
                className="ui-control text-start"
                disabled={disabled}
                onClick={() => changeKind(savedKind)}
              >
                {m.collection_choice_restore_type()}
              </Button>
            ) : null}
          </div>
        </div>
        {onCoverChange ? (
          <div className="min-w-0 space-y-2">
            <Field className="min-w-0 gap-2">
              <FieldLabel id={`${id}-cover-label`} htmlFor={`${id}-cover`}>
                {m.subject_cover()}
              </FieldLabel>
              <Select<string, false>
                items={collectionCoverOptions}
                disabled={disabled}
                value={coverMediaId}
                onValueChange={changeCover}
              >
                <SelectTrigger
                  ref={coverControl}
                  id={`${id}-cover`}
                  aria-labelledby={`${id}-cover-label`}
                  aria-describedby={`${id}-cover-help`}
                  className="w-full min-w-0 data-[size=default]:h-auto"
                >
                  <CoverThumbnail
                    ratio={ratio}
                    cover={collectionCoverOptions.find((option) => option.value === coverMediaId)?.cover}
                  />
                  <SelectValue className="flex-1 text-start" />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {collectionCoverOptions.map(({ value, label, cover }) => (
                      <SelectItem key={value ?? ''} value={value}>
                        <span className="flex min-w-0 items-center gap-3 whitespace-normal">
                          <CoverThumbnail ratio={ratio} cover={cover} />
                          {label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <div id={`${id}-cover-help`} className="space-y-2 text-sm text-muted-foreground">
              {coverPreview.kind === 'unavailable' ? (
                <p role="status">
                  {coverPreview.state === 'retained'
                    ? m.collection_choice_saved_cover_outside_page()
                    : m.collection_choice_draft_cover_outside_page()}
                </p>
              ) : (
                <p>
                  {coverMediaId === null
                    ? m.collection_choice_automatic_cover_help()
                    : m.library_collection_cover_existing()}
                </p>
              )}
            </div>
            <div className="flex min-w-0 flex-wrap gap-2">
              {coverMediaId !== null ? (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control text-start"
                  disabled={disabled}
                  onClick={() => changeCover(null)}
                >
                  {m.collection_choice_reset_cover()}
                </Button>
              ) : null}
              {changes.cover && savedCoverMediaId !== null ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control text-start"
                  disabled={disabled}
                  onClick={() => changeCover(savedCoverMediaId)}
                >
                  {m.collection_choice_restore_cover()}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
      {onCoverChange ? (
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Button
            ref={trigger}
            type="button"
            variant="outline"
            className="ui-control text-start"
            aria-expanded={open}
            aria-controls={`${id}-review`}
            onClick={() => (open ? close() : review())}
            data-presentation-review-trigger
          >
            {open ? m.collection_choice_close_review() : m.collection_choice_review()}
          </Button>
          <span className="text-sm text-muted-foreground empty:hidden" role="status">
            {disabled
              ? m.collection_choice_locked_help()
              : changes.type || changes.cover
                ? m.collection_choice_unsaved_changes()
                : null}
          </span>
        </div>
      ) : null}
      {open && onCoverChange ? (
        <section
          id={`${id}-review`}
          aria-labelledby={`${id}-review-heading`}
          className="min-w-0 space-y-8 border-t border-border pt-6"
          data-presentation-review
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.defaultPrevented) {
              event.preventDefault();
              event.stopPropagation();
              close();
            }
          }}
        >
          <h3 ref={heading} id={`${id}-review-heading`} tabIndex={-1} className="font-semibold outline-none">
            {m.collection_choice_review_heading()}
          </h3>
          <section className="min-w-0 space-y-4" aria-labelledby={`${id}-type-comparison`} data-type-comparison>
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h4 id={`${id}-type-comparison`} className="min-w-0 font-semibold">
                {m.library_collection_kind()}
              </h4>
              <Button
                type="button"
                variant="outline"
                className="ui-control text-start"
                disabled={disabled}
                onClick={() => close('kind')}
                data-correct-presentation="type"
              >
                {m.collection_choice_correct_type()}
              </Button>
            </div>
            <div className="grid min-w-0 gap-x-6 gap-y-3 sm:grid-cols-2">
              <section
                className="grid min-w-0 gap-y-3 sm:row-span-4 sm:grid-rows-subgrid"
                aria-labelledby={`${id}-saved-type`}
                data-type-reading="saved"
              >
                <h5 id={`${id}-saved-type`} className="font-medium text-muted-foreground">
                  {m.collection_choice_saved_type()}
                </h5>
                <TypeChoiceMeaning choice={savedType} />
              </section>
              <section
                className="grid min-w-0 gap-y-3 border-t border-border pt-4 sm:row-span-4 sm:grid-rows-subgrid sm:border-t-0 sm:border-s sm:pt-0 sm:ps-6"
                aria-labelledby={`${id}-draft-type`}
                data-type-reading="draft"
              >
                <h5 id={`${id}-draft-type`} className="font-medium text-muted-foreground">
                  {m.collection_choice_draft_type()}
                </h5>
                <TypeChoiceMeaning choice={draftType} />
              </section>
            </div>
          </section>
          <ReleasedTypeChoices
            types={types}
            kind={kind}
            listPresentations={listPresentations}
            disabled={disabled}
            onChange={changeKind}
            name={`${id}-type-gallery`}
          />
          <CoverComparison
            savedCover={savedCover}
            savedCoverMediaId={savedCoverMediaId}
            savedKind={savedKind}
            draftKind={kind}
            savedSource={savedCoverSource}
            preview={coverPreview}
            listPresentations={listPresentations}
            scope={id}
            disabled={disabled}
            onCorrect={() => close('cover')}
          />
          <LoadedCoverGallery
            options={coverOptions}
            members={members}
            selected={coverMediaId}
            disabled={disabled}
            onChange={changeCover}
            listPresentations={listPresentations}
            groupName={`${id}-cover-gallery`}
            scope={id}
          />
          <LoadedOccurrencePreview
            members={members}
            types={types}
            listPresentations={listPresentations}
            comparisonDefinitions={comparisonDefinitions}
            typeRatios={typeRatios}
            scope={`${id}:occurrences`}
            firstPage={firstPage}
          />
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex min-w-0 flex-wrap gap-2">
              <Button type="button" variant="outline" className="ui-control" onClick={() => close()}>
                {m.collection_choice_return_editor()}
              </Button>
              <Button
                type="button"
                className="ui-control"
                disabled={disabled}
                onClick={returnToSave}
                data-review-return-save
              >
                {m.collection_choice_return_save()}
              </Button>
            </div>
            {handoffUnavailable ? (
              <p role="status" className="text-sm">
                {m.collection_choice_save_unavailable()}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}
    </section>
  );
}
