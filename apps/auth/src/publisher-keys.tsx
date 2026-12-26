import { useLayoutEffect, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { CodeBlockCopyButton } from '@rezics/ui/shadcn/code-block';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { AuthButton as Button } from './button';
import { OperatedIdentity } from './operated-identity';
import { m } from './paraglide/messages.js';
import { type OpeningInput, type OpeningMetadata } from './operator-session-opening';
import { applyPublisherKey, publisherKeyContext, reviewPublisherKey, type KeyAttempt } from './publisher-key-action';

type Target = { subjectId: string; operatorId: string; accountId: string };
type Phase = 'loading' | 'edit' | 'review' | 'invalid' | 'refused' | 'unknown' | 'done';

export function PublisherKeys(target: Target) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>('loading');
  const [remove, setRemove] = useState(false);
  const [metadata, setMetadata] = useState<OpeningMetadata>();
  const work = useRef<AbortController | null>(null);
  const attempt = useRef<KeyAttempt | undefined>(undefined);
  const field = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const lock = useRef(false);
  const { subjectId, operatorId, accountId } = target;
  const input = (): OpeningInput => ({
    accountId,
    operationKey: crypto.randomUUID(),
    operation: { kind: 'opening', subjectAccountId: subjectId, operatorAccountId: operatorId },
  });
  function close() {
    work.current?.abort();
    attempt.current = undefined;
    setOpen(false);
    setMetadata(undefined);
    setRemove(false);
    setPhase('loading');
  }
  useLayoutEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    work.current = controller;
    lock.current = false;
    setBusy(false);
    setMetadata(undefined);
    setPhase('loading');
    attempt.current = undefined;
    void publisherKeyContext(input(), signal).then((current) => {
      if (signal.aborted) return;
      if (current) setMetadata(current);
      setPhase(current ? 'edit' : 'refused');
    });
    return () => controller.abort();
  }, [open, accountId, operatorId, subjectId]);
  useLayoutEffect(() => {
    if (phase === 'invalid') field.current?.focus();
    if (['review', 'done', 'refused', 'unknown'].includes(phase)) heading.current?.focus();
  }, [phase]);

  async function advance() {
    const signal = work.current?.signal;
    if (!metadata || !signal || signal.aborted || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      if (phase === 'edit' || phase === 'invalid') {
        const credential = await reviewPublisherKey(field.current?.value ?? '', remove, metadata.relation.version);
        if (signal.aborted) return;
        if (field.current) field.current.value = '';
        if (!credential) {
          setPhase('invalid');
          return;
        }
        attempt.current = { input: input(), reviewed: metadata, credential };
        setPhase('review');
      } else if ((phase === 'review' || phase === 'unknown') && attempt.current) {
        const current = attempt.current;
        const outcome = await applyPublisherKey(current, signal).catch(() => 'unknown' as const);
        if (signal.aborted) return;
        current.uncertain = outcome === 'unknown';
        setPhase(outcome);
      }
    } finally {
      if (!signal.aborted) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  const editing = phase === 'edit' || phase === 'invalid';
  const command = 'bun packages/client/src/publisher-key.ts .temp/.vault/publisher.jwk ' + metadata?.relation.version;
  const action = remove ? m.auth_publisher_remove() : m.auth_publisher_add();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setOpen(true);
        else if (!lock.current) close();
      }}
    >
      <DialogTrigger render={<Button variant="outline" type="button" />}>
        <KeyRound aria-hidden="true" />
        {m.auth_publisher_title()}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        initialFocus={heading}
        className="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-lg"
      >
        <div className="grid min-w-0 gap-2">
          <DialogTitle ref={heading} tabIndex={-1} className="outline-none">
            {phase === 'review' ? action : m.auth_publisher_title()}
          </DialogTitle>
          <DialogDescription>{m.auth_publisher_help()}</DialogDescription>
        </div>
        {metadata ? (
          <dl className="min-w-0 divide-y">
            <OperatedIdentity role="subject" label={m.auth_publisher_actor()} id={subjectId} peers={[operatorId]} />
            <OperatedIdentity role="operator" label={m.auth_opening_operator()} id={operatorId} peers={[subjectId]} />
          </dl>
        ) : null}
        {phase === 'loading' && <p role="status">{m.auth_inventory_loading()}</p>}
        {editing && metadata && (
          <div className="grid min-w-0 gap-3">
            {!remove && (
              <>
                <p className="text-sm">{m.auth_publisher_generate()}</p>
                <div className="flex min-w-0 items-center gap-2 rounded-lg bg-muted p-2 ps-3">
                  <code className="min-w-0 grow select-all text-xs wrap-anywhere" dir="ltr">
                    {command}
                  </code>
                  <CodeBlockCopyButton value={command} size="icon" type="button" aria-label={m.auth_publisher_copy()} />
                </div>
              </>
            )}
            <Field>
              <FieldLabel htmlFor="publisher-key">
                {remove ? m.auth_publisher_id() : m.auth_publisher_public()}
              </FieldLabel>
              <Textarea
                id="publisher-key"
                key={String(remove)}
                ref={field}
                disabled={busy}
                rows={remove ? 2 : 4}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                dir="ltr"
                maxLength={1024}
                className="min-h-20 font-mono text-sm"
                aria-invalid={phase === 'invalid'}
              />
            </Field>
            {phase === 'invalid' && (
              <p role="alert" className="text-sm text-destructive">
                {m.auth_publisher_invalid()}
              </p>
            )}
            <Button
              disabled={busy}
              className="justify-self-start"
              variant="link"
              onClick={() => {
                setRemove(!remove);
                setPhase('edit');
              }}
            >
              {remove ? m.auth_publisher_add() : m.auth_publisher_remove()}
            </Button>
          </div>
        )}
        {attempt.current && phase !== 'refused' && (
          <div className="grid min-w-0 gap-2">
            <span className="text-sm font-medium">{m.auth_publisher_id()}</span>
            <div className="flex min-w-0 items-center gap-2">
              <code dir="ltr" className="min-w-0 grow select-all text-sm wrap-anywhere">
                {attempt.current.credential.kid}
              </code>
              <CodeBlockCopyButton
                value={attempt.current.credential.kid}
                size="icon"
                type="button"
                aria-label={m.auth_owned_copy()}
              />
            </div>
          </div>
        )}
        {phase === 'review' && (
          <p className="text-sm">{remove ? m.auth_publisher_remove_notice() : m.auth_publisher_confirm()}</p>
        )}
        {phase === 'refused' && <p role="alert">{m.auth_publisher_refused()}</p>}
        {phase === 'unknown' && <p role="alert">{m.auth_publisher_retry()}</p>}
        {phase === 'done' && <p role="status">{remove ? m.auth_publisher_removed() : m.auth_publisher_added()}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={close}>
            {phase === 'done' ? m.auth_factor_done() : m.auth_inventory_cancel()}
          </Button>
          {(editing || phase === 'review' || phase === 'unknown') && (
            <Button
              variant={remove && phase === 'review' ? 'destructive' : 'default'}
              disabled={busy}
              onClick={() => void advance()}
            >
              {phase === 'unknown' ? m.auth_account_delete_retry() : editing ? m.auth_publisher_review() : action}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
