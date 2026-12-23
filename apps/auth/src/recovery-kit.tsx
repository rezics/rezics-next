import { useId, useState } from 'react';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { AuthButton } from './button';
import { AuthNotice, AuthTaskSection } from './auth-task-view';
import { m } from './paraglide/messages.js';

export function generateRecoveryKey() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export function RecoveryKit({ recoveryKey, onConfirmed }: { recoveryKey: string; onConfirmed: () => void }) {
  const [saved, setSaved] = useState(false);
  const [value, setValue] = useState('');
  const id = useId();
  return (
    <AuthTaskSection>
      <h2>{m.auth_kit_key()}</h2>
      <p>{m.auth_kit_keep()}</p>
      {!saved ? (
        <>
          <AuthNotice>
            <code className="select-all break-all text-base" dir="ltr">
              {recoveryKey}
            </code>
          </AuthNotice>
          <AuthButton onClick={() => setSaved(true)}>{m.auth_kit_saved()}</AuthButton>
        </>
      ) : (
        <>
          <Field>
            <FieldLabel htmlFor={id}>{m.auth_kit_check()}</FieldLabel>
            <Input
              id={id}
              type="password"
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              maxLength={43}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </Field>
          <AuthButton disabled={value !== recoveryKey} onClick={onConfirmed}>
            {m.auth_login_continue()}
          </AuthButton>
          <AuthButton
            variant="link"
            onClick={() => {
              setSaved(false);
              setValue('');
            }}
          >
            {m.auth_kit_show()}
          </AuthButton>
        </>
      )}
    </AuthTaskSection>
  );
}
