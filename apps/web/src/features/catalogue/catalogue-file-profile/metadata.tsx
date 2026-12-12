import { pickText } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { spoilerLevel } from '../../pages/shared';
import { SpoilerGate } from '../../pages/values';
import { exactFileItem } from '../catalogue-file-reader/model';
import { catalogueFileDestinationHref } from '../catalogue-file-reader/navigation';
import { specialistLink, specialistRow } from '../specialist-profile';
import { PartValue } from '../statement-editor-view';
import { StatementReferenceGroups } from '../statement-reference-groups';
import { hashProperty, historicalStatement, quantityDisplay, rawIdentifier } from './model';
import type { CatalogueFileRead, FileFact } from './read';

type Current = Extract<CatalogueFileRead, { ok: true }>;
type Statement = FileFact['statements'][number];

function FileValue({ statement, read, locale }: { statement: Statement; read: Current; locale: string }) {
  const o = { locale: locale as never };
  const { subject, related } = read.public;
  const historical = historicalStatement(statement, read.digest);
  const identifier =
    statement.property.id === hashProperty(read.release, subject.type) ? rawIdentifier(statement) : undefined;
  const quantity = quantityDisplay(statement, related, locale);
  const label = (id: string) => pickText(read.release.properties[id]?.labels ?? {}, locale);
  const value = (part: Statement | Statement['qualifiers'][number]) => {
    if (part.property.data_type !== 'wikibase-item' || part.value.type !== 'value')
      return <PartValue part={part} read={read} locale={locale} />;
    const item = exactFileItem(part, related);
    const name = pickText(item?.labels ?? {}, locale);
    if (!item || !name.text) return <span>{m.candidate_value_unavailable({}, o)}</span>;
    const href =
      !historical &&
      catalogueFileDestinationHref(subjectHref({ id: item.id, label: name.text }, locale).href, subject.id, locale);
    return href ? (
      <a href={href} lang={name.lang ?? undefined} className={specialistLink}>
        {name.text}
      </a>
    ) : (
      <span lang={name.lang ?? undefined}>{name.text}</span>
    );
  };
  const body = (
    <div className="min-w-0 space-y-1">
      {identifier ? (
        <>
          <code
            dir="ltr"
            className="block max-w-full select-text text-sm [overflow-wrap:anywhere]"
            data-raw={identifier.raw}
          >
            {identifier.display}
          </code>
          <p className="text-sm text-muted-foreground">{m.catalogue_file_hash_statement({}, o)}</p>
        </>
      ) : quantity ? (
        <p className="tabular-nums">
          {quantity.amount}
          {quantity.unit ? ` ${quantity.unit}` : ''}
        </p>
      ) : (
        value(statement)
      )}
      {historical && <p className="text-sm text-muted-foreground">{m.release_fidelity_historical({}, o)}</p>}
      {statement.qualifiers.map((part, index) => {
        const name = label(part.property.id);
        return (
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm" key={index}>
            <span className="text-muted-foreground" lang={name.lang ?? undefined}>
              {name.text || part.property.id}
            </span>
            {value(part)}
          </div>
        );
      })}
      {!!statement.references.length && (
        <NativeDisclosure label={m.correction_references({}, o)}>
          <StatementReferenceGroups references={statement.references} locale={locale} label={label} value={value} />
        </NativeDisclosure>
      )}
    </div>
  );
  return spoilerLevel(statement) > 0 ? (
    <SpoilerGate unmountOnHide label={m.subject_spoiler_show({}, o)} hideLabel={m.subject_spoiler_hide({}, o)}>
      {body}
    </SpoilerGate>
  ) : (
    body
  );
}

export function FileMetadata({ read, locale }: { read: Current; locale: string }) {
  const o = { locale: locale as never };
  const labels = {
    technical: m.catalogue_file_technical({}, o),
    language: m.catalogue_file_language({}, o),
    identifiers: m.catalogue_file_identifiers({}, o),
    facts: m.subject_details({}, o),
    group: m.catalogue_file_group({}, o),
    credits: m.catalogue_file_creator_credits({}, o),
  };
  const entries = Object.entries(labels).filter(([group]) => read.facts[group]?.length);
  if (!entries.length) return <p>{m.catalogue_file_empty({}, o)}</p>;
  return (
    <div className="min-w-0 space-y-4">
      {entries.map(([group, title]) => (
        <section key={group} data-slot={`catalogue-file-${group}`}>
          <h2 className="border-b border-border pb-2 text-base font-semibold">{title}</h2>
          <dl className="min-w-0 divide-y divide-border">
            {read.facts[group]!.map((fact) => (
              <div key={fact.property} className={specialistRow}>
                <dt className="text-sm text-muted-foreground" lang={fact.label.lang ?? undefined}>
                  {fact.label.text || fact.property}
                </dt>
                <dd className="min-w-0 space-y-3">
                  {fact.statements.map((statement) => (
                    <FileValue key={statement.id} statement={statement} read={read} locale={locale} />
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
