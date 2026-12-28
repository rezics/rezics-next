import { mapPicker } from '../../search/picker-suggestions';
import { firstStatementControl } from './statement-focus';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { Release } from '@rezics/definitions';
import { pickText } from '@rezics/composition';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { EntityPicker, type EntityPickerSearch, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { DefinitionMeaning } from './definition-meaning';
import { emptyCreationStatement, type SnakInput, type StatementInput } from './statement-editor';
import { StatementFields, statementHolderKey, type StatementFieldsRead } from './statement-editor-view';
import { controlId } from './statement-validation-presentation';
import {
  publicationFactId,
  publicationWorkId,
  type PublicationCorrection,
  type PublicationFactRow,
} from './publication-editor-guidance';
import { publicationTarget, type PublicationProfile } from './publication-editor';

const actionClassName = 'ui-control text-center';
const selectClassName =
  'w-full min-w-0 max-w-full whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:min-w-0';
const labelClassName = 'min-w-0 max-w-full flex-wrap [overflow-wrap:anywhere]';
const linkClassName = 'inline-flex max-w-full items-center underline [overflow-wrap:anywhere]';

function hasContent(value: unknown): boolean {
  if (typeof value === 'string') return !!value.trim();
  if (value == null) return false;
  if (typeof value === 'object') return Object.values(value).some(hasContent);
  return true;
}

function ItemValue({
  id,
  address = 'fact',
  part,
  release,
  locale,
  search,
  picked,
  disabled,
  admit,
  change,
}: {
  id: string;
  address?: string;
  part: SnakInput;
  release: Release;
  locale: string;
  search: EntityPickerSearch;
  picked: Record<string, EntityPickerSubject>;
  disabled: boolean;
  admit: (type: string) => boolean;
  change: (value: SnakInput['value'], item?: EntityPickerSubject) => void;
}) {
  const content = part.value.type === 'value' && typeof part.value.content === 'string' ? part.value.content : '';
  const selected = content ? picked[content] : undefined;
  return (
    <div id={controlId(id, address, 'value')}>
      <EntityPicker
        label={pickText(release.properties[part.property.id]?.labels ?? {}, locale).text}
        disabled={disabled}
        value={
          selected && selected.id === content
            ? [selected]
            : content
              ? [
                  {
                    id: content,
                    title: m.subject_value_unlabelled({}, { locale: locale as never }),
                    types: [],
                    typeLabel: '',
                    cover: null,
                  },
                ]
              : []
        }
        src={coverSrc}
        search={mapPicker(search, (items) => items.filter((item) => item.types.some(admit)))}
        onValueChange={(items) => change({ type: 'value', content: items[0]?.id ?? '' }, items[0])}
      />
    </div>
  );
}

function FactRemoval({
  rowKey,
  populated,
  disabled,
  locale,
  onRemove,
}: {
  rowKey: string;
  populated: boolean;
  disabled: boolean;
  locale: string;
  onRemove: () => void;
}) {
  const o = { locale: locale as never };
  const [confirming, setConfirming] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const current = useRef({ rowKey, disabled, onRemove });
  current.current = { rowKey, disabled, onRemove };
  useLayoutEffect(() => {
    if (disabled) return;
    if (confirming) cancel.current?.focus();
    else if (restoreFocus.current) {
      trigger.current?.focus();
      restoreFocus.current = false;
    }
  }, [confirming, disabled]);
  function cancelRemoval() {
    restoreFocus.current = true;
    setConfirming(false);
  }
  function remove() {
    const section = holder.current?.closest('fieldset');
    if (current.current.disabled || current.current.rowKey !== rowKey || !section?.isConnected) return;
    const controls = [
      ...(section.closest('form')?.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex="0"]') ??
        []),
    ];
    const first = controls.findIndex((control) => section.contains(control));
    const last = controls.findLastIndex((control) => section.contains(control));
    [...controls.slice(last + 1), ...controls.slice(0, first).reverse()]
      .find(
        (control) =>
          !control.matches(':disabled, [aria-disabled="true"], [type="hidden"]') &&
          !control.closest('[hidden], [inert]'),
      )
      ?.focus();
    current.current.onRemove();
  }
  return (
    <div ref={holder}>
      {confirming ? (
        <div
          role="group"
          aria-label={m.candidate_confirm_title({ action: m.relation_remove({}, o) }, o)}
          className="space-y-2"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              cancelRemoval();
            }
          }}
        >
          <p>{m.candidate_confirm_title({ action: m.relation_remove({}, o) }, o)}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              ref={cancel}
              className={actionClassName}
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={cancelRemoval}
            >
              {m.candidate_cancel({}, o)}
            </Button>
            <Button
              className={actionClassName}
              type="button"
              variant="destructive"
              disabled={disabled}
              onClick={remove}
            >
              {m.relation_remove({}, o)}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          ref={trigger}
          className={actionClassName}
          type="button"
          variant="ghost"
          disabled={disabled}
          onClick={() => (populated ? setConfirming(true) : remove())}
        >
          {m.relation_remove({}, o)}
        </Button>
      )}
    </div>
  );
}

