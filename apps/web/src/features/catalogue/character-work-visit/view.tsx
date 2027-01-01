import { characterChaptersHref } from './chapter-link';
import { characterTrailCopy } from '../../../books/reader/character-trail-copy';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { valueExplanationHref } from '../value-explanation-href';
import {
  characterWorkRows,
  isRecord,
  useCharacterReadingSlots,
  type CharacterConnectionSection,
  type CharacterPage,
  type CharacterReturnWindow,
  type CharacterWorkKind,
  type CharacterWorkRow,
  type Snak,
} from '../character-reading-port';

const action = cn(buttonVariants({ variant: 'link' }), 'ui-control justify-start text-start', 'underline');

/** Adapter over the selected section owned by the installed association window, including its existing More/Retry controls. */
export function CharacterWorkRows({
  current,
  value,
  kind,
  returnWindow,
}: {
  current: CharacterConnectionSection;
  value: CharacterPage;
  kind: CharacterWorkKind;
  returnWindow?: CharacterReturnWindow | undefined;
}) {
  const rows = characterWorkRows(current, value.subject!, value.locale, value.reader.spoilerLevel);
  const o = { locale: value.locale as never };
  const raw = current.section.ok ? current.section.body.links : undefined;
  const freshness = current.section.ok && isRecord(current.section.body) ? current.section.body.freshness : undefined;
  const partial =
    (current.section.ok && isRecord(current.section.body) && current.section.body.partial === true) ||
    (isRecord(freshness) && freshness.caught_up === false);
  return (
    <div className="min-w-0 space-y-6" data-slot="character-work-visit">
      {rows.map((row, index) => (
        <CharacterWorkAppearance
          key={JSON.stringify([row, value.context, value.reader, index])}
          row={row}
          current={current}
          value={value}
          kind={kind}
          returnWindow={returnWindow}
        />
      ))}
      {Array.isArray(raw) && raw.length > rows.length && <p role="status">{m.character_work_unavailable({}, o)}</p>}
      {partial && <p role="status">{m.character_work_unavailable({}, o)}</p>}
    </div>
  );
}

function CharacterWorkAppearance({
  row,
  current,
  value,
  kind,
  returnWindow,
}: {
  row: CharacterWorkRow;
  current: CharacterConnectionSection;
  value: CharacterPage;
  kind: CharacterWorkKind;
  returnWindow?: CharacterReturnWindow | undefined;
}) {
  const { navigation, presentation } = useCharacterReadingSlots();
  const o = { locale: value.locale as Locale };
  const returnHref = navigation.connectionReturnHref(
    value.subject!,
    value.subjectLabel ?? value.unlabelled,
    value.locale,
    value.realm,
    current.reading
      ? {
          ...(returnWindow ?? {
            stream: current.stream.key,
            reading: current.reading,
            ...(current.section.ok && 'cursor' in current.section.read && current.section.read.cursor
              ? { cursor: current.section.read.cursor }
              : {}),
          }),
          ...(row.statement ? { focus: row.statement, holder: row.holder } : {}),
        }
      : undefined,
  );
  const Link = value.link;
  const WorkLink: typeof Link = (props) => (
    <Link {...props} href={navigation.withVisitReturn(props.href, returnHref, value.locale)} />
  );
  const title = row.item.label.text || value.unlabelled;
  const sources = new URL(
    navigation.workHref({ id: row.holder, label: title }, value.locale, value.context),
    'https://rezics.invalid',
  );
  const chapters =
    kind === 'appearance' &&
    !row.item.gated &&
    row.original &&
    characterChaptersHref(sources.href, row.item.type, value.subject!, value.realm);
  const recap =
    chapters &&
    value.reader.spoilerLevel === 0 &&
    row.original?.value.type === 'value' &&
    row.original.value.content === value.subject &&
    characterChaptersHref(sources.href, row.item.type, value.subject!, value.realm, 'recap');
  sources.pathname += '/sources';
  const notes = row.item.qualified ?? [];
  const performer = row.performer;
  const CoverList = presentation.CoverList;
  const CandidateValue = presentation.CandidateValue;
  const SpoilerBlur = presentation.SpoilerBlur;
  const content = (
    <article
      className="min-w-0 space-y-3 border-t border-border pt-3 [overflow-wrap:anywhere]"
      data-work-statement={row.statement}
      data-work-holder={row.statement ? row.holder : undefined}
    >
      <p className="text-sm text-muted-foreground">{current.stream.forwardLabel || current.stream.label}</p>
      <CoverList
        items={[
          {
            ...row.item,
            gated: false,
            qualified: [
              ...notes.filter((note) => note.property !== 'wdt:P1932' || !performer || note.value !== performer.label),
              ...(performer
                ? [{ text: `${m.character_work_performer({}, o)}: ${performer.label}`, subject: performer }]
                : []),
            ],
          },
        ]}
        value={{ ...value, link: WorkLink }}
        label={kind === 'appearance' ? m.character_work_appearances({}, o) : m.character_work_performances({}, o)}
      />
      {kind === 'performance' && !performer && (
        <p className="text-sm text-muted-foreground">{m.character_work_qualification_unavailable({}, o)}</p>
      )}
      <div role="group" className="flex min-w-0 flex-wrap gap-3" aria-label={m.character_work_original({}, o)}>
        {chapters && (
          <WorkLink className={action} href={chapters}>
            {m.book_chapter_search_appearances({}, o)}
          </WorkLink>
        )}
        {recap && (
          <WorkLink className={action} href={recap}>
            {characterTrailCopy[o.locale].recap}
          </WorkLink>
        )}
        {row.statement ? (
          <WorkLink
            className={action}
            href={valueExplanationHref(
              {
                id: row.holder,
                title,
                property: current.stream.property,
                statement: row.statement,
                ...(value.context ? { context: value.context.id } : {}),
              },
              value.locale,
            )}
          >
            {m.character_work_original({}, o)}
          </WorkLink>
        ) : (
          <p role="status">{m.character_work_unavailable({}, o)}</p>
        )}
        <WorkLink className={action} href={`${sources.pathname}${sources.search}`}>
          {m.subject_sources({}, o)}
        </WorkLink>
      </div>
      {row.original && (
        <details className="min-w-0 space-y-2">
          <NativeDisclosureSummary className={`${action} cursor-pointer`}>
            {m.sources_citations({}, o)}
          </NativeDisclosureSummary>
          {row.original.references.length ? (
            <ul className="space-y-3">
              {row.original.references.map((reference, index) => (
                <li key={index} className="space-y-2">
                  {reference.parts
                    .filter((snak) => disclosedPart(snak, row))
                    .map((snak, index) => (
                      <div key={index}>
                        <CandidateValue snak={snak} related={row.related} locale={value.locale} link={WorkLink} />
                      </div>
                    ))}
                </li>
              ))}
            </ul>
          ) : (
            <p>{m.work_relation_citations_undisclosed({}, o)}</p>
          )}
        </details>
      )}
    </article>
  );
  return row.item.gated ? (
    <SpoilerBlur label={value.spoilerShow} hideLabel={value.labels.spoilerHide}>
      {content}
    </SpoilerBlur>
  ) : (
    content
  );
}

/** Missing item summaries never become raw identifier captions in citation values. */
function disclosedPart(snak: Snak, row: CharacterWorkRow) {
  return (
    snak.property.data_type !== 'wikibase-item' ||
    snak.value.type !== 'value' ||
    (typeof snak.value.content === 'string' &&
      Object.values(row.related[snak.value.content]?.labels ?? {}).some(Boolean))
  );
}
