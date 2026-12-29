import { subjectHref } from '../../subject/subject-href';

export function PublicByline({
  byline,
  locale,
  offline = false,
}: {
  byline: { subjectId?: string; label: string };
  locale: string;
  offline?: boolean;
}) {
  const { label, subjectId } = byline;
  return subjectId && !offline ? (
    <a
      className="wrap-anywhere underline underline-offset-4 hover:no-underline"
      href={subjectHref({ id: subjectId, label }, locale).href}
    >
      <bdi>{label}</bdi>
    </a>
  ) : (
    <bdi className="wrap-anywhere">{label}</bdi>
  );
}