export function PublicationFacts({
  id,
  work,
  workTitle,
  workDetail,
  relation,
  workLink,
  facts,
  profile,
  currentProfile,
  release,
  locale,
  search,
  picked,
  disabled,
  reviewDefinitions,
  guideReturn,
  onWorkChange,
  onFactsChange,
  onPicked,
  onFieldChoice,
  field,
  errors,
}: {
  id: string;
  work: string;
  workTitle: string;
  workDetail: string;
  relation: string;
  workLink: StatementInput;
  facts: PublicationFactRow[];
  profile: PublicationProfile;
  currentProfile?: PublicationProfile | undefined;
  release: Release;
  locale: string;
  search: EntityPickerSearch;
  picked: Record<string, EntityPickerSubject>;
  disabled: boolean;
  reviewDefinitions: boolean;
  guideReturn: string;
  onWorkChange: (statement: StatementInput) => void;
  onFactsChange: (facts: PublicationFactRow[]) => void;
  onPicked: (id: string, item?: EntityPickerSubject) => void;
  onFieldChoice: (property: string) => void;
  field: string;
  errors: PublicationCorrection[];
}) {
  const sectionErrors = (sectionId: string) =>
    errors.flatMap((error) =>
      error.target && (error.target === sectionId || error.target.startsWith(`${sectionId}-`))
        ? [{ id: error.id, target: error.target, label: error.label, instruction: error.instruction }]
        : [],
    );
  const o = { locale: locale as never };
  const name = (property: string) => pickText(release.properties[property]?.labels ?? {}, locale).text;
  const context: StatementFieldsRead = {
    release,
    source: null,
    public: {
      related: {
        ...Object.fromEntries(
          Object.values(picked).map((item) => [
            item.id,
            { labels: { [locale]: item.title }, type: item.types[0] ?? '' },
          ]),
        ),
        [work]: { labels: workTitle ? { [locale]: workTitle } : {}, type: '' },
      },
      subject: { type: profile.id },
    },
  };
  const pendingFocus = useRef<{ row: PublicationFactRow; trigger: HTMLButtonElement } | undefined>(undefined);
  useLayoutEffect(() => {
    const intent = pendingFocus.current;
    if (!intent) return;
    pendingFocus.current = undefined;
    if (!intent.trigger.isConnected || document.activeElement !== intent.trigger) return;
    const section = document.getElementById(publicationFactId(id, intent.row.key));
    if (section) firstStatementControl(section)?.focus();
  });
  const admit = (property: string, type: string) => publicationTarget(release, type, property);
  const itemControl = (sectionId: string, statement: StatementInput, change: (next: StatementInput) => void) =>
    release.properties[statement.property.id]?.datatype === 'wikibase-item' ||
    release.properties[statement.property.id]?.relation ? (
      <ItemValue
        id={sectionId}
        part={statement}
        release={release}
        locale={locale}
        search={search}
        picked={picked}
        disabled={disabled}
        admit={(type) => admit(statement.property.id, type)}
        change={(value, item) => {
          if (item) onPicked(item.id, item);
          else if (statement.value.type === 'value' && typeof statement.value.content === 'string')
            onPicked(statement.value.content);
          change({ ...statement, value });
        }}
      />
    ) : undefined;
  const partControl = (sectionId: string) => (part: SnakInput, change: (value: SnakInput['value']) => void) =>
    release.properties[part.property.id]?.datatype === 'wikibase-item' ? (
      <ItemValue
        id={sectionId}
        address={`part-${statementHolderKey(part) ?? ''}`}
        part={part}
        release={release}
        locale={locale}
        search={search}
        picked={picked}
        disabled={disabled}
        admit={(type) => admit(part.property.id, type)}
        change={(value, item) => {
          if (item) onPicked(item.id, item);
          change(value);
        }}
      />
    ) : undefined;
  const unsupported = (property: string) => reviewDefinitions && !currentProfile?.fields.includes(property);
  const fields = (readFields: string[]) =>
    readFields.filter(
      (property) =>
        release.properties[property]?.multivalued || !facts.some((row) => row.statement.property.id === property),
    );
  const populated = (statement: StatementInput) =>
    statement.value.type !== 'value' ||
    hasContent(statement.value.content) ||
    !!statement.qualifiers?.some((part) => part.value.type !== 'value' || hasContent(part.value.content)) ||
    statement.references.some((reference) =>
      reference.parts.some((part) => part.value.type !== 'value' || hasContent(part.value.content)),
    );
  return (
    <>
      <ContentItemFrame as="div" className="min-w-0 rounded-none border-t border-border bg-transparent pt-5">
        <FieldSet disabled={disabled} className="min-w-0 gap-3">
          <FieldLegend className="max-w-full">
            <ContentItemHeading level={3} className="text-xl font-semibold [overflow-wrap:anywhere]">
              {m.publication_work_link({}, o)}
            </ContentItemHeading>
          </FieldLegend>
          <section
            id={publicationWorkId(id)}
            tabIndex={-1}
            data-publication-property={relation}
            className="min-w-0 space-y-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring"
          >
            <StatementFields
              creation
              localDraft
              stablePartAddresses
              draft={workLink}
              current={context}
              locale={locale}
              feedback={{ id: publicationWorkId(id), errors: sectionErrors(publicationWorkId(id)) }}
              guideReturn={guideReturn}
              heading="h4"
              valueControl={
                <p id={controlId(publicationWorkId(id), 'fact', 'value')} className="text-sm">
                  {workTitle ? (
                    <bdi>{workTitle}</bdi>
                  ) : (
                    <bdi dir="ltr" className="font-mono">
                      {work}
                    </bdi>
                  )}
                  {workDetail && <bdi className="block text-muted-foreground">{workDetail}</bdi>}
                </p>
              }
              partControl={partControl(publicationWorkId(id))}
              change={(next) =>
                onWorkChange({
                  ...next,
                  property: { id: relation },
                  value: { type: 'value', content: work },
                  rank: 'normal',
                })
              }
            />
          </section>
        </FieldSet>
      </ContentItemFrame>
      {facts.map((row) => {
        const property = row.statement.property.id;
        const sectionId = publicationFactId(id, row.key);
        const withdrawn = unsupported(property);
        return (
          <ContentItemFrame
            as="div"
            key={row.key}
            className="min-w-0 rounded-none border-t border-border bg-transparent pt-5"
          >
            <FieldSet
              id={sectionId}
              data-publication-property={property}
              disabled={disabled}
              tabIndex={-1}
              className="min-w-0 gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <FieldLegend className="max-w-full">
                <ContentItemHeading level={3} className="text-base font-semibold [overflow-wrap:anywhere]">
                  {name(property) || m.correction_preserved({}, o)}
                </ContentItemHeading>
              </FieldLegend>
              {withdrawn ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    <DefinitionMeaning values={release.properties[property]?.descriptions} locale={locale} />
                  </p>
                  <FieldError>{m.publication_choice_review({}, o)}</FieldError>
                  <details>
                    <NativeDisclosureSummary className={linkClassName}>
                      {m.publication_staged_value({}, o)}
                    </NativeDisclosureSummary>
                    <pre className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                      {JSON.stringify(row.statement, null, 2)}
                    </pre>
                  </details>
                </>
              ) : (
                <StatementFields
                  heading="parent"
                  localDraft
                  stablePartAddresses
                  draft={row.statement}
                  current={context}
                  locale={locale}
                  feedback={{ id: sectionId, errors: sectionErrors(sectionId) }}
                  guideReturn={guideReturn}
                  valueControl={itemControl(sectionId, row.statement, (next) =>
                    onFactsChange(
                      facts.map((entry) => (entry.key === row.key ? { ...entry, statement: next } : entry)),
                    ),
                  )}
                  partControl={partControl(sectionId)}
                  change={(next) =>
                    onFactsChange(
                      facts.map((entry) =>
                        entry.key === row.key ? { ...entry, statement: { ...next, rank: 'normal' } } : entry,
                      ),
                    )
                  }
                />
              )}
              <FactRemoval
                rowKey={row.key}
                locale={locale}
                populated={populated(row.statement)}
                disabled={disabled}
                onRemove={() => onFactsChange(facts.filter((entry) => entry.key !== row.key))}
              />
            </FieldSet>
          </ContentItemFrame>
        );
      })}
      <ContentItemFrame as="div" className="min-w-0 rounded-none border-t border-border bg-transparent pt-5">
        <FieldSet disabled={disabled} className="min-w-0 flex-row flex-wrap items-end gap-3">
          <FieldLegend className="sr-only">{m.publication_field({}, o)}</FieldLegend>
          <Field className="min-w-0 basis-full sm:flex-1 sm:basis-64">
            <FieldLabel className={labelClassName} htmlFor={`${id}-field`}>
              {m.publication_field({}, o)}
            </FieldLabel>
            <Select
              value={field === '' ? null : field}
              onValueChange={(nextSelectValue) => onFieldChoice(nextSelectValue ?? '')}
            >
              <SelectTrigger className={selectClassName} id={`${id}-field`}>
                <SelectValue>{field ? name(field) || field : m.correction_choose({}, o)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={null} data-value="">
                    {m.correction_choose({}, o)}
                  </SelectItem>
                  {fields(currentProfile?.fields ?? profile.fields).map((property) => (
                    <SelectItem
                      className="[&>span]:min-w-0 [&>span]:shrink [&>span]:whitespace-normal [overflow-wrap:anywhere]"
                      key={property}
                      value={property}
                      data-value={property}
                    >
                      {name(property) || property}
                    </SelectItem>
                  ))}
                  {field && currentProfile && !currentProfile.fields.includes(field) && (
                    <SelectItem value={field} data-value={field} disabled>
                      {name(field) || field}
                    </SelectItem>
                  )}
                </SelectGroup>
              </SelectContent>
            </Select>
            {field && currentProfile && !currentProfile.fields.includes(field) && (
              <FieldError>{m.publication_choice_review({}, o)}</FieldError>
            )}
          </Field>
          <Button
            className={actionClassName}
            type="button"
            variant="outline"
            disabled={
              disabled ||
              !field ||
              !currentProfile?.fields.includes(field) ||
              (!release.properties[field]?.multivalued && facts.some((row) => row.statement.property.id === field))
            }
            onBlur={(event) => {
              if (pendingFocus.current?.trigger === event.currentTarget) pendingFocus.current = undefined;
            }}
            onClick={(event: MouseEvent<HTMLButtonElement>) => {
              if (
                !field ||
                !currentProfile?.fields.includes(field) ||
                (!release.properties[field]?.multivalued && facts.some((row) => row.statement.property.id === field))
              )
                return;
              const row: PublicationFactRow = {
                key: crypto.randomUUID(),
                statement: emptyCreationStatement(field, release),
              };
              if (event.detail === 0) pendingFocus.current = { row, trigger: event.currentTarget };
              onFactsChange([...facts, row]);
              onFieldChoice('');
            }}
          >
            {m.correction_add({}, o)}
          </Button>
        </FieldSet>
      </ContentItemFrame>
    </>
  );
}
