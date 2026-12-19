import { useState } from 'react';
import type { Content } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { type AuthenticatorSetup, readSetupLink } from './authenticator';
import { items, setup } from './messages';
import { Failure, Field } from './ui';

export function SetupPreview({
  link,
  update,
  apply,
  value,
}: {
  link: string;
  update: (link: string | null) => void;
  apply: (patch: AuthenticatorSetup) => void;
  value: Content;
}) {
  const [useNames, setUseNames] = useState(false);
  const result = link ? readSetupLink(link) : undefined;
  const parsed = typeof result === 'object' ? result : undefined;
  const hasNames =
    parsed &&
    ((value.title.trim() && value.title !== parsed.title) ||
      (value.username?.trim() && value.username !== parsed.username));
  const replacing = Boolean(value.secret || value.otp);
  function edit(next: string) {
    setUseNames(false);
    update(next);
  }
  return (
    <div className="grid min-w-0 gap-3 rounded-xl bg-muted/50 p-4">
      <Field
        autoFocus
        label={setup.link}
        type="password"
        value={link}
        onChange={(event) => edit(event.currentTarget.value)}
        onPaste={(event) => {
          // A single-line input would otherwise silently strip embedded newlines.
          event.preventDefault();
          edit(event.clipboardData.getData('text/plain'));
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault();
        }}
      />
      <p className="text-xs text-muted-foreground">{setup.hint}</p>
      <Failure message={typeof result === 'string' ? result : undefined} />
      {parsed && (
        <>
          <div role="status" className="grid min-w-0 gap-1 wrap-anywhere">
            <span>
              {items.title} · <bdi>{parsed.title}</bdi>
            </span>
            <span>
              {items.account} · <bdi>{parsed.username}</bdi>
            </span>
            <span>
              {parsed.otp.algorithm} · {items.digits} {parsed.otp.digits} · {items.remaining(parsed.otp.period)}
            </span>
          </div>
          {hasNames && (
            <Label className="ui-touch-target leading-snug">
              <Checkbox checked={useNames} onCheckedChange={setUseNames} />
              {setup.names}
            </Label>
          )}
          {replacing && <p>{setup.replacing}</p>}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          className="ui-control"
          type="button"
          disabled={!parsed}
          onClick={() => {
            if (!parsed) return;
            apply({
              ...parsed,
              title: !useNames && value.title.trim() ? value.title : parsed.title,
              username: !useNames && value.username?.trim() ? value.username : parsed.username,
            });
          }}
        >
          {replacing ? setup.replace : setup.apply}
        </Button>
        <Button type="button" variant="outline" className="ui-control" onClick={() => update(null)}>
          {setup.discard}
        </Button>
      </div>
    </div>
  );
}
