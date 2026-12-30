import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ExternalLink } from 'lucide-react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { reviewedSeries, seriesHref } from '../knowledge/series/address';
import { m } from '../paraglide/messages.js';
import { pageHeadContext } from '../shell/head-context';
import { showcaseIdentifier, showcaseTarget, type ShowcaseResult } from './profile-showcase';

export function seriesCount(id: string) {
  return m.profile_series_count({ count: reviewedSeries(id)!.requests.length });
}

/** Opening a local file must not resolve any address. Show the pinned order even before applying. */
export function ProfileAddress({ url }: { url: string }) {
  const target = url && showcaseTarget(url, pageHeadContext('/').origin);

  const address = (
    <bdi dir="ltr" className="block text-muted-foreground wrap-anywhere">
      {url || m.settings_profile_https_link()}
    </bdi>
  );
  if (!target || target === 'invalid') return address;
  if (target.kind === 'note')
    return (
      <details>
        <NativeDisclosureSummary className="ui-control py-2 text-muted-foreground">
          {m.profile_showcase_note()} · <bdi dir="ltr">{shortenIdentifier(showcaseIdentifier(target))}</bdi>
        </NativeDisclosureSummary>
        {address}
      </details>
    );
  if (target.kind !== 'series') return address;
  const series = reviewedSeries(target.id)!;
  const versions = series.requests.map(({ citation }) => citation!.publicationId!);
  return (
    <details>
      <NativeDisclosureSummary className="py-2 text-muted-foreground">
        {m.knowledge_series_title()} · {seriesCount(target.id)}
        <bdi dir="ltr" className="block font-mono text-xs">
          {versions.map((version, index) => (
            <span className="inline-block" key={index}>
              {index ? ' → ' : ''}
              {shortenIdentifier(version, versions)}
            </span>
          ))}
        </bdi>
      </NativeDisclosureSummary>
      {address}
    </details>
  );
}

export function SeriesCheck({
  id,
  result,
  retry,
  edit,
}: {
  id: string;
  result: ShowcaseResult | undefined;
  retry: () => void;
  edit?: ((path: string) => void) | undefined;
}) {
  const { locale, requests } = reviewedSeries(id)!;
  const versions = requests.map(({ citation }) => citation!.publicationId!);
  return (
    <div className="min-w-0 space-y-1 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center gap-x-3">
        {edit ? (
          <a
            href={id}
            target="_blank"
            rel="noreferrer"
            className="ui-control inline-flex items-center gap-1 font-medium underline underline-offset-4"
          >
            {m.knowledge_series_open()} <ExternalLink aria-hidden className="size-4" />
          </a>
        ) : null}
        {result && result.state !== 'public' && (
          <Button type="button" className="ui-control" variant="outline" onClick={retry}>
            {m.changes_retry()}
          </Button>
        )}
      </div>
      <div role="status">
        {!result ? (
          m.author_erasure_checking()
        ) : !result.notes ? (
          m.profile_showcase_failed()
        ) : (
          <ol className="space-y-1">
            {result.notes.map((note, index) => (
              <li key={index} className="flex flex-wrap items-start gap-x-2 gap-y-1">
                <span className="tabular-nums text-muted-foreground">{index + 1}.</span>
                <bdi className="min-w-0 grow basis-40">
                  {note.state === 'public'
                    ? note.title
                    : note.state === 'hidden'
                      ? m.knowledge_series_missing()
                      : m.profile_showcase_failed()}
                </bdi>
                <bdi dir="ltr" className="font-mono text-xs leading-5 text-muted-foreground">
                  {shortenIdentifier(versions[index]!, versions)}
                </bdi>
                {edit && note.state === 'hidden' && requests.length > 2 && (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control ms-auto"
                    onClick={() => {
                      const next = seriesHref(
                        locale,
                        requests.filter((_, i) => i !== index),
                      );
                      if (next) edit(next);
                    }}
                  >
                    {m.profile_series_remove({ position: index + 1 })}
                  </Button>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
      {edit && <p className="max-w-prose text-muted-foreground">{m.profile_series_repair()}</p>}
    </div>
  );
}
