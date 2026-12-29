import { PlainLink, type PageLink } from '../pages/shared';
import { m } from '../../paraglide/messages.js';
import type { ValueAddress } from './value-address';
import { valueExplanationHref } from './value-explanation-href';
import { withSubjectVisitReturn } from '../pages/subject-visit-navigation';

export function ValueExplanationEntry(
  props: ValueAddress & {
    link?: PageLink;
    title: string;
    locale: string;
    returnTo?: string | undefined;
    label?: string | undefined;
  },
) {
  const href = valueExplanationHref(props, props.locale);
  const Link = props.link ?? PlainLink;
  return (
    <Link
      className="ms-3 inline-flex items-center text-sm text-primary underline underline-offset-4"
      href={props.returnTo ? withSubjectVisitReturn(href, props.returnTo, props.locale) : href}
    >
      {props.label ?? m.value_why({}, { locale: props.locale as never })}
    </Link>
  );
}
