import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';

function downloadCopyLabel(copyId: string, identifier: string, title?: string) {
  const text = [title, identifier].filter(Boolean).join('\n') + '\n';
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  try {
    link.href = url;
    link.download = `copy-${copyId}.txt`;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function CopyLabel({
  copyId,
  title,
  canDownload,
  disabled = false,
}: {
  copyId: string;
  title?: { text: string; lang?: string | undefined } | undefined;
  canDownload?: () => boolean;
  disabled?: boolean;
}) {
  const idLabel = m.library_loans_copy_id();
  return (
    <div className="grid min-w-0 justify-items-start gap-2 text-sm [overflow-wrap:anywhere]" data-slot="copy-label">
      {title?.text ? (
        <bdi lang={title.lang} className="font-medium">
          {title.text}
        </bdi>
      ) : null}
      <p className="text-muted-foreground">
        {idLabel}: <bdi className="font-mono">{copyId}</bdi>
      </p>
      {canDownload ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-auto min-h-7 max-w-full whitespace-normal"
          disabled={disabled}
          onClick={() => {
            if (!disabled && canDownload()) downloadCopyLabel(copyId, `${idLabel}: ${copyId}`, title?.text);
          }}
        >
          {m.library_copy_label_download()}
        </Button>
      ) : null}
    </div>
  );
}
