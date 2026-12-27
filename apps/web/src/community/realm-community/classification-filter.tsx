import type { DiscussionClassificationsPage } from '@rezics/client';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Label } from '@rezics/ui/shadcn/label';
import { searchContentSubjects } from '../../threads/content-subject-search';
import type { CommunityVisitApplication } from '../contract/visit';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { cn } from '@rezics/ui/utils';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { choiceIds, managedHref, type ManagedFilters } from './managed-address';
import type { ClassificationLabel } from './classification-labels';

function Toggle({
  checked,
  disabled,
  children,
  change,
}: {
  checked: boolean;
  disabled?: boolean;
  children: ReactNode;
  change: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <Field orientation="horizontal" className="min-h-11 min-w-0 gap-2">
      <Checkbox id={id} checked={checked} disabled={!!disabled} onCheckedChange={(value) => change(value === true)} />
      <FieldLabel
        htmlFor={id}
        className="min-h-11 min-w-0 flex-1 cursor-pointer items-center py-1 text-sm font-normal whitespace-normal wrap-anywhere"
      >
        {children}
      </FieldLabel>
    </Field>
  );
}

export function ClassificationFilter({
  page,
  labels,
  query,
  path,
  coverSrc,
}: {
  page: DiscussionClassificationsPage;
  labels: Map<string, ClassificationLabel>;
  query: ManagedFilters;
  path: string;
  coverSrc: CommunityVisitApplication['coverSrc'];
}) {
  const id = useId();
  const picker = useId();
  const [linked, link] = useState<EntityPickerSubject[]>(() =>
    page.subjects
      .filter((subject) => subject.id === query.subjectId)
      .map((subject) => ({
        id: subject.id,
        title: subject.name,
        types: [subject.type],
        typeLabel: subject.type,
        cover: null,
      })),
  );
  const [expanded, expand] = useState(false);
  const [selected, select] = useState(() => choiceIds(query.filters));
  const [descendants, include] = useState(!!query.descendants);
  const [any, matchAny] = useState(!!query.match);
  const [empty, without] = useState(query.emptyFieldId ?? '');
  const hasChildren = selected.some((key) =>
    page.fields.some((field) => field.options.some((option) => option.parentId === key && labels.has(option.id))),
  );
  const emptyFields = page.fields.filter((field) => field.options.every((option) => labels.has(option.id)));
  function toggle(key: string, checked: boolean) {
    if (checked && labels.get(key)?.field.id === empty) without('');
    select(checked ? [...selected, key] : selected.filter((item) => item !== key));
  }
  const href = managedHref(path, {
    ...(selected.length ? { filters: selected.join(',') } : {}),
    ...(selected.length > 1 && any ? { match: 'any' } : {}),
    ...(hasChildren && descendants ? { descendants: 'yes' } : {}),
    ...(empty ? { emptyFieldId: empty } : {}),
    ...(linked[0] ? { subjectId: linked[0].id } : {}),
    ...(query.sort ? { sort: query.sort } : {}),
  });
  return (
    <aside
      aria-label={m.collection_filters()}
      className="min-w-0 @3xl/discovery:col-start-2 @3xl/discovery:row-start-1"
    >
      <Button
        type="button"
        variant="outline"
        aria-expanded={expanded}
        aria-controls={id}
        className="ui-control w-full justify-start @3xl/discovery:hidden"
        onClick={() => expand(!expanded)}
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        {m.collection_filters()}
        <ChevronDown className={cn('ms-auto size-4', expanded && 'rotate-180')} aria-hidden />
      </Button>
      <div
        id={id}
        className={cn('min-w-0 space-y-3 pt-3 @3xl/discovery:block @3xl/discovery:pt-0', !expanded && 'hidden')}
      >
        {page.fields.map((field) => {
          const options = field.options.flatMap((option) => labels.get(option.id) ?? []);
          if (!options.length) return null;
          return (
            <fieldset key={field.id} className="min-w-0 border-b border-border pb-2">
              <legend className="mb-1 text-sm font-semibold wrap-anywhere">
                <bdi>{field.name}</bdi>
              </legend>
              {options.map((option) => {
                const checked = selected.includes(option.id);
                return (
                  <Toggle
                    key={option.id}
                    checked={checked}
                    disabled={!checked && selected.length >= 32}
                    change={(next) => toggle(option.id, next)}
                  >
                    <span className="min-w-0">
                      {option.path.length > 1 ? (
                        <span className="text-muted-foreground">
                          <bdi>{option.path.slice(0, -1).join(' › ')}</bdi>
                          {' › '}
                        </span>
                      ) : null}
                      <bdi>{option.value}</bdi>
                    </span>
                  </Toggle>
                );
              })}
            </fieldset>
          );
        })}
        {hasChildren ? (
          <Toggle checked={descendants} change={include}>
            {m.rcm_descendants()}
          </Toggle>
        ) : null}
        {selected.length > 1 ? (
          <Toggle checked={any} change={matchAny}>
            {m.rcm_any()}
          </Toggle>
        ) : null}
        {emptyFields.length ? (
          <ChoiceField
            label={m.rcm_without()}
            wrap
            value={empty}
            items={[
              { value: '', label: m.rcm_no_exclusion() },
              ...emptyFields.map((field) => ({ value: field.id, label: field.name })),
            ]}
            onValueChange={(value) => {
              without(value);
              select(selected.filter((item) => labels.get(item)?.field.id !== value));
            }}
          />
        ) : null}
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor={picker}>{m.rcm_linked()}</Label>
          <EntityPicker
            label={m.rcm_linked()}
            inputId={picker}
            src={coverSrc}
            value={linked}
            search={searchContentSubjects}
            onValueChange={(items) => link(items.slice(0, 1))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={href}
            data-history-return-key="filter"
            data-discovery-focus="results"
            className={cn(buttonVariants(), 'ui-control')}
          >
            {m.footprint_filter()}
          </a>
          <a
            href={managedHref(path)}
            data-history-return-key="clear"
            data-discovery-focus="results"
            className="inline-flex ui-control items-center text-sm underline underline-offset-4"
          >
            {m.board_discussion_reset()}
          </a>
        </div>
      </div>
    </aside>
  );
}
