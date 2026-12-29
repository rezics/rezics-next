import { pickText } from '@rezics/composition';
import { catalogueWatchUrl, catalogueWebUrl } from '@rezics/definitions/contract';
import type { PropertyDefinition } from '@rezics/definitions';
import { Button } from '@rezics/ui/shadcn/button';
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import { LANGUAGE_PROPERTY, languageName } from '../../subject/language';
import { creationStatement, editableScalar } from './statement-editor';
import { fallbackFieldName } from './field-name';
import type { SnakInput, StatementInput, StatementScalarRead } from './statement-editor-contract';
import { PartValue, isolatedStatementReading } from './statement-reading';
import { StatementReferenceGroups } from './statement-reference-groups';

export const InitialFieldCheck = createContext<{
  check: () => Promise<void>;
  retry: RefObject<HTMLButtonElement | null>;
  pending: boolean;
  failed: boolean;
  disabled: boolean;
} | null>(null);

/** A label can outlive a menu entry, but only on the same local row. */
export function InitialFieldName({
  property,
  read,
  locale,
}: {
  property: string;
  read: StatementScalarRead;
  locale: string;
}) {
  const labels = read.release.properties[property]?.labels;
  const [last, setLast] = useState({ property, labels });
  if (last.property !== property || (labels && labels !== last.labels)) setLast({ property, labels });
  const fallback = fallbackFieldName(property, locale);
  if (!labels && fallback !== property) return fallback;
  const name = pickText(labels ?? (last.property === property ? last.labels : undefined) ?? {}, locale);
  return name.text ? <span lang={name.lang ?? undefined}>{name.text}</span> : fallback;
}

/** Only local inputs and their field descriptors. Never reconstruct a linked subject or display an unknown object. */
function DraftPartValue({
  part,
  field,
  locale,
}: {
  part: SnakInput;
  field: PropertyDefinition | undefined;
  locale: string;
}) {
  const property = part.property.id;
  const value = part.value.type === 'value' ? part.value.content : undefined;
  const hidden = (
    <span className="text-muted-foreground">{m.initial_field_hidden({}, { locale: locale as never })}</span>
  );
  if (field?.disclosure || field?.relation) return hidden;
  if ((property === LANGUAGE_PROPERTY || property === 'schema:subtitleLanguage') && typeof value === 'string') {
    const name = languageName(value, locale);
    return name ? (
      <span>
        {name} <bdi className="text-sm text-muted-foreground">({value})</bdi>
      </span>
    ) : (
      hidden
    );
  }
  if (property === 'rezics:watchUrl')
    return typeof value === 'string' && catalogueWatchUrl(value) ? <bdi>{value}</bdi> : hidden;
  if (field?.datatype === 'url' || property === 'schema:url')
    return typeof value === 'string' && catalogueWebUrl(value) ? <bdi>{value}</bdi> : hidden;
  if (!editableScalar(field)) return hidden;
  const read = { release: { types: {}, properties: { [property]: field } }, public: { related: {} } };
  return <PartValue part={part} read={read} locale={locale} reading={isolatedStatementReading} />;
}

/** Keep just this row's last admitted descriptors. Only the caller's current admission can restore editing. */
export function InitialStatement({
  id,
  statement,
  read,
  locale,
  admitted,
  children,
}: {
  id: string;
  statement: StatementInput | SnakInput;
  read: StatementScalarRead;
  locale: string;
  admitted: boolean;
  children: ReactNode;
}) {
  const check = useContext(InitialFieldCheck);
  const previous = useRef<Record<string, PropertyDefinition>>({});
  useLayoutEffect(() => {
    if (!admitted) return;
    const fields: Record<string, PropertyDefinition> = {};
    const parts =
      'references' in statement
        ? [statement, ...(statement.qualifiers ?? []), ...statement.references.flatMap((reference) => reference.parts)]
        : [statement];
    for (const part of parts) {
      const field = read.release.properties[part.property.id];
      if (field) fields[part.property.id] = field;
    }
    previous.current = fields;
  }, [admitted, read.release, statement]);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (admitted) setChecked(false);
    const source = opener.current;
    if (!source || checking || check?.pending) return;
    opener.current = null;
    const doc = source.ownerDocument;
    if (doc.activeElement !== doc.body && doc.activeElement !== source) return;
    const target = doc.getElementById(id);
    if (!target || target.closest('[inert], [hidden]')) return;
    if (check?.failed) {
      opener.current = check.retry.current;
      opener.current?.focus();
    } else if (admitted) {
      const control =
        target.querySelector<HTMLElement>('input:not(:disabled, [type=hidden])') ??
        target.querySelector<HTMLElement>('[role=combobox]:not(:disabled)') ??
        target;
      control.focus();
      control.scrollIntoView?.({ block: 'center' });
    } else {
      target.querySelector('button')?.focus();
      setChecked(true);
    }
  }, [checking, check?.pending, check?.failed, check?.retry, admitted, id]);
  if (admitted) return children;
  const o = { locale: locale as never };
  // Some editors start with an empty URL part. It is not evidence.
  const entered = 'references' in statement ? creationStatement(statement) : undefined;
  const value = (part: SnakInput) => {
    const property = part.property.id;
    const current = read.release.properties[property];
    if (current?.disclosure) return <span>{m.initial_field_hidden({}, o)}</span>;
    return <DraftPartValue part={part} field={previous.current[property] ?? current} locale={locale} />;
  };
  const label = (property: string) => {
    const name = pickText((previous.current[property] ?? read.release.properties[property])?.labels ?? {}, locale);
    return { text: name.text || fallbackFieldName(property, locale), lang: name.lang };
  };
  return (
    <div id={id} data-withdrawn-field tabIndex={-1} className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <p className="font-medium">{value(statement)}</p>
      {entered?.qualifiers?.map((part, index) => (
        <p key={index} className="text-sm">
          {label(part.property.id).text} {value(part)}
        </p>
      ))}
      {entered && (
        <StatementReferenceGroups
          references={entered.references}
          label={label}
          value={value}
          locale={locale}
          showPropertyIds={false}
        />
      )}
      <p role="status" className="text-sm">
        {checking
          ? m.catalogue_create_loading({}, o)
          : checked
            ? m.initial_field_still_unavailable({}, o)
            : entered
              ? m.initial_field_unavailable({}, o)
              : m.initial_part_unavailable({}, o)}
      </p>
      {check && !check.failed && (
        <Button
          type="button"
          className="ui-control"
          variant="outline"
          disabled={checking || check.pending || check.disabled}
          onClick={async (event) => {
            if (checking || check.pending || check.disabled) return;
            opener.current = event.currentTarget;
            setChecking(true);
            await check.check();
            setChecking(false);
          }}
        >
          {m.initial_field_check({}, o)}
        </Button>
      )}
    </div>
  );
}
