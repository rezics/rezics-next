import { AuthIdentifier } from './auth-identifier';
import { m } from './paraglide/messages.js';
import type { Platform } from './developer-apps';
import { developerMessages } from './developer-messages';

export function DeveloperTarget({
  name,
  platform,
  publisher,
  callback,
  appId,
  clientId,
}: {
  name: string;
  platform: Platform;
  publisher: string;
  callback: string;
  appId?: string | undefined;
  clientId?: string;
}) {
  const t = developerMessages();
  const origin = new URL(callback).origin;
  return (
    <div className="grid gap-1 text-sm wrap-anywhere">
      <p>
        <strong>
          <bdi>{name}</bdi> · {t[platform]}
        </strong>{' '}
        · <bdi>{publisher}</bdi>
      </p>
      <code dir="ltr" className="select-all">
        {origin}
        <wbr />
        {callback.slice(origin.length)}
      </code>
      {appId ? (
        <p className="flex flex-wrap items-baseline gap-x-2 text-muted-foreground">
          {t.appId}
          <AuthIdentifier full value={appId} label={t.appId} />
        </p>
      ) : null}
      {clientId ? <AuthIdentifier full value={clientId} label={m.auth_owned_identifier()} /> : null}
    </div>
  );
}
