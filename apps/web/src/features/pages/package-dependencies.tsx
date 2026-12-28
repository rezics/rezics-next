import { useEffect, useRef, useState } from 'react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Reader } from '../../subject/reader';
import { subjectHref } from '../../subject/subject-href';
import { OverviewSection } from './overview-section';
import { pageText, linkClass, linkColor, type Subject, type Related, type PageLink } from './shared';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import type { ConnectionGraph } from './subject-connections';
import { loadSubjectConnections } from './subject-connections-query';
import type { PublicationDefinitions } from './subject-metadata';
import type { AssetField } from './asset-publication';
import { dependencyLevels, type DependencyEntry, requiredDependency } from './package-dependency-levels';

type Props = {
  subject: Subject;
  field: AssetField | undefined;
  definitions: PublicationDefinitions;
  related: Related;
  locale: string;
  reader: Reader;
  realm?: string | undefined;
  viewer?: string | null | undefined;
  link: PageLink;
};

export function PackageDependencies(props: Props) {
  const { subject, definitions, related, reader, locale, realm, viewer } = props;
  const slot = definitions.properties[requiredDependency];
  const lifetime = useSubjectCommunityReading({
    source: subject,
    descriptor: JSON.stringify([subject.id, subject.context, subject.release, realm, viewer, locale]),
    reader: viewer ?? null,
    spoiler: reader.spoilerLevel,
    suitability: reader.suitability,
  });
  if (
    !slot?.relation ||
    slot.datatype !== 'wikibase-item' ||
    !definitions.types[subject.type]?.properties.includes(requiredDependency)
  )
    return null;
  const title = pageText(slot.labels, locale);
  const preview =
    props.field?.rows.map(({ statement, content, qualifiers }) => ({
      id: content,
      label: pageText(related[content]?.labels, locale).text,
      statement: statement.id,
      version: qualifiers[0],
    })) ?? [];
  const count = subject.relationCounts?.[requiredDependency];
  const canExpand = !realm && subject.context === PAGE_GLOBAL_CONTEXT && lifetime.available;
  if (!title.text || (!preview.length && (count === 0 || !canExpand))) return null;
  return (
    <OverviewSection headingId="package-dependencies" title={title.text} titleLang={title.lang}>
      <DependencyList
        key={lifetime.key}
        {...props}
        preview={preview}
        canExpand={canExpand}
        current={lifetime.isCurrent}
      />
    </OverviewSection>
  );
}

function DependencyList({
  subject,
  viewer,
  locale,
  link: Link,
  preview,
  canExpand,
  current,
}: Props & {
  preview: DependencyEntry[];
  canExpand: boolean;
  current: () => boolean;
}) {
  const [state, setState] = useState<'idle' | 'loading' | 'error' | ConnectionGraph>('idle');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const options = { locale: locale as never };
  async function expand() {
    if (!canExpand || !current() || request.current) return;
    if (typeof state !== 'string') {
      setState('idle');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setState('loading');
    try {
      const result = await loadSubjectConnections({
        data: {
          id: subject.id,
          locale,
          context: subject.context,
          release: subject.release,
          viewer: viewer ?? undefined,
          graph: { properties: [requiredDependency], depth: 2, direction: 'out' },
        },
        signal: controller.signal,
      });
      if (!controller.signal.aborted && current()) {
        setState(
          result.ok && result.id === subject.id && result.release === subject.release && result.graph?.ok
            ? result.graph.body
            : 'error',
        );
      }
    } catch {
      if (!controller.signal.aborted && current()) setState('error');
    } finally {
      request.current = null;
    }
  }
  const graph = canExpand && typeof state !== 'string' ? state : undefined;
  const levels = graph && dependencyLevels(subject.id, graph, preview);
  const rows = levels ? (levels.get(subject.id) ?? []) : preview;
  const entry = (row: DependencyEntry) => (
    <Link href={subjectHref(row, locale).href} className={`${linkColor} ${linkClass} hover:underline`}>
      {row.label}
      {row.version && <bdi className="ms-2 text-muted-foreground">{row.version}</bdi>}
    </Link>
  );
  return (
    <>
      <ul className="space-y-2 text-sm wrap-anywhere">
        {rows.map((row) => {
          const children = row.id !== subject.id ? levels?.get(row.id) : undefined;
          return (
            <li key={row.statement}>
              {entry(row)}
              {children?.length ? (
                <ul className="ms-2 mt-1 space-y-1 border-s ps-4 text-sm">
                  {children.map((child) => (
                    <li key={child.statement}>{entry(child)}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      {canExpand && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-auto min-h-9 whitespace-normal"
          aria-expanded={!!graph}
          disabled={state === 'loading'}
          onClick={expand}
        >
          {state === 'loading'
            ? m.subject_relation_loading({}, options)
            : graph
              ? m.subject_summary_collapse({}, options)
              : m.subject_package_dependencies({}, options)}
        </Button>
      )}
      {state === 'error' && <p role="alert">{m.subject_section_failed({}, options)}</p>}
      {graph && !rows.length && <p role="status">{m.subject_relation_empty_page({}, options)}</p>}
      {!!graph?.truncated.length && <p role="status">{m.subject_connections_truncated({}, options)}</p>}
    </>
  );
}
