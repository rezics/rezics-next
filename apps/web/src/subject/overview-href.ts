import { slug } from '@rezics/definitions/slug';

export type SubjectHrefInput = { id: string; label: string };

export type SubjectHref = {
  to: '/subjects/$id/$slug';
  params: { id: string; slug: string };
  href: string;
};

export function overviewHref(subject: SubjectHrefInput, locale: string): SubjectHref {
  const subjectSlug = slug(subject.label);
  return {
    to: '/subjects/$id/$slug',
    params: { id: subject.id, slug: subjectSlug },
    href: `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(subject.id)}/${subjectSlug}`,
  };
}
