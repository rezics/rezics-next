import { collectionTargetIdentity, nativeTargetFamily, type CollectionTarget } from '@rezics/operations/resource';
import { pageText } from '../../features/pages/shared';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';
import { resourceHref, resourceKindLabel, resourceTitle } from '../../shell/resource-href';
import { subjectHref } from '../../subject/subject-href';
import type { CollectionMember } from '../reads';
import { libraryTitleValue } from '../title';

type Member = Pick<CollectionMember, 'resource' | 'subjectId' | 'subject'>;

export function memberTarget(member: Member): CollectionTarget | null {
  if (member.subject) return { family: 'subject', id: member.subjectId ?? member.subject.id };
  if (!member.resource) return null;
  return collectionTargetIdentity(member.resource);
}

export function memberType({ subject, resource }: Member) {
  if (subject?.typeLabel) return { id: subject.type, label: subject.typeLabel };
  if (!resource) return;
  const family = resource.post?.isReply ? 'reply' : nativeTargetFamily(resource);
  return { id: 'resource:' + family, label: resourceKindLabel(resource) };
}

export function memberLabel({ subject, resource }: Member, locale: Locale = getLocale()) {
  if (subject) return pageText(libraryTitleValue(subject.label), locale);
  if (!resource) return;
  const text = resourceTitle(resource, locale);
  return { text, lang: undefined };
}

export function memberTitle(member: Member | undefined): string {
  return member && (member.subject || member.resource)
    ? memberLabel(member)?.text || m.subject_value_unlabelled()
    : m.library_subject_unavailable();
}

export function memberHref(member: Member, locale: Locale, copy = false): string | null {
  if (member.subject)
    return subjectHref({ id: member.subject.id, label: memberLabel(member, locale)!.text }, locale).href;
  return member.resource ? resourceHref(locale, member.resource, copy) : null;
}
