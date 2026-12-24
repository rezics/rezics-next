import { ResourceDetails } from '../../../resource-details';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { ComponentProps, MouseEvent } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../paraglide/messages.js';
import { FactRow, FactRows, FactValue } from '../../pages/fact-rows';
import { fieldLabel } from '../../pages/shared';
import { SubjectListPreview } from '../../pages/subject-list-preview';
import { workQuantity } from '../../pages/work-quantity';
import { useWorkPublicationStatements } from '../../pages/work-publication';
import { MusicFact, MusicQualifierLabel, MusicEvidenceValue } from '../music-overview';
import { CandidateValue } from '../../pages/data';
import { subjectHref } from '../../../subject/subject-href';
import { contextHref } from '../../pages/context-navigation';
import { ValueExplanationEntry } from '../value-explanation-entry';
import { historicalStatement } from '../release-fidelity/model';
import { profileSourceRecords } from '../music-reader';
import type { NativeOperationAvailability } from '../../../subject/candidate-contract';
import { musicReleaseDate, type MusicReleaseRead } from './model';
import { musicReleaseLinkHref, musicReleaseReturnHref, type MusicReleaseReturn } from './navigation';

type Ready = Extract<MusicReleaseRead, { ok: true }>;
type Statement = Ready['public']['subject']['statements'][string][number];
const action = cn(buttonVariants({ variant: 'link' }), 'ui-control justify-start text-start', 'underline');
export function MusicReleaseFacts({
  page,
  locale,
  current,
  correction,
  onNavigate,
}: {
  page: Ready;
  locale: string;
  realm?: string | undefined;
  current: MusicReleaseReturn;
  correction: NativeOperationAvailability;
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const o = { locale: locale as never };
  const base = subjectHref({ id: page.identity.id, label: page.identity.label.text }, locale).href;
  const returnTo = musicReleaseReturnHref(current);
  const sources = profileSourceRecords(page.public.subject);
  const publication = useWorkPublicationStatements(page.public.subject);
  const Link = (props: ComponentProps<'a'>) => (
    <a
      {...props}
      className="ui-touch-target inline-flex min-w-0 items-center text-primary underline-offset-4 hover:underline"
      href={musicReleaseLinkHref(props.href ?? '', current)}
      target="_blank"
      rel="noopener"
      onClick={onNavigate}
    />
  );
  const evidenceValue = (snak: Statement['qualifiers'][number]) => {
    if (snak.property.data_type === 'wikibase-item' && snak.value.type === 'value') {
      const target = typeof snak.value.content === 'string' ? snak.value.content : '';
      const labels = page.public.related[target]?.labels ?? {};
      if (!Object.values(labels).some(Boolean)) return <span>{m.work_parts_unresolved({}, o)}</span>;
    }
    return <CandidateValue snak={snak} related={page.public.related} locale={locale} link={Link} />;
  };
  const featured = (fact: Ready['facts'][number]) =>
    fact.kind === 'album' ||
    fact.kind === 'date' ||
    (fact.statements.length > 0 &&
      [
        'schema:duration',
        'schema:musicReleaseFormat',
        'wdt:P437',
        'schema:recordLabel',
        'schema:catalogNumber',
        'schema:contentLocation',
        'schema:spatialCoverage',
        'wdt:P495',
        'wdt:P17',
      ].includes(fact.property));
  const primary: Ready['facts'] = [];
  const additional: Ready['facts'] = [];
  const absent: Ready['facts'] = [];
  for (const fact of page.facts) {
    const inLead = fact.statements.length > 0 && fact.statements.every((statement) => publication?.has(statement.id));
    if (featured(fact) && !inLead) primary.push(fact);
    else if (fact.statements.length) additional.push(fact);
    else absent.push(fact);
  }
  const albumUnavailable = !page.facts.some((fact) => fact.kind === 'album');
  primary.sort((left, right) => {
    const order = [
      'schema:releaseOf',
      'schema:exampleOfWork',
      'schema:datePublished',
      'schema:releaseDate',
      'wdt:P437',
      'schema:musicReleaseFormat',
      'schema:recordLabel',
      'schema:duration',
      'schema:catalogNumber',
    ];
    const rank = (property: string) => (order.includes(property) ? order.indexOf(property) : order.length);
    return rank(left.property) - rank(right.property);
  });
  const renderFacts = (fields: Ready['facts'], inspect = false) => (
    <FactRows>
      {fields.map((fact) => (
        <FactRow
          key={fact.property}
          label={
            fact.kind === 'album'
              ? m.music_release_album({}, o)
              : fieldLabel({ text: fact.label.text, lang: fact.label.lang ?? undefined }, locale).text ||
                m.work_parts_unresolved({}, o)
          }
          labelLang={fact.kind === 'album' ? undefined : (fact.label.lang ?? undefined)}
        >
          <FactValue className="space-y-1.5">
            {!fact.statements.length ? (
              <p>{fact.kind === 'date' ? m.release_fidelity_date_absent({}, o) : m.music_release_absent({}, o)}</p>
            ) : null}
            <SubjectListPreview
              locale={locale}
              label={fact.label.text}
              count={fact.statements.length}
              limit={3}
              fullHref={undefined}
            >
              {(visible) =>
                fact.statements.slice(0, visible).map((statement) => {
                  const date = fact.kind === 'date' ? musicReleaseDate(statement, page.digest, locale) : undefined;
                  const value = date ? (
                    <p data-date-kind={date.kind}>
                      {date.kind === 'tba'
                        ? m.release_fidelity_date_tba({}, o)
                        : date.kind === 'none'
                          ? m.release_fidelity_date_none({}, o)
                          : date.kind === 'unknown'
                            ? m.subject_value_unknown({}, o)
                            : date.text}
                    </p>
                  ) : statement.property.data_type === 'wikibase-item' &&
                    statement.value.type === 'value' &&
                    typeof statement.value.content === 'string' &&
                    !Object.values(page.public.related[statement.value.content]?.labels ?? {}).some(Boolean) ? (
                    <p>{m.work_parts_unresolved({}, o)}</p>
                  ) : (
                    (workQuantity(statement, locale) ?? (
                      <CandidateValue snak={statement} related={page.public.related} locale={locale} link={Link} />
                    ))
                  );
                  const historical = historicalStatement(statement, page.digest);
                  return (
                    <MusicFact key={statement.id} statement={statement} locale={locale}>
                      <div className="min-w-0 space-y-1">
                        <div className="min-w-0 [overflow-wrap:anywhere]">{value}</div>
                        {historical ? (
                          <p className="text-sm text-muted-foreground">{m.release_fidelity_historical({}, o)}</p>
                        ) : null}
                        {inspect && (
                          <details className="min-w-0 text-sm">
                            <NativeDisclosureSummary className="cursor-pointer text-muted-foreground">
                              {m.music_release_inspect_statement({}, o)}
                            </NativeDisclosureSummary>
                            <div className="min-w-0 space-y-2 pt-3">
                              {[statement.qualifiers, ...statement.references.map((reference) => reference.parts)].map(
                                (parts, group) =>
                                  !group && !parts.length ? null : (
                                    <div key={group} className="my-3 space-y-2 border-s-2 border-border ps-3">
                                      <p className="font-semibold">
                                        {group
                                          ? m.music_release_reference_group({ number: group }, o)
                                          : m.music_release_qualifiers({}, o)}
                                      </p>
                                      {parts.length ? (
                                        <dl>
                                          {parts.map((snak, index) => (
                                            <div key={index}>
                                              <dt lang={page.labels[snak.property.id]?.lang ?? undefined}>
                                                {page.labels[snak.property.id]?.text || m.work_parts_unresolved({}, o)}
                                              </dt>
                                              <dd>{evidenceValue(snak)}</dd>
                                            </div>
                                          ))}
                                        </dl>
                                      ) : (
                                        <p>{m.value_reference_unavailable({}, o)}</p>
                                      )}
                                    </div>
                                  ),
                              )}
                              <p className="text-sm">
                                {statement.id} · {statement.rank} · {statement.rezics.release}
                              </p>
                              <ValueExplanationEntry
                                id={page.identity.id}
                                title={page.identity.label.text}
                                statement={statement.id}
                                property={statement.property.id}
                                context={current.address.context}
                                locale={locale}
                                returnTo={returnTo}
                              />
                            </div>
                          </details>
                        )}
                      </div>
                    </MusicFact>
                  );
                })
              }
            </SubjectListPreview>
          </FactValue>
        </FactRow>
      ))}
    </FactRows>
  );
  const destinations = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <Link href={`${base}/details`}>{m.music_release_generic({}, o)}</Link>
      {correction === 'allowed' ? (
        <Link href={`${base}/edit`}>{m.music_release_correct({}, o)}</Link>
      ) : (
        <p role="status">
          {correction === 'denied' ? m.correction_denied({}, o) : m.correction_actions_unavailable({}, o)}
        </p>
      )}
    </div>
  );
  return (
    <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]" data-slot="music-release-facts">
      {!page.admitted ? (
        <>
          <p role="status">{m.music_release_unsupported({}, o)}</p>
          {destinations}
        </>
      ) : (
        <>
          {primary.length > 0 && renderFacts(primary)}
          <details className="min-w-0 text-sm">
            <NativeDisclosureSummary className="ui-touch-target cursor-pointer font-medium text-muted-foreground">
              {m.music_reader_details({}, o)}
            </NativeDisclosureSummary>
            <div className="space-y-4 pt-3">
              {destinations}
              {page.stream && page.unreleasedGrains.length > 0 && (
                <p className="text-sm text-muted-foreground">{m.music_release_unconfigured({}, o)}</p>
              )}
              {renderFacts([...primary, ...additional], true)}
              {absent.length > 0 && (
                <div className="space-y-1 text-sm text-muted-foreground">
                  <p>{m.music_release_absent({}, o)}</p>
                  <ul className="flex flex-wrap gap-x-4 gap-y-1">
                    {absent.map((fact) => (
                      <li key={fact.property} lang={fact.label.lang ?? undefined}>
                        {fact.label.text || fact.property}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {page.unsupported.map((property) => (
                <p key={property} className="text-sm text-muted-foreground">
                  {m.music_release_field_unavailable({ property }, o)}
                </p>
              ))}
              {albumUnavailable && (
                <p className="text-sm text-muted-foreground">{m.music_release_album_unavailable({}, o)}</p>
              )}
              {sources.length > 0 && (
                <details className="space-y-2 text-sm">
                  <NativeDisclosureSummary className="cursor-pointer font-medium">
                    {m.subject_sources({}, o)}
                  </NativeDisclosureSummary>
                  <ul>
                    {sources.map((source, index) => (
                      <li key={index} className="space-y-1">
                        {/^https?:\/\//.test(source.url) ? (
                          <Link href={source.url}>{source.name}</Link>
                        ) : (
                          <span>{source.name}</span>
                        )}
                        {source.attribution ? <p>{source.attribution}</p> : null}
                        {source.licence ? (
                          <p>
                            {source.licence.url && /^https?:\/\//.test(source.licence.url) ? (
                              <Link href={source.licence.url}>{source.licence.id}</Link>
                            ) : (
                              source.licence.id
                            )}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </details>
        </>
      )}
    </div>
  );
}

/** Inspect one holder/assertion pair from the accepted window, without reading the target. */
export function MusicReleaseOccurrenceFacts({
  row,
  page,
  locale,
  realm,
  current,
  correction,
  onNavigate,
}: {
  row: Ready['rows'][number];
  page: Ready;
  locale: string;
  realm?: string | undefined;
  current: MusicReleaseReturn;
  correction: NativeOperationAvailability;
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const o = { locale: locale as never };
  const stream = page.stream;
  if (!stream) return null;
  const summary = row.summary;
  const type = summary ? page.types[summary.type] : undefined;
  const statement = row.statement;
  const assertionRelated =
    stream.direction === 'inverse'
      ? { [page.identity.id]: { type: page.public.subject.type, labels: page.public.subject.labels } }
      : summary
        ? {
            [summary.id]: {
              type: summary.type,
              labels: summary.label ? { [summary.label.language]: summary.label.value } : {},
            },
          }
        : {};
  const targetHref = summary
    ? contextHref(subjectHref({ id: summary.id, label: summary.label?.value ?? '' }, locale).href, realm)
    : undefined;
  // The inverse stream holder is the supplied source, never the edition or another row's recording.
  const holderHref = contextHref(
    subjectHref(
      {
        id: row.holder,
        label: row.holder === page.identity.id ? page.identity.label.text : (summary?.label?.value ?? ''),
      },
      locale,
    ).href,
    realm,
  );
  const correctionHref = contextHref(`${holderHref.split('?')[0]}/relation-edit`, realm);
  const Link = (props: ComponentProps<'a'>) => (
    <a
      {...props}
      href={musicReleaseLinkHref(props.href ?? '', current)}
      className={action}
      target="_blank"
      rel="noopener"
      onClick={onNavigate}
    />
  );
  return (
    <div className="min-w-0 space-y-5" data-occurrence={`${row.holder}:${row.statementId}`}>
      {targetHref ? (
        <Link href={targetHref}>{m.album_tracks_open({}, o)}</Link>
      ) : (
        <p role="status">{m.music_release_target_withheld({}, o)}</p>
      )}
      <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2">
        <div>
          <dt className="text-sm text-muted-foreground">{m.work_parts_relation({}, o)}</dt>
          <dd>
            <span lang={stream.label.lang ?? undefined}>{stream.label.text || stream.property}</span>
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{m.music_release_direction({}, o)}</dt>
          <dd>{stream.direction === 'forward' ? m.music_release_forward({}, o) : m.music_release_inverse({}, o)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{m.work_parts_holder({}, o)}</dt>
          <dd>
            {row.holder === page.identity.id ? (
              <span lang={page.identity.label.lang ?? undefined}>{page.identity.label.text || row.holder}</span>
            ) : summary?.id === row.holder ? (
              <span lang={summary.label?.language}>{summary.label?.value || row.holder}</span>
            ) : (
              row.holder
            )}
          </dd>
        </div>
        {summary ? (
          <div>
            <dt className="text-sm text-muted-foreground">{m.album_tracks_kind({}, o)}</dt>
            <dd lang={type?.lang ?? undefined}>{type?.text || summary.type}</dd>
          </div>
        ) : null}
      </dl>
      {statement ? (
        <>
          <section className="min-w-0 space-y-3" aria-label={m.music_release_assertion({}, o)}>
            <h4 className="font-semibold">{m.music_release_assertion({}, o)}</h4>
            <p className="text-sm text-muted-foreground">{m.music_release_assertion_target({}, o)}</p>
            <CandidateValue
              snak={statement}
              // Only the admitted edition or this row's disclosed summary can name the assertion endpoint.
              related={assertionRelated}
              locale={locale}
            />
            {statement.qualifiers.length > 0 && (
              <>
                <h5 className="font-medium">{m.music_release_qualifiers({}, o)}</h5>
                <dl className="space-y-3">
                  {statement.qualifiers.map((snak, index) => (
                    <div key={index}>
                      <dt className="text-sm text-muted-foreground">
                        <MusicQualifierLabel
                          property={snak.property.id}
                          locale={locale}
                          fallback={
                            page.labels[snak.property.id]?.text
                              ? page.labels[snak.property.id]!
                              : { text: m.work_parts_unresolved({}, o) }
                          }
                        />
                      </dt>
                      <dd>
                        <MusicEvidenceValue snak={snak} related={row.related} locale={locale} link={Link} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </section>
          <section className="min-w-0 space-y-3" aria-label={m.sources_citations({}, o)}>
            <h4 className="font-semibold">{m.sources_citations({}, o)}</h4>
            {!statement.references.length ? (
              <p>{m.music_reader_source_unavailable({}, o)}</p>
            ) : (
              <ol className="min-w-0 divide-y divide-border">
                {statement.references.map((reference, index) => (
                  <li key={index} className="min-w-0 py-3" data-slot="music-release-reference">
                    <h5 className="font-medium">{m.music_release_reference_group({ number: index + 1 }, o)}</h5>
                    {!reference.parts.length && <p>{m.value_reference_unavailable({}, o)}</p>}
                    <dl className="mt-3 space-y-3">
                      {reference.parts.map((snak, part) => (
                        <div key={part}>
                          <dt
                            className="text-sm text-muted-foreground"
                            lang={page.labels[snak.property.id]?.lang ?? undefined}
                          >
                            {page.labels[snak.property.id]?.text || m.work_parts_unresolved({}, o)}
                          </dt>
                          <dd>
                            <MusicEvidenceValue snak={snak} related={row.related} locale={locale} link={Link} />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <ValueExplanationEntry
            id={row.holder}
            title={row.holder === page.identity.id ? page.identity.label.text : (summary?.label?.value ?? '')}
            statement={row.statementId}
            property={statement.property.id}
            context={current.address.context}
            locale={locale}
            returnTo={musicReleaseReturnHref(current)}
          />
          {historicalStatement(statement, page.digest) && <p role="status">{m.release_fidelity_historical({}, o)}</p>}
        </>
      ) : (
        <p role="status">{m.work_parts_assertion_unavailable({}, o)}</p>
      )}
      <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={locale}>
        <dl className="mt-3 space-y-3 text-sm">
          <div>
            <dt className="text-muted-foreground">{m.music_release_edition({}, o)}</dt>
            <dd>{page.identity.id}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{m.music_release_context({}, o)}</dt>
            <dd>{page.public.subject.context}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{m.work_parts_holder({}, o)}</dt>
            <dd>{row.holder}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{m.album_tracks_membership({}, o)}</dt>
            <dd>{row.statementId}</dd>
          </div>
          {summary ? (
            <div>
              <dt className="text-muted-foreground">{m.music_release_destination({}, o)}</dt>
              <dd>{summary.id}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-muted-foreground">{m.work_parts_relation({}, o)}</dt>
            <dd>{stream.key}</dd>
          </div>
          {statement ? (
            <>
              <div>
                <dt className="text-muted-foreground">{m.music_release_pinned_release({}, o)}</dt>
                <dd className="break-all">{statement.rezics.release}</dd>
              </div>
              {statement.rezics.release !== page.digest && (
                <div>
                  <dt className="text-muted-foreground">{m.music_release_current_release({}, o)}</dt>
                  <dd className="break-all">{page.digest}</dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground">{m.music_release_rank({}, o)}</dt>
                <dd>{statement.rank}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{m.music_release_revision({}, o)}</dt>
                <dd>{statement.rezics.revision}</dd>
              </div>
            </>
          ) : null}
        </dl>
      </ResourceDetails>
      {correction === 'allowed' && row.holder === page.identity.id ? (
        <Link href={correctionHref}>{m.album_tracks_correction({}, o)}</Link>
      ) : (
        <p role="status">
          {correction === 'denied' && row.holder === page.identity.id
            ? m.correction_denied({}, o)
            : m.correction_actions_unavailable({}, o)}
        </p>
      )}
    </div>
  );
}
