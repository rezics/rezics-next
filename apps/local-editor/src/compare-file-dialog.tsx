import { useRef, useState, type RefObject } from 'react';
import { FolderOpen } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { ComparisonDialog } from './comparison-dialog.tsx';
import type { LocalSession } from './local-session.ts';
import { useMarkdownPicker } from './markdown-picker.tsx';

export function CompareFileDialog({
  input,
  session,
  onClose,
  onSource,
}: {
  input: RefObject<HTMLInputElement | null>;
  session: LocalSession;
  onClose: () => void;
  onSource: (line: number) => void;
}) {
  const [{ visit, edits }] = useState(() => ({ visit: session.visit, edits: session.source }));
  const { picker, chooseFile, reading, error, copy } = useMarkdownPicker(16, { input, onCancel: onClose });
  const choose = useRef<HTMLButtonElement>(null);
  const current = () => visit === session.visit && edits === session.source;
  const stale = !current();

  if (copy && !stale)
    return (
      <ComparisonDialog
        name={session.name}
        edits={edits}
        earlier={copy}
        onCancel={onClose}
        onSource={(line) => (current() ? onSource(line) : onClose())}
      />
    );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent showCloseButton={false} initialFocus={stale ? undefined : choose} finalFocus={false}>
        <DialogTitle>Compare with an earlier file</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {stale ? (
            'The draft changed. Close and start again.'
          ) : (
            <>
              Check <bdi className="font-semibold text-foreground">{session.name}</bdi> including unsaved edits. Choose
              one UTF-8 Markdown file up to 16 MiB. Both files stay unchanged.
            </>
          )}
        </DialogDescription>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {picker}
        <DialogFooter>
          <Button className="ui-control" variant="outline" onClick={onClose}>
            {stale ? 'Close' : 'Cancel'}
          </Button>
          {!stale && (
            <Button className="ui-control" ref={choose} disabled={reading} onClick={chooseFile}>
              <FolderOpen aria-hidden />
              {reading ? 'Reading file…' : 'Choose earlier file…'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
