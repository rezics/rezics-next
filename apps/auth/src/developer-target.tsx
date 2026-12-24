import type { Platform } from './developer-apps';
import { developerMessages } from './developer-messages';

export function DeveloperTarget({
  name,
  platform,
  publisher,
  callback,
  clientId,
}: {
  name: string;
  platform: Platform;
  publisher: string;
  callback: string;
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
      {clientId ? (
        <code dir="ltr" className="select-all text-xs text-muted-foreground">
          {clientId}
        </code>
      ) : null}
    </div>
  );
}
