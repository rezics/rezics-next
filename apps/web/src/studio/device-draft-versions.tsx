import { fullDateTime } from '@rezics/ui/relative-time';
import { DocumentBody } from '../document-body';
import { getLocale } from '../paraglide/runtime.js';
import type { DeviceDraft } from './device-draft';
import { deviceDraftCopy } from './device-draft-copy';

export function DeviceDraftVersions({
  draft,
  local = draft.local,
}: {
  draft: DeviceDraft;
  local?: DeviceDraft['local'];
}) {
  const locale = getLocale();
  const copy = deviceDraftCopy[locale];
  const versions = [
    ['base', draft.base],
    ['local', local],
    ['current', draft.current],
    ['receipt', draft.receipt],
  ] as const;
  return (
    <details className="min-w-0">
      <summary className="cursor-pointer py-2 font-medium">{copy.compare}</summary>
      {draft.submission === 'unknown' ? <p role="status">{copy.unknown}</p> : null}
      <p className="text-sm text-muted-foreground">{copy.compareHelp}</p>
      <div className="my-3 grid gap-4 md:grid-cols-2">
        {versions.map(([kind, version]) =>
          version ? (
            <section
              key={kind}
              className="min-w-0 space-y-2 border-t border-border pt-3 [overflow-wrap:anywhere]"
            >
              <h4 className="font-semibold">{copy[kind]}</h4>
              <p dir="auto">{version.title}</p>
              {'savedAt' in version ? (
                <time
                  className="block text-sm text-muted-foreground"
                  dateTime={version.savedAt}
                  title={version.savedAt}
                >
                  {fullDateTime(version.savedAt, locale)}
                </time>
              ) : null}
              <DocumentBody locale={locale} document={version.body} />
            </section>
          ) : null,
        )}
      </div>
    </details>
  );
}
