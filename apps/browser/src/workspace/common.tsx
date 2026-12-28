import { useEffect, useState, type ReactNode } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { FormActions } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { errorText } from './library';

export function useDraftWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}

export function Dialog({
  title,
  children,
  close,
  save,
  secondary,
  label = 'Save',
  danger = false,
  disabled = false,
  formClassName = '',
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  save?: (form: FormData, event: Event) => Promise<unknown>;
  secondary?: (value: string) => Promise<unknown>;
  disabled?: boolean;
  label?: string;
  danger?: boolean;
  formClassName?: string;
}) {
  const [trigger] = useState(() => document.activeElement);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setError(''), [title]);
  return (
    <ResponsiveDialog
      title={title}
      description={null}
      closeLabel="Close"
      open={open}
      onOpenChange={(next) => {
        if (!busy) setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
      finalFocus={() => {
        if (trigger instanceof HTMLElement && trigger.isConnected && trigger !== document.body) return trigger;
        // Launching a review from search replaces the field with its trigger.
        if (trigger?.hasAttribute('data-workspace-query'))
          return document.querySelector<HTMLButtonElement>('[data-workspace-find]') ?? false;
        return false;
      }}
    >
      <form
        className={'workspace-form ' + formClassName}
        onSubmit={async (event) => {
          event.preventDefault();
          if (!open || !save || busy) return;
          const button = (event.nativeEvent as SubmitEvent).submitter;
          const alternate = button instanceof HTMLButtonElement && button.name === 'secondary';
          if (alternate ? !secondary : disabled) return;
          const data = new FormData(event.currentTarget);
          setBusy(true);
          try {
            if (alternate) await secondary!(button.value);
            else await save(data, event.nativeEvent);
            setOpen(false);
          } catch (e) {
            setError(errorText(e));
            setBusy(false);
          }
        }}
      >
        {children}
        {error && <p role="alert">{error}</p>}
        {save && (
          <FormActions className="justify-end">
            <Button variant="ghost" type="button" className="ui-control" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              className="ui-control"
              variant={danger ? 'destructive' : 'default'}
              disabled={busy || disabled}
            >
              {label}
            </Button>
          </FormActions>
        )}
      </form>
    </ResponsiveDialog>
  );
}

export const field = (data: FormData, name: string) => String(data.get(name) ?? '').trim();
