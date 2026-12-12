import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useId, useRef, useState } from 'react';

type DraftWordTargetIdentity = Readonly<{ accountId: string; postId: string }>;

export const maxDraftWordTarget = 1_000_000;
const targetDigits = String(maxDraftWordTarget).length;

function validTarget(value: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= maxDraftWordTarget;
}

function parseTarget(value: string | null): number | null {
  const text = value?.trim();
  if (!text || text.length > targetDigits || !/^[0-9]+$/.test(text)) return null;
  const target = Number(text);
  return validTarget(target) ? target : null;
}

type StoredPreference = {
  key: string;
  status: 'ready' | 'unavailable';
  target: number | null;
};

/** A mounted, authorized draft can read and change only its own device-local target. */
export function useDraftWordTarget(identity: DraftWordTargetIdentity | null, isCurrent?: () => boolean) {
  const key = identity && `rezics:studio:word-target:v1:${JSON.stringify([identity.accountId, identity.postId])}`;
  const active = useRef<string | null>(null);
  const admission = useRef(isCurrent);
  admission.current = isCurrent;
  const [stored, setStored] = useState<StoredPreference | null>(null);
  useEffect(() => {
    if (!key || admission.current?.() === false) return;
    active.current = key;
    try {
      const target = parseTarget(window.localStorage.getItem(key));
      setStored({ key, status: 'ready', target });
    } catch {
      setStored({ key, status: 'unavailable', target: null });
    }
    return () => {
      active.current = null;
    };
  }, [key]);

  const preference = key && stored?.key === key && isCurrent?.() !== false ? stored : null;
  return {
    preference,
    target: preference?.target ?? null,
    change(next: number | null): boolean {
      if (!key || active.current !== key || preference?.status !== 'ready' || isCurrent?.() === false) return false;
      if (next !== null && !validTarget(next)) return false;
      try {
        if (next === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, String(next));
        setStored({ key, status: 'ready', target: next });
        return true;
      } catch {
        return false;
      }
    },
  };
}

type WordTargetLabels = Readonly<{
  label: string;
  save: string;
  remove: string;
  invalid: string;
  unavailable: string;
  updateFailed: string;
}>;
type WordTargetSettingsProps = {
  preference: ReturnType<typeof useDraftWordTarget>;
  labels: WordTargetLabels;
};

export function DraftWordTargetSettings({ preference, labels }: WordTargetSettingsProps) {
  const stored = preference.preference;
  if (!stored) return null;
  if (stored.status === 'unavailable') return <p className="text-xs text-muted-foreground">{labels.unavailable}</p>;
  return <WordTargetForm key={stored.key} preference={preference} labels={labels} />;
}

function WordTargetForm({ preference, labels }: WordTargetSettingsProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(() => preference.target?.toString() ?? '');
  const [issue, setIssue] = useState<'invalid' | 'update-failed' | null>(null);

  return (
    <form
      className="min-w-0 space-y-2 border-t pt-2"
      onSubmit={(event) => {
        event.preventDefault();
        const target = parseTarget(text);
        if (target === null) {
          setIssue('invalid');
          input.current?.focus();
        } else if (preference.change(target)) {
          setText(String(target));
          setIssue(null);
        } else {
          setIssue('update-failed');
        }
      }}
    >
      <label htmlFor={id} className="block text-sm">
        {labels.label}
      </label>
      <div className="flex flex-wrap gap-2">
        <Input
          id={id}
          ref={input}
          value={text}
          type="text"
          inputMode="numeric"
          maxLength={targetDigits}
          autoComplete="off"
          aria-invalid={issue === 'invalid' || undefined}
          aria-describedby={issue ? `${id}-issue` : undefined}
          className="min-w-20 flex-1"
          onChange={(event) => {
            setText(event.currentTarget.value);
            setIssue(null);
          }}
        />
        <Button className="ui-control-sm" type="submit" size="sm" variant="outline">
          {labels.save}
        </Button>
        {preference.target !== null ? (
          <Button
            className="ui-control-sm"
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              if (!preference.change(null)) {
                setIssue('update-failed');
                return;
              }
              setText('');
              setIssue(null);
              input.current?.focus();
            }}
          >
            {labels.remove}
          </Button>
        ) : null}
      </div>
      <p id={`${id}-issue`} role="status" className="text-xs text-destructive">
        {issue === 'invalid' ? labels.invalid : issue === 'update-failed' ? labels.updateFailed : null}
      </p>
    </form>
  );
}
