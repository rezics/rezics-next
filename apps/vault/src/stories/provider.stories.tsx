import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import type { Meta } from '@storybook/react-vite';
import { ProviderReview } from '../provider-review';
import { previewClient } from './fixture';

function Request({ save, update, locked }: { save: boolean; update?: boolean; locked?: boolean }) {
  const [client] = useState(() =>
    previewClient(locked ? 'pickerLocked' : save || update ? 'identicalAccounts' : 'similar'),
  );
  const [result, done] = useState('');
  const [registered, setRegistered] = useState(false);
  const origin = 'https://mail.example.invalid';
  if (result)
    return (
      <main className="mx-auto grid max-w-md gap-3 p-5">
        <p role="status">{result}</p>
        {save && !registered && result === 'Approved' && (
          <Button
            onClick={() => {
              setRegistered(true);
              done('');
            }}
          >
            Sign in with the new passkey
          </Button>
        )}
      </main>
    );
  return (
    <ProviderReview
      system={locked || update}
      request={
        update
          ? { kind: 'save', origin, username: 'mina@example.invalid', password: 'fictional-replacement' }
          : registered
            ? {
                kind: 'get',
                origin: 'https://accounts.example.invalid',
                rpId: 'example.invalid',
                ids: [],
                data: { challenge: 'AgMEBQYHCAkKCwwNDg8QEQ' },
              }
            : save
              ? {
                  kind: 'create',
                  origin,
                  rpId: 'example.invalid',
                  user: { id: 'AQID', name: 'mina@example.invalid' },
                  ids: [],
                  data: { challenge: 'AQIDBAUGBwgJCgsMDQ4PEA' },
                }
              : { kind: 'password', origin }
      }
      client={client}
      active={() => true}
      finish={(value) => done(value ? 'Approved' : 'Canceled')}
    />
  );
}

export default { title: 'Items/Credential provider', component: Request } satisfies Meta<typeof Request>;
export const RegisterPasskey = { args: { save: true } };
export const FillPassword = { args: { save: false } };
export const UpdatePassword = { args: { save: false, update: true } };
export const VerifyOnDevice = { args: { save: true, locked: true } };
