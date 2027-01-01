import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import { text } from './messages';
import type { Client } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Label } from '@rezics/ui/shadcn/label';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';

export const ClientContext = createContext<Client | null>(null);
export function useClient() {
  const client = useContext(ClientContext);
  if (!client) throw new Error('Vault is unavailable.');
  return client;
}

export { kinds } from './messages';

export function observeLifecycle(signal: AbortSignal, suspend: () => void, resume?: () => void) {
  const visible = () => (document.hidden ? suspend() : resume?.());
  window.addEventListener('vault:suspend', suspend, { signal });
  window.addEventListener('vault:resume', visible, { signal });
  window.addEventListener('pagehide', suspend, { signal });
  window.addEventListener('pageshow', visible, { signal });
  window.addEventListener('focus', visible, { signal });
  document.addEventListener('visibilitychange', visible, { signal });
  document.addEventListener('freeze', suspend, { signal });
  document.addEventListener('resume', visible, { signal });
  if (document.hidden || document.documentElement.hasAttribute('data-vault-covered')) suspend();
}

const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
export const date = (iso: string) => dates.format(new Date(iso));

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2 font-bold tracking-tight">
      <RezicsMark product="vault" className="size-6 shrink-0" />
      <span className={compact ? 'max-[449px]:sr-only' : undefined}>{text.app}</span>
    </div>
  );
}

export function Failure({ message }: { message?: string }) {
  return message ? (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  ) : null;
}

export function useTask() {
  const active = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  function run(task: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setPending(true);
    setError('');
    void task()
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : text.failure);
      })
      .finally(() => {
        active.current = false;
        setPending(false);
      });
  }
  return { pending, error, run, clearError: () => setError('') };
}

const DismissPrompt = createContext<(() => void) | undefined>(undefined);

export function CancelPrompt() {
  const dismiss = useContext(DismissPrompt);
  return (
    <Button variant="ghost" type="button" onClick={dismiss}>
      {text.cancel}
    </Button>
  );
}

export function Prompt({
  title,
  description,
  close,
  onClosing,
  children,
}: {
  title: ReactNode;
  description: ReactNode;
  close: () => void;
  onClosing?: () => void;
  children: ReactNode;
}) {
  const [trigger] = useState(() => document.activeElement);
  // Give the dialog its closing render so it can restore keyboard focus.
  const [open, setOpen] = useState(true);
  function change(next: boolean) {
    if (!next) onClosing?.();
    setOpen(next);
  }
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={change}
      onOpenChangeComplete={(visible) => {
        if (!visible) close();
      }}
      title={title}
      description={description}
      closeLabel={text.close}
      finalFocus={() => (trigger instanceof HTMLElement && trigger.isConnected ? trigger : false)}
    >
      <DismissPrompt value={() => change(false)}>{children}</DismissPrompt>
    </ResponsiveDialog>
  );
}

export function DeviceIdentity({ device, label }: { device: string; label: string }) {
  return (
    <NativeDisclosure label={label}>
      <Value label={text.deviceId} value={device} />
    </NativeDisclosure>
  );
}

export function useFieldError() {
  const [issue, setIssue] = useState<{ name: string; message: string }>();
  function reject(form: HTMLFormElement, name: string, message: string) {
    setIssue({ name, message });
    const input = form.elements.namedItem(name);
    if (input instanceof HTMLInputElement) {
      input.focus();
      input.select();
    }
  }
  return {
    reject,
    clear: () => setIssue(undefined),
    problem: (name: string) => (issue?.name === name ? issue.message : undefined),
  };
}

export function Field({
  label,
  hint,
  problem,
  ...props
}: ComponentProps<'input'> & { label: string; hint?: string; problem?: string }) {
  const id = useId();
  return (
    <>
      <Label className="grid min-w-0 gap-2 leading-snug">
        {label}
        <Input
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          aria-invalid={problem ? true : undefined}
          aria-describedby={hint || problem ? id : undefined}
          {...props}
        />
      </Label>
      {(problem || hint) && (
        <div id={id} className="-mt-2">
          {problem ? <Failure message={problem} /> : <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      )}
    </>
  );
}

export function CopyButton({ label, value }: { label: string; value: string }) {
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(''), 2500);
    return () => clearTimeout(timer);
  }, [status]);
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        type="button"
        className="ui-touch-target"
        title={text.copy(label)}
        aria-label={text.copy(label)}
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(
            () => setStatus(text.copied),
            () => setStatus(text.copyError),
          );
          if (!navigator.clipboard) setStatus(text.copyError);
        }}
      >
        {status === text.copied ? <Check /> : <Copy />}
      </Button>
      <span role="status" className={status === text.copyError ? 'text-xs text-destructive' : 'sr-only'}>
        {status}
      </span>
    </>
  );
}

export function useReveal() {
  const [shown, setShown] = useState(false);
  useLayoutEffect(() => {
    if (!shown) return;
    const hide = () => setShown(false);
    const timer = setTimeout(hide, 30000);
    const listeners = new AbortController();
    window.addEventListener('blur', hide, { signal: listeners.signal });
    observeLifecycle(listeners.signal, hide);
    return () => {
      clearTimeout(timer);
      listeners.abort();
    };
  }, [shown]);
  return [shown, setShown] as const;
}

export function Value({ label, value, secret = false }: { label: string; value: string; secret?: boolean }) {
  const [shown, setShown] = useReveal();
  const action = shown ? text.hide(label) : text.show(label);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="mt-1 font-mono whitespace-pre-wrap select-text">{secret && !shown ? '••••••••' : value}</div>
      </div>
      {secret && (
        <Button
          variant="ghost"
          size="icon"
          type="button"
          className="ui-touch-target"
          title={action}
          aria-label={action}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          {shown ? <EyeOff /> : <Eye />}
        </Button>
      )}
      <CopyButton label={label} value={value} />
    </div>
  );
}
