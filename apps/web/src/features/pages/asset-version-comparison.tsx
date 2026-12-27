import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { identifierPreview, identityPeers } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ArrowLeftRight, GitCompareArrows, ListFilter } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { defaultReader, type Reader } from '../../subject/reader';
import { subjectViewHref } from '../../subject/subject-href';
import { loadVersionComparison } from './asset-version-comparison-actions';
import type { ComparisonAddress, VersionComparison } from './asset-version-comparison-read';
import { pageText, type PageLink, type Subject } from './shared';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import type { PublicationDefinitions } from './subject-metadata';

type Props = {
  subject: Subject;
  kind: string | undefined;
  definitions: PublicationDefinitions | undefined;
  locale: string;
  reader?: Reader | undefined;
  realm?: string | undefined;
  viewer?: string | null | undefined;
  link: PageLink;
};

export function AssetVersionComparison({
  subject,
  kind,
  definitions,
  locale,
  realm,
  viewer,
  reader = defaultReader,
  link,
}: Props) {
  const address: ComparisonAddress = {
    id: subject.id,
    context: subject.context,
    revision: subject.revision,
    release: subject.release,
    locale,
    realm,
    viewer: viewer ?? undefined,
  };
  const lifetime = useSubjectCommunityReading({
    source: subject,
    descriptor: JSON.stringify(address),
    reader: viewer ?? null,
    spoiler: reader.spoilerLevel,
    suitability: reader.suitability,
  });
  if (
    !lifetime.available ||
    !definitions?.types[subject.type] ||
    !['rezics:CreativeAsset', 'rezics:AssetVersion'].includes(subject.type) ||
    !definitions.types['rezics:AssetVersion']?.properties.includes('rezics:versionOfAsset') ||
    !definitions.properties['rezics:versionOfAsset']?.relation
  )
    return null;
  const label =
    kind === 'art' ? m.asset_versions_art : kind === 'model' ? m.asset_versions_model : m.asset_versions_compare;
  return (
    <Comparison
      key={lifetime.key}
      address={address}
      link={link}
      current={lifetime.isCurrent}
      title={label({}, { locale: locale as never })}
      source={pageText(subject.labels, locale)}
    />
  );
}

type Choice = VersionComparison['choices'][number];
type Result = VersionComparison & { references: Map<string, ReturnType<typeof identifierPreview>> };

function named(item: Choice) {
  return item.label !== item.id && !!item.label.trim();
}

// A link summary has a title, but only the two selected records have verified version facts.
function distinguish(body: VersionComparison, previous?: Result): Result {
  const peers = identityPeers(
    body.choices,
    (item) => item.id,
    (item) => [named(item) ? item.label : ''],
  );
  const references: Result['references'] = new Map();
  for (const item of body.choices) {
    const group = peers.get(item.id);
    const selected = body.selection.some(({ id }) => id === item.id);
    const retained = selected && previous?.references.get(item.id);
    if (group || !named(item)) references.set(item.id, identifierPreview(item.id, group ?? []));
    else if (retained) references.set(item.id, retained);
  }
  return { ...body, references };
}

const button = 'h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere';

