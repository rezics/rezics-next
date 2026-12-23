import { useRef, useState } from 'react';
import type { Content } from '@rezics/vault';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { FormFields } from '@rezics/ui/form-layout';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { type AuthenticatorSetup, defaultOtp, readSetupLink } from './authenticator';
import { items, setup } from './messages';
import { Failure, Field, useReveal } from './ui';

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

export function AuthenticatorFields({
  value,
  savedLocal,
  change,
  importing,
  setImporting,
  pending,
}: {
  value: Content;
  savedLocal: Content['localOtp'];
  change: (patch: Partial<Content>) => void;
  importing: boolean;
  setImporting: (active: boolean) => void;
  pending: boolean;
}) {
  const [link, setLink] = useState('');
  const [show, setShow] = useReveal();
  const seed = useRef<HTMLInputElement>(null);
  const otp = value.otp ?? defaultOtp;
  const standalone = value.kind === 'totp';
  const local = value.localOtp;
  // Saved local keys never populate a revealable or copyable form field.
  const keepLocal = !!local?.seed && local.id === savedLocal?.id && local.seed === savedLocal?.seed;
  const secret = local ? local.seed : standalone ? value.secret : value.otpSecret;
  const seedPatch = (seed: string): Partial<Content> => {
    if (!local) return standalone ? { secret: seed } : { otpSecret: seed };
    return { localOtp: !seed && local.id === savedLocal?.id ? savedLocal : { ...local, seed } };
  };
  function preview(raw: string | null) {
    setShow(false);
    setLink(raw ?? '');
    setImporting(raw !== null);
    if (raw === null) requestAnimationFrame(() => seed.current?.focus());
  }
  return (
    <div className="grid min-w-0 gap-3">
      <Label className="ui-touch-target leading-snug">
        <Checkbox
          checked={!!local}
          disabled={pending || importing}
          onCheckedChange={(enabled) => {
            setShow(false);
            // Turning off local storage must never publish the existing key.
            change({
              localOtp: enabled ? { id: crypto.randomUUID(), seed: secret ?? '' } : undefined,
              ...(standalone ? { secret: undefined } : { otpSecret: undefined }),
            });
          }}
        />
        {setup.local}
      </Label>
      <p className="text-sm text-muted-foreground" role="status">
        {local ? setup.localHelp : setup.shared}
      </p>
      {local && secret === undefined && (
        <p>
          {setup.missing} {setup.replacingLocal}
        </p>
      )}
      {importing ? (
        <SetupPreview
          link={link}
          update={preview}
          value={{ ...value, secret, otp: secret ? value.otp : undefined }}
          apply={({ secret, ...patch }) => {
            change({ ...patch, ...seedPatch(secret) });
            preview(null);
          }}
        />
      ) : (
        <Button
          type="button"
          className="ui-control justify-self-start"
          variant="outline"
          disabled={pending}
          onClick={() => preview('')}
        >
          {setup.open}
        </Button>
      )}
      <div className="flex min-w-0 items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field
            ref={seed}
            disabled={importing}
            label={items.seed}
            type={show ? 'text' : 'password'}
            required={!keepLocal && (!local || secret !== undefined)}
            placeholder={keepLocal ? setup.savedLocal : undefined}
            value={keepLocal ? '' : (secret ?? '')}
            onPaste={(event) => {
              const input = event.clipboardData.getData('text/plain');
              if (!/^otpauth:/i.test(input.trimStart())) return;
              event.preventDefault();
              preview(input);
            }}
            onChange={(event) => {
              const input = event.currentTarget.value;
              if (/^otpauth:\/\//i.test(input.trimStart())) preview(input);
              else change(seedPatch(input));
            }}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={importing || keepLocal}
          onClick={() => setShow(!show)}
        >
          {show ? items.hide : items.reveal}
        </Button>
      </div>
      <NativeDisclosure
        label={otp.algorithm + ' · ' + items.digits + ' ' + otp.digits + ' · ' + items.remaining(otp.period)}
      >
        <FormFields>
          <Label className="grid gap-2">
            {items.algorithm}
            <NativeSelect
              className="w-full"
              disabled={importing}
              value={otp.algorithm}
              onChange={(e) => change({ otp: { ...otp, algorithm: e.target.value as typeof otp.algorithm } })}
            >
              {['SHA1', 'SHA256', 'SHA512'].map((id) => (
                <option key={id}>{id}</option>
              ))}
            </NativeSelect>
          </Label>
          <Label className="grid gap-2">
            {items.digits}
            <NativeSelect
              className="w-full"
              disabled={importing}
              value={otp.digits}
              onChange={(e) => change({ otp: { ...otp, digits: Number(e.target.value) as typeof otp.digits } })}
            >
              <option>6</option>
              <option>8</option>
            </NativeSelect>
          </Label>
          <Field
            label={items.period}
            disabled={importing}
            required
            type="number"
            min={1}
            value={otp.period || ''}
            onChange={(e) => change({ otp: { ...otp, period: Number(e.target.value) } })}
          />
        </FormFields>
      </NativeDisclosure>
    </div>
  );
}
