import type { FeedContentItem } from '@rezics/client';
import type { ReactNode } from 'react';
import { subjectHref } from '../subject/subject-href';
import { isPublicationScopeId } from './publication-scope';

type Props = { text: string; locale: string; mentions?: FeedContentItem['summary']['subjectMentions'] };

export function PostSubjectLink({ subjectId, label, locale }: { subjectId: string; label: string; locale: string }) {
  return (
    <a
      href={subjectHref({ id: subjectId, label }, locale).href}
      className="pointer-events-auto relative text-primary underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
    >
      {label}
    </a>
  );
}

/** A clipped prefix may end inside a label. Never find another occurrence or expose text beyond that prefix. */
export function PostProseText({ text, locale, mentions }: Props) {
  if (!mentions?.length) return text;
  const parts: ReactNode[] = [];
  let start = 0;
  for (const { subjectId, offset, label } of mentions) {
    if (
      !Number.isInteger(offset) ||
      offset < start ||
      !label.trim() ||
      !text.startsWith(label, offset) ||
      !isPublicationScopeId(subjectId)
    )
      continue;
    if (offset > start) parts.push(text.slice(start, offset));
    parts.push(<PostSubjectLink key={offset} subjectId={subjectId} label={label} locale={locale} />);
    start = offset + label.length;
  }
  parts.push(text.slice(start));
  return parts;
}
