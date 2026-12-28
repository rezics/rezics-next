import { relatedWorkDirectory, pickText, type SubjectStreams } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useLocation } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { relationDefinitions } from '../../subject/relations';
import type { PageDocument } from './render';

export type { SubjectStreams } from '@rezics/composition';

/** The only relation labels a stream entry reads; the Subject's relation definitions satisfy this shape. */
type StreamRelation = { label: string; forwardLabel?: string };

/** Keep the original document for planning. Only its selected stream participates in rendering. */
export function selectedStreamDocument(document: PageDocument, streams: SubjectStreams | undefined): PageDocument {
  const directory = relatedWorkDirectory(document);
  if (directory)
    return {
      ...document,
      content: document.content.filter(({ props }) => props.id === (streams?.selected ?? directory)),
    };
  if (!streams?.selected) return document;
  const other = new Set(streams.entries.filter(({ node }) => node !== streams.selected).map(({ node }) => node));
  const visit = (nodes: PageDocument['content']): PageDocument['content'] =>
    nodes.flatMap((node) => {
      if (other.has(node.props.id)) return [];
      const props = { ...node.props };
      for (const [name, value] of Object.entries(props))
        if (Array.isArray(value) && value.length && typeof value[0]?.type === 'string') props[name] = visit(value);
      return [{ ...node, props }];
    });
  return { ...document, content: visit(document.content) };
}

/** Select a native node's first window while retaining the current Subject, locale and population. */
export function subjectStreamHref(href: string, node: string): string {
  const url = new URL(href, 'https://rezics.invalid');
  url.searchParams.set('node', node);
  if (url.pathname.endsWith('/relations')) {
    // Evidence belongs to the previous statement and must never follow a group switch.
    for (const key of ['evidence', 'evidenceProperty', 'evidenceKey']) url.searchParams.delete(key);
  }
  for (const key of ['cursor', 'streamProperty', 'streamDirection', 'history', 'focus']) url.searchParams.delete(key);
  return `${url.pathname}${url.search}#${node}`;
}

export function creditStreamHref(base: string, property: string) {
  return subjectStreamHref(base, `credit-${property.replace(':', '-')}`);
}

/** A URL-backed role directory works with keyboard navigation and without JavaScript. */
type SubjectStreamDirectoryProps = {
  streams: SubjectStreams | undefined;
  baseHref?: string | undefined;
  document: PageDocument;
  locale: string;
  relations?: Record<string, StreamRelation> | undefined;
};

/** Role links describe configured choices, including properties with no visible preview. */
export function CreditRoleDirectory({
  definitions,
  ...props
}: SubjectStreamDirectoryProps & { definitions?: { properties: Record<string, unknown> } | undefined }) {
  const { streams, document, locale } = props;
  if (!streams?.entries.length) return null;
  const displayed = new Set(document.content.map(({ props }) => props.id));
  if (
    !document.content.every((node) => node.type === 'Credits' && node.props.paged === true) ||
    !streams.entries.some(({ node }) => !displayed.has(node))
  )
    return streams.selected ? <SubjectStreamDirectory {...props} /> : null;

  const roles = definitions
    ? relationDefinitions(
        definitions,
        streams.entries.map(({ property }) => property),
        locale,
      )
    : {};
  return (
    <NativeDisclosure label={m.subject_credit_role({}, { locale: locale as never })}>
      <SubjectStreamNav {...props} streams={streams} relations={{ ...roles, ...props.relations }} />
    </NativeDisclosure>
  );
}

/** Views with fewer than two streams render nothing here, so they never need the router. */
export function SubjectStreamDirectory(props: SubjectStreamDirectoryProps) {
  if (
    !props.streams ||
    !props.streams.entries.length ||
    (props.streams.entries.length === 1 &&
      (!props.streams.selected || props.streams.entries[0]?.node === props.streams.selected))
  )
    return null;
  return <SubjectStreamNav {...props} streams={props.streams} />;
}

function SubjectStreamNav({
  streams,
  baseHref,
  document,
  locale,
  relations,
}: SubjectStreamDirectoryProps & { streams: SubjectStreams }) {
  const location = useLocation();
  const titles = new Map<string, string>();
  const visit = (nodes: PageDocument['content']) => {
    for (const node of nodes) {
      const title = node.props.title;
      if (typeof title === 'string') titles.set(node.props.id, title);
      else if (title && typeof title === 'object' && !Array.isArray(title))
        titles.set(node.props.id, pickText(title as Record<string, string>, locale).text);
      for (const value of Object.values(node.props))
        if (Array.isArray(value) && value.length && typeof value[0]?.type === 'string') visit(value);
    }
  };
  visit(document.content);
  return (
    <nav
      data-slot="subject-streams"
      aria-label={
        document.content.every((node) => node.type === 'Credits')
          ? streams.entries[0]?.direction === 'forward'
            ? m.subject_credits({}, { locale: locale as never })
            : m.subject_works({}, { locale: locale as never })
          : m.subject_relations({}, { locale: locale as never })
      }
      className="flex min-w-0 flex-wrap gap-4"
    >
      {streams.entries.map((entry) => {
        const relation = relations?.[entry.property];
        const label =
          titles.get(entry.node) ||
          (entry.direction === 'forward' ? relation?.forwardLabel : relation?.label) ||
          m.subject_value_unlabelled({}, { locale: locale as never });
        const disambiguate =
          relatedWorkDirectory(document) && relation?.label && relation.label === relation.forwardLabel;
        return (
          <a
            key={entry.node}
            href={subjectStreamHref(baseHref ?? location.publicHref, entry.node)}
            aria-current={entry.node === streams.selected ? 'page' : undefined}
            className={cn(
              buttonVariants({ variant: entry.node === streams.selected ? 'secondary' : 'outline' }),
              'ui-control h-auto max-w-full text-start whitespace-normal wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            )}
          >
            {label}
            {disambiguate &&
              ' · ' +
                (entry.direction === 'inverse'
                  ? m.subject_connections_in({}, { locale: locale as never })
                  : m.subject_connections_out({}, { locale: locale as never }))}
          </a>
        );
      })}
    </nav>
  );
}
