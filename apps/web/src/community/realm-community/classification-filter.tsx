import { EntityPicker, entityPickerDistinctions, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Label } from '@rezics/ui/shadcn/label';
import { searchContentSubjects } from '../../threads/content-subject-search';
import { replyLabel } from '../../threads/discussion-activity';
import type { CommunityVisitApplication } from '../contract/visit';
import { ChoiceField } from '@rezics/ui/choice-field';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { FilterButton } from '@rezics/ui/filter-panel';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { cn } from '@rezics/ui/utils';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { useId, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { choiceIds, managedHref, type ManagedFilters } from './managed-address';
import {
  canFilterEmpty,
  canIncludeDescendants,
  type ClassificationLabel,
  type ManagedPage,
} from './classification-labels';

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

type FilterProps = {
  page: ManagedPage;
  labels: Map<string, ClassificationLabel>;
  query: ManagedFilters;
  path: string;
  coverSrc: CommunityVisitApplication['coverSrc'];
};

export function ClassificationFilter(props: FilterProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [episode, restart] = useState(0);
  const id = useId();
  const { query } = props;
  const count =
    choiceIds(query.filters).length +
    [query.subjectId, query.emptyFieldId, query.questionsOnly, query.replyStatus, query.answerStatus].filter(Boolean)
      .length;
  return (
    <>
      <FilterButton
        ref={trigger}
        label={m.collection_filters()}
        count={count ? count.toLocaleString(getLocale()) : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-history-return-key="filter"
        onClick={() => {
          restart(episode + 1);
          setOpen(true);
        }}
      />
      <ResponsiveDialog
        id={id}
        open={open}
        onOpenChange={setOpen}
        finalFocus={() => trigger.current ?? false}
        title={m.collection_filters()}
        description={m.rcm_filter_detail()}
        closeLabel={m.rcm_close()}
      >
        {episode > 0 ? <FilterDraft key={episode} {...props} /> : null}
      </ResponsiveDialog>
    </>
  );
}

export function optionPath(option: ClassificationLabel, descriptionId?: string) {
  return (
    <span className="min-w-0 wrap-anywhere">
      {option.path.length > 1 ? (
        <span className="text-muted-foreground">
          <bdi>{option.path.slice(0, -1).join(' › ')}</bdi>
          {' › '}
        </span>
      ) : null}
      <bdi className="underline-offset-2 group-hover/option:underline group-aria-[current=page]/option:underline group-aria-[current=page]/option:decoration-2">
        {option.value}
      </bdi>
      {option.description ? (
        <bdi id={descriptionId} className="mt-0.5 block text-xs font-normal text-muted-foreground">
          {option.description}
        </bdi>
      ) : null}
    </span>
  );
}

/** Restore the same distinction on the opening chip and when reopening its picker. */
export function openingFilterSubject({ page, labels, query }: Pick<FilterProps, 'page' | 'labels' | 'query'>) {
  if (!query.subjectId) return;
  const ids = new Set([...labels.values()].map((item) => item.subject?.id));
  ids.add(query.subjectId);
  const subjects = page.subjects
    .filter((subject) => ids.has(subject.id))
    .map((subject) => ({
      id: subject.id,
      title: subject.name,
      types: [subject.type],
      typeLabel: page.typeLabels?.[subject.type] ?? subject.type,
      cover: null,
    }));
  const chosen = subjects.find((subject) => subject.id === query.subjectId);
  if (!chosen) return;
  const distinction = entityPickerDistinctions(subjects).get(chosen.id);
  const name = distinction
    ? [chosen.title, chosen.typeLabel, distinction.preview?.text].filter(Boolean).join(' · ')
    : chosen.title;
  return { name, item: { ...chosen, ...(distinction ? { distinction } : {}) } };
}

function FilterDraft({ page, labels, query, path, coverSrc }: FilterProps) {
  const picker = useId();
  const [linked, link] = useState<EntityPickerSubject[]>(() => {
    const selected = openingFilterSubject({ page, labels, query });
    return selected ? [selected.item] : [];
  });
  const [questionsOnly, questions] = useState(!!query.questionsOnly);
  const [answerStatus, status] = useState(query.answerStatus);
  const [replyStatus, replies] = useState(query.replyStatus);
  const [selected, select] = useState(() => choiceIds(query.filters));
  const [descendants, include] = useState(!!query.descendants);
  const [any, matchAny] = useState(!!query.match);
  const [empty, without] = useState(query.emptyFieldId ?? '');
  const offerDescendants = canIncludeDescendants(query, selected, labels);
  const emptyFields = page.fields.filter((field) => canFilterEmpty(field, labels));
  function toggle(key: string, checked: boolean) {
    if (checked && labels.get(key)?.field.id === empty) without('');
    select(checked ? [...selected, key] : selected.filter((item) => item !== key));
  }
  const href = managedHref(path, {
    ...(query.query ? { query: query.query } : {}),
    ...(selected.length ? { filters: selected.join(',') } : {}),
    ...(selected.length > 1 && any ? { match: 'any' } : {}),
    ...(offerDescendants && descendants ? { descendants: 'yes' } : {}),
    ...(empty ? { emptyFieldId: empty } : {}),
    ...(linked[0] ? { subjectId: linked[0].id } : {}),
    ...(query.sort ? { sort: query.sort } : {}),
    ...(questionsOnly ? { questionsOnly: 'yes' } : {}),
    ...(answerStatus ? { answerStatus } : {}),
    ...(replyStatus ? { replyStatus } : {}),
  });
  return (
    <div className="min-w-0 space-y-3 [&_input]:scroll-mb-24 [&_button]:scroll-mb-24">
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
                  {optionPath(option)}
                </Toggle>
              );
            })}
          </fieldset>
        );
      })}
      {selected.length >= 32 ? <p className="text-sm text-muted-foreground">{m.rcm_filter_limit()}</p> : null}
      {offerDescendants ? (
        <Toggle checked={descendants} change={include}>
          {m.rcm_descendants()}
        </Toggle>
      ) : null}
      {selected.length > 1 ? (
        <Toggle checked={any} change={matchAny}>
          {m.rcm_any()}
        </Toggle>
      ) : null}
      <Toggle checked={questionsOnly} change={questions}>
        {m.board_discussion_questions_only()}
      </Toggle>
      <ChoiceField
        label={page.supportsAnswerStatus ? m.discussion_reply_filter() : m.board_question_filter()}
        wrap
        value={replyStatus === 'answered' ? 'accepted' : (replyStatus ?? answerStatus ?? '')}
        items={[
          { value: '', label: m.rcm_no_exclusion() },
          { value: 'no-replies', label: m.discussion_no_replies() },
          { value: 'unaccepted', label: replyLabel('unaccepted', page.supportsAnswerStatus) },
          ...(page.supportsAnswerStatus
            ? [
                { value: 'accepted', label: m.rcm_accepted() },
                { value: 'no-accepted-answer', label: m.rcm_unaccepted() },
              ]
            : []),
        ]}
        onValueChange={(value) => {
          status(value === 'accepted' || value === 'no-accepted-answer' ? value : undefined);
          replies(value === 'no-replies' || value === 'unaccepted' ? value : undefined);
        }}
      />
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
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-4 border-t border-border bg-background py-3 shadow-[0_max(1.5rem,env(safe-area-inset-bottom))_0_var(--background)]">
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
  );
}
