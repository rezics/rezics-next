import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { cn } from '@rezics/ui/utils';
import { pageDocumentReferences, pickText } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { defaultReader } from '../../../subject/reader';
import { CandidateValue } from '../../pages/scalar-value';
import { PlainLink, spoilerLevel, linkClass, linkColor } from '../../pages/shared';
import { LanguageTag, SpoilerBlur } from '../../pages/values';
import { personEvidenceFits, type PersonStatement } from './model';
import { factControl as control, FactInspectionEntry, useFactVisit } from '../people-facts/visit';
import { ProfilePassage } from '../../pages/showcase-people/presentation';
import { peopleOccupationConcept } from '../people-biography';
import type { ProfileReading as Reading } from './contract';

const options = (locale: string) => ({ locale: locale as never });
export { options as profileMessageOptions };

/** Every item, including a qualifier or citation, needs its own disclosed summary. */
function Value({ part, reading }: { part: PersonStatement | PersonStatement['qualifiers'][number]; reading: Reading }) {
  const { release, public: read, locale, link: Link = PlainLink } = reading;
  const unavailable = <span>{m.candidate_value_unavailable({}, options(locale))}</span>;
  const documentUnavailable = <span>{m.people_biography_unreadable({}, options(locale))}</span>;
  const definition = release.properties[part.property.id];
  if (!definition || definition.datatype !== part.property.data_type) return unavailable;
  if (
    part.property.data_type === 'document' &&
    part.value.type === 'value' &&
    (!('id' in part) || pageDocumentReferences(read.subject, [part.property.id], locale)[0]?.candidate !== part.id)
  )
    return documentUnavailable;
  if (part.value.type === 'value' && part.property.data_type === 'wikibase-item') {
    const id = part.value.content;
    if (typeof id !== 'string' || !Object.hasOwn(read.related, id)) return unavailable;
    const summary = read.related[id];
    if (!summary || !('labels' in summary)) return unavailable;
    const label = pickText(summary.labels ?? {}, locale);
    if (part.property.id === 'wdt:P106' && !peopleOccupationConcept(definition, summary.type ?? ''))
      return (
        <span lang={label.lang ?? undefined}>{label.text || m.subject_value_unlabelled({}, options(locale))}</span>
      );
    return (
      <Link
        className={cn(linkClass, linkColor, 'hover:underline')}
        href={subjectHref({ id, label: label.text }, locale).href}
      >
        <span lang={label.lang ?? undefined}>{label.text || m.subject_value_unlabelled({}, options(locale))}</span>
      </Link>
    );
  }
  const value = (
    <CandidateValue
      snak={part}
      related={read.related}
      subject={read.subject.id}
      documents={reading.documents}
      locale={locale}
      {...(part.property.data_type === 'document' ? { documentUnavailable } : {})}
      link={Link}
    />
  );
  return part.property.data_type === 'document' && 'id' in part ? (
    <ProfilePassage subject={read.subject.id} statement={part} documents={reading.documents} locale={locale}>
      {value}
    </ProfilePassage>
  ) : (
    value
  );
}

function Evidence({ statement, reading }: { statement: PersonStatement; reading: Reading }) {
  const { locale, release } = reading;
  const o = options(locale);
  const label = (id: string) => pickText(release.properties[id]?.labels ?? {}, locale);
  if (!personEvidenceFits(statement)) return <p role="status">{m.candidate_value_unavailable({}, o)}</p>;
  return (
    <>
      {!!statement.qualifiers.length && (
        <section
          className="min-w-0 space-y-2 border-l-2 border-border pl-3 text-sm leading-6 sm:pl-4"
          aria-label={m.correction_qualifiers({}, o)}
        >
          <h5 className="font-medium">{m.correction_qualifiers({}, o)}</h5>
          <dl className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
            {statement.qualifiers.map((part, index) => (
              <div key={index}>
                <dt lang={label(part.property.id).lang ?? undefined} className="text-sm text-muted-foreground">
                  {label(part.property.id).text || m.candidate_value_unavailable({}, o)}
                </dt>
                <dd>
                  <Value part={part} reading={reading} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {!!statement.references.length && (
        <details className="min-w-0">
          <NativeDisclosureSummary className={control}>{m.correction_references({}, o)}</NativeDisclosureSummary>
          <ol className="mt-2 min-w-0 space-y-3 border-l-2 border-border pl-5 text-sm leading-6 [overflow-wrap:anywhere]">
            {statement.references.map((reference, index) => (
              <li key={index}>
                <dl className="space-y-2">
                  {reference.parts.map((part, index) => (
                    <div key={index}>
                      <dt className="text-sm text-muted-foreground" lang={label(part.property.id).lang ?? undefined}>
                        {label(part.property.id).text || m.candidate_value_unavailable({}, o)}
                      </dt>
                      <dd>
                        <Value part={part} reading={reading} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}

export function ProfileFact({ statement, reading }: { statement: PersonStatement; reading: Reading }) {
  const visit = useFactVisit();
  const o = options(reading.locale);
  if (visit?.stale.has(statement.id)) return <p role="status">{m.people_facts_changed({}, o)}</p>;
  const content = statement.value.type === 'value' ? statement.value.content : undefined;
  const language =
    typeof content === 'object' && content && 'language' in content && typeof content.language === 'string'
      ? content.language
      : undefined;
  const sources = visit?.sources !== false;
  const fact = (
    <div className="min-w-0">
      <div data-fact-text className="min-w-0 max-w-prose space-y-3 text-base leading-7 [overflow-wrap:anywhere]">
        <Value part={statement} reading={reading} />
        {language && (sources || language !== reading.locale) && (
          <div className="text-sm leading-6">
            <LanguageTag lang={language} locale={reading.locale} />
          </div>
        )}
        {sources && <Evidence statement={statement} reading={reading} />}
      </div>
      {sources && (
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-5 text-sm text-muted-foreground">
          <FactInspectionEntry statement={statement} reading={reading} />
        </div>
      )}
    </div>
  );
  return spoilerLevel(statement) > (reading.reader ?? defaultReader).spoilerLevel ? (
    <SpoilerBlur
      key={statement.id}
      resetKey={(reading.reader ?? defaultReader).spoilerLevel}
      label={m.subject_spoiler_show({}, o)}
      hideLabel={m.subject_spoiler_hide({}, o)}
      defer
      onOpenChange={(open) => {
        if (!open) visit?.conceal(statement);
      }}
    >
      {fact}
    </SpoilerBlur>
  ) : (
    fact
  );
}
