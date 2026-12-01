import type { SubjectRead } from '@rezics/client';
import { MetaLine } from '@rezics/ui/meta-line';
import { webUrl } from '../pages/shared';

const sourceLink =
  'text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Displays already admitted source records. Licence and attribution are independent native values. */
export function SourceRecordList({
  sources,
  empty,
  rel,
}: {
  sources: Readonly<SubjectRead['subject']['sourceRecords']>;
  empty: string;
  rel?: string;
}) {
  if (!sources.length) return <p className="text-muted-foreground">{empty}</p>;

  return (
    <ul className="min-w-0 space-y-2">
      {sources.map(({ name, url, licence, attribution }) => (
        <li key={`${name}:${url}`} className="min-w-0 wrap-anywhere">
          {webUrl(url) ? (
            <a href={url} rel={rel} className={sourceLink}>
              {name}
            </a>
          ) : (
            <span>{name}</span>
          )}
          {(licence?.id || attribution) && (
            <p className="text-sm text-muted-foreground">
              <MetaLine
                items={[
                  licence?.url && webUrl(licence.url) ? (
                    <a href={licence.url} rel={rel} className={sourceLink}>
                      {licence.id}
                    </a>
                  ) : (
                    licence?.id
                  ),
                  attribution,
                ]}
              />
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
