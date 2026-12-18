import { pageDocumentReferences, pickText } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { CandidateValue } from '../../../pages/scalar-value';
import { ProfilePassage } from '../../../pages/showcase-people/presentation';
import { LanguageTag } from '../../../pages/values';
import { linkClass, linkColor, type PageLink, type Snak } from '../../../pages/shared';
import { subjectHref } from '../../../../subject/subject-href';
import { m } from '../../../../paraglide/messages.js';
import type { OrganizationReading } from '../index';

export const organizationControl = cn(
  buttonVariants({ variant: 'link' }),
  'ui-control justify-start text-start',
  'underline',
);

/** Values and every evidence part use their own admitted definition and disclosed target. */
export function OrganizationValue({
  part,
  read,
  documents,
  locale,
  link: Link,
  compact = false,
}: {
  part: Snak & { id?: string };
  read: OrganizationReading;
  documents?: unknown;
  locale: string;
  link: PageLink;
  compact?: boolean;
}) {
  const o = { locale: locale as never };
  const definition = read.release.properties[part.property.id];
  if (!definition || definition.datatype !== part.property.data_type)
    return <span>{m.candidate_value_unavailable({}, o)}</span>;
  if (part.value.type === 'value' && part.property.data_type === 'wikibase-item') {
    const id = part.value.content;
    const related = read.public.related;
    if (typeof id !== 'string' || !Object.hasOwn(related, id) || !related[id])
      return <span>{m.subject_relation_unavailable({}, o)}</span>;
    const target = pickText(related[id].labels, locale);
    return (
      <Link
        href={subjectHref({ id, label: target.text }, locale).href}
        lang={target.lang ?? undefined}
        className={compact ? cn(linkClass, linkColor, 'hover:underline') : organizationControl}
      >
        {target.text || m.subject_value_unlabelled({}, o)}
      </Link>
    );
  }
  // Only the native rank/language selection can use the page's authorized document body.
  if (
    part.value.type === 'value' &&
    part.property.data_type === 'document' &&
    (!part.id || pageDocumentReferences(read.public.subject, [part.property.id], locale)[0]?.candidate !== part.id)
  )
    return <span>{m.candidate_value_unavailable({}, o)}</span>;
  const content = part.value.type === 'value' ? part.value.content : undefined;
  const language =
    content && typeof content === 'object' && 'language' in content && typeof content.language === 'string'
      ? content.language
      : undefined;
  const value = (
    <CandidateValue
      snak={part}
      related={read.public.related}
      subject={read.public.subject.id}
      documents={documents}
      locale={locale}
      link={Link}
    />
  );
  return (
    <div className="min-w-0 space-y-1">
      {part.property.data_type === 'document' ? (
        <ProfilePassage subject={read.public.subject.id} statement={part} documents={documents} locale={locale}>
          {value}
        </ProfilePassage>
      ) : (
        value
      )}
      {language && (!compact || language !== locale) && <LanguageTag lang={language} locale={locale} />}
    </div>
  );
}
