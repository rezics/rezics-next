import type { CoverSummary } from './cover-model.ts';

function sourceHref(url: string) {
  try {
    const { protocol } = new URL(url);
    if (protocol === 'https:' || protocol === 'http:') return url;
  } catch {
    // An invalid source address does not erase the supplied publisher's name.
  }
}

export function ImageCreditText({
  credit,
  via,
  ugc = false,
}: {
  credit: NonNullable<CoverSummary['credit']>;
  via: string;
  ugc?: boolean;
}) {
  const source = credit.via;
  const href = source && sourceHref(source.url);
  return (
    <>
      <bdi>
        {!ugc && '© '}
        {credit.rightsHolder}
      </bdi>
      {source?.name ? (
        <>
          {' · '}
          {via}{' '}
          {href ? (
            <a
              href={href}
              rel={ugc ? 'noopener noreferrer nofollow ugc' : 'noopener noreferrer nofollow'}
              className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <bdi>{source.name}</bdi>
            </a>
          ) : (
            <bdi>{source.name}</bdi>
          )}
        </>
      ) : null}
      {credit.license ? (
        <>
          {' '}
          · <bdi>{credit.license}</bdi>
        </>
      ) : null}
    </>
  );
}

/** One image's credit, shared by the open viewer and the destination's source list. */
export function CoverCreditLine({
  credit,
  via,
  label,
  full = false,
}: {
  credit: NonNullable<CoverSummary['credit']>;
  via: string;
  label?: string;
  full?: boolean;
}) {
  return (
    <span
      className="block min-w-0 max-w-full text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]"
      data-cover-credit
    >
      {label && <span className="me-2 font-medium">{label}</span>}
      <ImageCreditText credit={credit} via={via} />
      {full && Array.isArray(credit.obligations)
        ? credit.obligations.map((obligation, index) =>
            typeof obligation === 'string' ? (
              <span key={index}>
                {' '}
                · <bdi>{obligation}</bdi>
              </span>
            ) : null,
          )
        : null}
    </span>
  );
}
