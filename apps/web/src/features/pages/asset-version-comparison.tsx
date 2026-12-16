import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { ArrowLeftRight, ChevronDown, GitCompareArrows, ListFilter } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { defaultReader, type Reader } from '../../subject/reader';
import { subjectViewHref } from '../../subject/subject-href';
import { loadVersionComparison } from './asset-version-comparison-actions';
import type { ComparisonAddress, VersionComparison } from './asset-version-comparison-read';
import { linkClass, linkColor, type PageLink, type Subject } from './shared';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import type { PublicationDefinitions } from './subject-metadata';

type Props = {
  subject: Subject;
  definitions: PublicationDefinitions | undefined;
  locale: string;
  reader?: Reader | undefined;
  realm?: string | undefined;
  viewer?: string | null | undefined;
  link: PageLink;
};

export function AssetVersionComparison({
  subject,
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
  return <Comparison key={lifetime.key} address={address} link={link} current={lifetime.isCurrent} />;
}

const button = 'h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere';

function Comparison({
  address,
  link: Link,
  current,
}: {
  address: ComparisonAddress;
  link: PageLink;
  current: () => boolean;
}) {
  const panel = useId();
  const request = useRef<AbortController | null>(null);
  const [result, setResult] = useState<VersionComparison>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [cursor, setCursor] = useState<string>();
  const [differences, setDifferences] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  const { locale, realm } = address;
  const o = { locale: locale as never };
  const title = m.asset_versions_compare({}, o);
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
      setResult(body);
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
  const visit = (item: VersionComparison['selection'][number]) => (
    <Link
      href={subjectViewHref(item, locale, 'overview', realm ? 'realm=' + encodeURIComponent(realm) : '')}
      lang={item.lang}
      className={linkColor + ' ' + linkClass + ' hover:underline wrap-anywhere'}
    >
      <bdi>{item.label}</bdi>
    </Link>
  );
  return (
    <section aria-label={title} className="min-w-0 space-y-3">
      <Button
        type="button"
        size="sm"
        variant="outline"
        className={button}
        aria-controls={panel}
        aria-expanded={open}
        onClick={() => (open ? close() : void read())}
      >
        <GitCompareArrows aria-hidden />
        {title}
        <ChevronDown aria-hidden className={open ? 'rotate-180' : ''} />
      </Button>
      <div id={panel} hidden={!open} className="min-w-0 space-y-3">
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
                <p role="status">{m.asset_versions_empty({}, o)}</p>
                {result.selection.map((item) => (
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
                            {result.choices.length > 2 && (
                              <NativeSelect
                                className="w-full max-w-full"
                                aria-label={side[index]}
                                value={item.id}
                                disabled={loading}
                                onChange={(event) =>
                                  void read(
                                    ids?.map((id, i) => (index === i ? event.currentTarget.value : id)),
                                    cursor,
                                  )
                                }
                              >
                                {result.choices.map((option) => (
                                  <NativeSelectOption
                                    key={option.id}
                                    lang={option.lang}
                                    value={option.id}
                                    disabled={option.id === ids?.[1 - index]}
                                  >
                                    {option.label}
                                  </NativeSelectOption>
                                ))}
                              </NativeSelect>
                            )}
                            <div>{visit(item)}</div>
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
                                      className={linkColor + ' ' + linkClass + ' hover:underline'}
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
                <p className="text-sm text-muted-foreground">{m.asset_versions_scope({}, o)}</p>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
