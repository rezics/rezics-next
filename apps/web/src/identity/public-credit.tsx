import { accountLookupHref } from '../subject/subject-href';

/** Only a current public handle can lead from a credit to a profile. */
export function PublicCredit({
  locale,
  handle,
  name,
}: {
  locale: string;
  handle?: string | null | undefined;
  name?: string | null | undefined;
}) {
  const href = accountLookupHref(locale, handle);
  if (!href) return <bdi>{name}</bdi>;
  return (
    <a
      href={href}
      className="wrap-anywhere underline decoration-muted-foreground/50 underline-offset-4 hover:text-foreground"
    >
      {name && name !== `@${handle}` ? <bdi>{name} </bdi> : null}
      <bdi dir="ltr">@{handle}</bdi>
    </a>
  );
}