function Comparison({
  title,
  source,
  address,
  link: Link,
  current,
}: {
  title: string;
  source: ReturnType<typeof pageText>;
  address: ComparisonAddress;
  link: PageLink;
  current: () => boolean;
}) {
  const panel = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const [result, setResult] = useState<Result>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [cursor, setCursor] = useState<string>();
  const [differences, setDifferences] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  const { locale, realm } = address;
  const o = { locale: locale as never };
  const open = loading || failed || !!result;
  const ids = result?.selection.map((item) => item.id);

  async function read(selection?: string[], page?: string) {
    if (request.current || !current()) return;
    const controller = new AbortController();
    request.current = controller;
    setFailed(false);
    setLoading(true);
    try {
      const body = await loadVersionComparison({
        data: { ...address, selection, cursor: page },
        signal: controller.signal,
      });
      if (controller.signal.aborted || !current()) return;
      if (!body) throw new Error('Comparison unavailable');
      setResult(distinguish(body, result));
      setCursor(page);
    } catch {
      if (!controller.signal.aborted && current()) {
        setFailed(true);
        setResult(undefined);
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (current()) setLoading(false);
      }
    }
  }

  function close() {
    request.current?.abort();
    request.current = null;
    setResult(undefined);
    setCursor(undefined);
    setDifferences(false);
    setLoading(false);
    setFailed(false);
  }

  const rows = result?.rows.filter((row) => !differences || row.different) ?? [];
  const paired = result?.selection.length === 2;
  const side = [m.asset_versions_a({}, o), m.asset_versions_b({}, o)];
  const pick = paired && !!result && result.choices.length > 2;
  function optionLabel(item: Choice) {
    const reference = result?.references.get(item.id);
    return (
      <span className="block min-w-0">
        {named(item) && <bdi lang={item.lang}>{item.label}</bdi>}
        {reference && (
          <bdi dir="ltr" className="block text-xs tabular-nums">
            {reference.text}
          </bdi>
        )}
      </span>
    );
  }
  function visit(item: Choice, column?: string) {
    const here = item.id === address.id;
    const reference = result?.references.get(item.id);
    const label = named(item) ? item.label : reference?.text;
    return (
      <div className="flex flex-wrap items-baseline gap-x-2">
        {here ? (
          <bdi lang={pick ? undefined : item.lang} aria-current="page" className="inline-block min-h-11 content-center">
            {pick ? m.subject_connections_current_page({}, o) : label}
          </bdi>
        ) : (
          <Link
            href={subjectViewHref(item, locale, 'overview', realm ? 'realm=' + encodeURIComponent(realm) : '')}
            className="inline-block min-h-11 content-center text-destination underline underline-offset-4 wrap-anywhere"
          >
            {pick ? m.asset_inspect_open({}, o) : <bdi lang={item.lang}>{label}</bdi>}
            {pick && (
              <span className="sr-only">
                {' '}
                · {column} · {item.label}
              </span>
            )}
          </Link>
        )}
        {reference && !pick && named(item) && (
          <ResourceIdentifier value={item.id} preview={reference} label={column ?? item.label} locale={locale} />
        )}
      </div>
    );
  }
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className="h-auto min-h-11 min-w-0 max-w-full flex-auto whitespace-normal wrap-anywhere sm:flex-none"
        aria-haspopup="dialog"
        aria-controls={open ? panel : undefined}
        onClick={() => void read()}
      >
        <GitCompareArrows aria-hidden />
        {title}
      </Button>
      <ResponsiveDialog
        id={panel}
        title={title}
        description={paired ? m.asset_versions_scope({}, o) : <bdi lang={source.lang}>{source.text}</bdi>}
        closeLabel={m.catalogue_file_inspection_close({}, o)}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-3xl"
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <div className="min-w-0 space-y-3">
          {loading && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.asset_versions_loading({}, o)}
            </p>
          )}
          {failed && (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
              {m.subject_section_failed({}, o)}
              <Button type="button" size="sm" variant="outline" className={button} onClick={() => void read()}>
                {m.subject_context_retry({}, o)}
              </Button>
            </div>
          )}
          {result && (
            <>
              {result.partial && (
                <p role="status" className="text-sm">
                  {m.asset_versions_partial({}, o)}
                </p>
              )}
              {!paired && (
                <div className="space-y-2 text-sm">
                  <p role="status">
                    {!result.selection.length && !result.partial && !cursor && !result.next
                      ? m.asset_versions_unlisted({}, o)
                      : m.asset_versions_empty({}, o)}
                  </p>
                  {result.selection
                    .filter((item) => item.id !== address.id)
                    .map((item) => (
                      <div key={item.id}>{visit(item)}</div>
                    ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {paired && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant={differences ? 'default' : 'outline'}
                      className={button}
                      disabled={loading}
                      aria-pressed={differences}
                      onClick={() => setDifferences(!differences)}
                    >
                      <ListFilter aria-hidden />
                      {m.asset_versions_differences({}, o)}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className={button}
                      disabled={loading}
                      onClick={() => void read(ids?.toReversed(), cursor)}
                    >
                      <ArrowLeftRight aria-hidden />
                      {m.asset_versions_swap({}, o)}
                    </Button>
                  </>
                )}
                {cursor && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className={button}
                    disabled={loading}
                    onClick={() => void read(ids)}
                  >
                    {m.asset_versions_first({}, o)}
                  </Button>
                )}
                {result.next && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className={button}
                    disabled={loading}
                    onClick={() => void read(ids, result.next)}
                  >
                    {m.subject_connections_next({}, o)}
                  </Button>
                )}
              </div>
              {paired && (
                <>
                  <table
                    className="w-full table-fixed text-start text-sm wrap-anywhere"
                    aria-label={title}
                    aria-busy={loading}
                  >
                    <thead>
                      <tr>
                        {result.selection.map((item, index) => (
                          <th key={index} scope="col" className="w-1/2 p-2 text-start align-top font-medium">
                            <div className="space-y-2">
                              <p className="text-xs text-muted-foreground">{side[index]}</p>
                              {pick && (
                                <ChoiceField
                                  wrap
                                  aria-label={side[index]!}
                                  value={item.id}
                                  disabled={loading}
                                  onValueChange={(value) =>
                                    void read(
                                      ids?.map((id, i) => (index === i ? value : id)),
                                      cursor,
                                    )
                                  }
                                  items={result.choices.map((option) => ({
                                    value: option.id,
                                    label: optionLabel(option),
                                    disabled: option.id === ids?.[1 - index],
                                  }))}
                                />
                              )}
                              {visit(item, side[index])}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    {rows.map((row) => (
                      <tbody key={row.property} data-property={row.property} className="border-t">
                        <tr>
                          <th scope="rowgroup" colSpan={2} className="p-2 pb-1 text-start font-medium">
                            <span className="flex flex-wrap items-center justify-between gap-1">
                              <span lang={row.label.lang}>{row.label.text}</span>
                              <span
                                className={
                                  row.different
                                    ? 'rounded bg-accent px-2 py-0.5 text-xs text-accent-foreground'
                                    : 'text-xs text-muted-foreground'
                                }
                              >
                                {row.different ? m.asset_versions_changed({}, o) : m.asset_versions_same({}, o)}
                              </span>
                            </span>
                          </th>
                        </tr>
                        <tr>
                          {[row.left, row.right].map((values, index) => (
                            <td key={index} className="p-2 pt-1 align-top tabular-nums">
                              {values.length ? (
                                values.map(({ text, unit, href }, n) => (
                                  <div key={n}>
                                    {href ? (
                                      <a
                                        href={href}
                                        className="inline-block min-h-11 content-center text-destination underline underline-offset-4"
                                        rel="noopener noreferrer external nofollow"
                                        target="_blank"
                                      >
                                        <bdi dir="ltr">{text}</bdi>
                                      </a>
                                    ) : (
                                      <bdi title={unit}>{text}</bdi>
                                    )}
                                  </div>
                                ))
                              ) : (
                                <span className="text-muted-foreground">{m.asset_versions_missing({}, o)}</span>
                              )}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    ))}
                  </table>
                  {!rows.length && (
                    <p role="status" className="text-sm">
                      {differences ? m.asset_versions_none({}, o) : m.subject_relation_empty_page({}, o)}
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </ResponsiveDialog>
    </>
  );
}
