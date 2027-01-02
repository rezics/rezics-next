import { FILTER_LIMITS } from '@rezics/filter';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useId, useMemo, useState } from 'react';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { contentSubjectPreset, searchContentSubjects } from '../../threads/content-subject-search';
import { conditionEntityPicker } from '../condition-entity';
import type { ConditionMetadata } from '../contracts/condition-metadata';
import { mapPicker } from '../picker-suggestions';
import { searchSessionOwner } from '../search-session-owner';
import { releasedTargets } from './relation-model';

/** Use the native bounded picker and preserve its complete search, including for broad structural targets. */
export function EventSubjectPicker(props: {
  label: string;
  locale: string;
  metadata: ConditionMetadata;
  targets: readonly string[];
  value?: string | undefined;
  disabled: boolean;
  onChange(item: EntityPickerSubject | undefined): void;
}) {
  const owner = searchSessionOwner(useSession());
  return <TargetPicker key={JSON.stringify([owner, props.locale, props.metadata.digest, props.targets])} {...props} />;
}

function TargetPicker({
  label,
  locale,
  metadata,
  targets,
  value,
  disabled,
  onChange,
}: Parameters<typeof EventSubjectPicker>[0]) {
  const id = useId();
  const [picked, setPicked] = useState<EntityPickerSubject>();
  const selection = picked && value === picked.id ? picked : undefined;
  const search = useMemo(() => {
    const released = releasedTargets(metadata, targets);
    if (released.length && released.length <= FILTER_LIMITS.in)
      return conditionEntityPicker(released, {
        locale,
        available: true,
        ...(metadata.digest && { release: metadata.digest }),
      });
    const allowed = new Set(released);
    return mapPicker(searchContentSubjects, (items) =>
      items.filter((item) => item.types.some((type) => allowed.has(type))),
    );
  }, [targets, metadata, locale]);
  useEffect(() => {
    if (!value || selection) return;
    const controller = new AbortController();
    void search(value, controller.signal).then(
      (rows) => {
        if (!controller.signal.aborted) setPicked(rows.find((row) => row.id === value));
      },
      () => {},
    );
    return () => controller.abort();
  }, [search, selection, value]);
  return (
    <Field className="min-w-0 gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <EntityPicker
        inputId={id}
        label={label}
        placeholder={m.board_preview_search()}
        value={value ? [selection ?? contentSubjectPreset(value, value)] : []}
        disabled={disabled}
        search={search}
        src={coverSrc}
        inlineResults
        onValueChange={([item]) => {
          setPicked(item);
          onChange(item);
        }}
      />
    </Field>
  );
}
