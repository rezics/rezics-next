import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Failure, Field, Prompt, useClient, useTask, Value } from './ui';
import { text, recovery as words } from './messages';

export function Takeover({ id, owner, completed }: { id: string; owner: string; completed?: boolean }) {
  const client = useClient();
  const [open, setOpen] = useState(false);
  const [done, finish] = useState(false);
  const { error, pending, run } = useTask();
  if (done || completed)
    return (
      <div className="grid min-w-0 gap-3 rounded-xl bg-muted p-4">
        <p role="status">{words.done}</p>
        <Value label={words.delegation} value={id} />
      </div>
    );
  return (
    <>
      <Button onClick={() => setOpen(true)}>{words.take}</Button>
      {open && (
        <Prompt title={words.take} description={words.caution} close={() => setOpen(false)}>
          <form
            autoComplete="off"
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              run(async () => {
                if (data.get('password') !== data.get('confirm')) throw Error(text.mismatch);
                await client.takeOver(id, owner, String(data.get('current') ?? ''), String(data.get('password')));
                finish(true);
              });
            }}
          >
            <Value label={text.profile} value={owner} />
            {client.snapshot().passwordProtected ? (
              <Field label={words.current} type="password" name="current" required />
            ) : (
              <p>{text.verifyDevice}</p>
            )}
            <Field
              label={text.newPassword}
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={12}
              required
            />
            <Field label={text.confirmPassword} type="password" name="confirm" autoComplete="new-password" required />
            <Failure message={error} />
            <Button type="submit" disabled={pending}>
              {words.take}
            </Button>
          </form>
        </Prompt>
      )}
    </>
  );
}
