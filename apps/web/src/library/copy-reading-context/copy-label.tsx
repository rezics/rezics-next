import { LibraryDisclosureSummary } from '../disclosure-summary';
import { ResourceIdentifier } from '../../resource-identifier';
import { downloadLocalBlob } from '../../shell/local-download';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { copiesSubjectId } from '../copies-query';

function labelIdentifier(id: string, label = m.library_loans_copy_id()) {
  return `${label}: ${id}`;
}

/** A label may have been printed in another locale. Never infer a copy from a title or a loan ID. */
export function pastedCopyLabel(text: string) {
  const lines = text.trim().split(/\r\n?|\n/);
  if (lines.length > 2) return;
  const identifier = lines.at(-1)!;
  const id = copiesSubjectId(identifier.slice(-36));
  if (!id) return;
  const labels = locales.map((locale) => m.library_loans_copy_id({}, { locale }));
  if (lines.length === 2 && labels.some((label) => lines[0]!.startsWith(label + ':'))) return;
  return labels.some((label) => identifier === labelIdentifier(id, label)) ? id : undefined;
}

function downloadCopyLabel(copyId: string, identifier: string, title?: string) {
  const text = [title?.replace(/[\r\n]+/g, ' '), identifier].filter(Boolean).join('\n') + '\n';
  downloadLocalBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), `copy-${copyId}.txt`);
}

export function CopyLabel({
  copyId,
  externalItemId,
  title,
  canDownload,
  showId = true,
  disabled = false,
}: {
  copyId: string;
  externalItemId?: string | null | undefined;
  title?: string | undefined;
  canDownload?: () => boolean;
  disabled?: boolean;
  showId?: boolean;
}) {
  const idLabel = m.library_loans_copy_id();
  return (
    <div className="grid min-w-0 justify-items-start gap-2 text-sm [overflow-wrap:anywhere]" data-slot="copy-label">
      {showId ? (
        <details className="min-w-0 max-w-full text-muted-foreground">
          <LibraryDisclosureSummary className="py-1">{m.library_copy_compare_identifiers()}</LibraryDisclosureSummary>
          <dl className="space-y-1">
            <div>
              <dt>{idLabel}</dt>
              <dd>
                <ResourceIdentifier full label={idLabel} value={copyId} />
              </dd>
            </div>
            {externalItemId && (
              <div>
                <dt>{m.library_copy_item_id()}</dt>
                <dd>
                  <ResourceIdentifier full label={m.library_copy_item_id()} value={externalItemId} />
                </dd>
              </div>
            )}
          </dl>
        </details>
      ) : null}
      {canDownload ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ui-control-sm"
          disabled={disabled}
          onClick={() => {
            if (!disabled && canDownload()) downloadCopyLabel(copyId, labelIdentifier(copyId, idLabel), title);
          }}
        >
          {m.library_copy_label_download()}
        </Button>
      ) : null}
    </div>
  );
}
