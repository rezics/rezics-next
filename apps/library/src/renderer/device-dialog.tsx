import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Identifier } from './identifier';
import { DEVICE_NAME_LIMIT } from '@rezics/auth-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  additionalPermissions,
  devicePermissions,
  libraryPermissions,
  type DeviceState,
  type RezicsDeviceApi,
} from '../shared/rezics-device';
import { Failure, useAction } from './actions';
import { useGameText } from './game-text';

export function DeviceDialog({
  api,
  state,
  online,
  error,
  close,
  select,
  web,
}: {
  api: RezicsDeviceApi;
  state: DeviceState | undefined;
  online: boolean;
  error: string | undefined;
  close(): void;
  select(mode: 'offline' | 'device' | 'web'): void;
  web(): Promise<void>;
}) {
  const t = useGameText();
  const [name, setName] = useState('Gaming PC');
  const [remember, setRemember] = useState(false);
  const [scopes, setScopes] = useState<string[]>([...devicePermissions[0].scopes]);
  const needs = [
    [
      'subject:read',
      'Read Subjects',
      [
        'collection:read',
        'copy:list',
        'footprint:read',
        'footprint:write',
        'library_entry:update',
        'rating:vote',
        'progress_session:create',
        'progress_session:update',
      ],
    ],
    ['library_resource:read', 'Read personal and team resources', ['library_resource:write']],
    ['footprint:read', 'Read Footprints', ['footprint:write']],
    ['app_data:read', 'Read Launcher data', ['app_data:write']],
    ['private_file:read', 'Read private saves', ['private_file:write']],
    ['library_entry:read', 'Read Library entries', ['library_entry:update']],
    [
      'progress_session:list',
      'Read Library shelves and progress',
      ['progress_session:create', 'progress_session:update'],
    ],
  ] as const;
  const missing = needs.filter(
    ([scope, , actions]) => !scopes.includes(scope) && actions.some((action) => scopes.includes(action)),
  );
  const [waiting, setWaiting] = useState(false);
  const request = useRef<string | undefined>(undefined);
  const active = useRef(true);
  const action = useAction();
  const browser = useAction();
  const { account, offer } = state ?? {};

  const additionalCount = additionalPermissions.filter(({ scopes: group }) =>
    group.every((scope) => scopes.includes(scope)),
  ).length;

  function permissionLabel(item: (typeof devicePermissions)[number]) {
    return 'chinese' in item ? t(item.label, item.chinese[0], item.chinese[1]) : item.label;
  }

  function permission(item: (typeof devicePermissions)[number]) {
    const { label, scopes: group } = item;
    return (
      <label className="flex items-center gap-2" key={label}>
        <Checkbox
          checked={group.every((scope) => scopes.includes(scope))}
          onCheckedChange={(checked) =>
            setScopes((current) =>
              checked ? [...current, ...group] : current.filter((scope) => !group.some((item) => item === scope)),
            )
          }
        />
        {permissionLabel(item)}
      </label>
    );
  }

  function cancel() {
    const id = request.current;
    request.current = undefined;
    if (id) void api.cancelRezicsSignIn(id).catch(() => {});
  }

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      cancel();
    };
  }, [api]);

  function finish(mode: 'offline' | 'device' | 'web') {
    if (!active.current) return;
    select(mode);
    close();
  }

  function approve() {
    void action.run(async () => {
      const id = crypto.randomUUID();
      request.current = id;
      setWaiting(true);
      try {
        await api.signInRezicsDevice(id, { name: name.trim(), remember, scopes });
        const current = await api.readRezicsDevice();
        if (id === request.current && current.account) finish('device');
      } finally {
        if (id === request.current) {
          request.current = undefined;
          setWaiting(false);
        }
      }
    });
  }

  function signOut(revoke: boolean, switching = false) {
    void action.run(async () => {
      select('offline');
      await api.signOutRezicsDevice(revoke);
      if (!switching) close();
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="library-dialog gap-4 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{account ? 'REZICS device access' : 'Sign in to REZICS'}</DialogTitle>
          <DialogDescription>
            {account
              ? 'Local games and Microsoft accounts stay on this computer when you change REZICS accounts.'
              : 'Choose what REZICS Library can access and approve this device in your browser. Uploads are separate.'}
          </DialogDescription>
        </DialogHeader>
        {!online && <p role="status">Offline. Connect to sign in or revoke this device.</p>}
        <Failure error={error ?? state?.warning} />
        {!state ? (
          !error && <p role="status">Checking saved sign-in…</p>
        ) : state.blocked ? (
          <Button variant="outline" disabled={action.pending} onClick={() => signOut(false, true)}>
            Forget saved sign-in
          </Button>
        ) : waiting ? (
          <>
            {offer ? (
              <>
                <p>
                  Only enter a code you requested. Verify the device name, account and permissions before approving.
                </p>
                <code className="select-all text-2xl font-semibold tracking-wide" dir="ltr" role="status">
                  {offer.userCode}
                </code>
                <code className="select-all wrap-anywhere" dir="ltr">
                  {offer.verificationUri}
                </code>
                <Button
                  disabled={browser.pending || !online}
                  onClick={() => void browser.run(() => api.openRezicsVerification(request.current!))}
                >
                  Open verification page <ExternalLink aria-hidden="true" />
                </Button>
                <p role="status">Waiting for approval…</p>
                <Failure error={browser.error} />
              </>
            ) : (
              <p role="status">Requesting a sign-in code…</p>
            )}
            <Button variant="outline" onClick={close}>
              Cancel sign-in
            </Button>
          </>
        ) : account ? (
          <>
            <div className="grid gap-1 wrap-anywhere">
              <strong>
                <bdi>{account.name}</bdi>
              </strong>
              <NativeDisclosure label="Verify account">
                <Identifier full value={account.id} label="Account" />
              </NativeDisclosure>
              <p>{account.remembered ? 'Remembered in protected storage' : 'Only until REZICS Library quits'}</p>
            </div>
            <ul className="list-inside list-disc">
              {devicePermissions.map((item) => {
                const { label, scopes } = item;
                const granted = scopes.filter((scope) => account.scopes.includes(scope));
                return (
                  granted.length > 0 && (
                    <li key={label}>{granted.length === scopes.length ? permissionLabel(item) : granted.join(', ')}</li>
                  )
                );
              })}
            </ul>
            <p className="muted">
              Switching accounts revokes this device before a new sign-in. Use the same option to request different
              permissions. Forgetting locally leaves the grant in REZICS Security.
            </p>
            <div className="flex flex-wrap gap-2">
              {!state.connected && (
                <Button disabled={!online || action.pending} onClick={() => finish('device')}>
                  Resume session
                </Button>
              )}
              <Button variant="outline" disabled={!online || action.pending} onClick={() => signOut(true, true)}>
                {t('Switch account or permissions', '切换账号或更改权限', '切換帳號或變更權限')}
              </Button>
              <Button variant="outline" disabled={!online || action.pending} onClick={() => signOut(true)}>
                Sign out and revoke
              </Button>
              <Button variant="ghost" disabled={action.pending} onClick={() => signOut(false)}>
                Forget locally
              </Button>
            </div>
          </>
        ) : (
          <>
            <label className="grid gap-1">
              Device name
              <Input
                name="device-name"
                value={name}
                maxLength={DEVICE_NAME_LIMIT}
                onChange={(event) => setName(event.target.value)}
              />
              <span className="muted">Visible in Security. Avoid personal information and file paths.</span>
            </label>
            <fieldset className="grid gap-2">
              <legend className="mb-2 font-semibold">Permissions</legend>
              {libraryPermissions.map(permission)}
              <NativeDisclosure
                label={
                  additionalCount
                    ? t(
                        `Collections, saves and more · ${additionalCount} selected`,
                        `收藏、存档等 · 已选 ${additionalCount} 项`,
                        `收藏、存檔等 · 已選 ${additionalCount} 項`,
                      )
                    : t('Collections, saves and more', '收藏、存档等', '收藏、存檔等')
                }
              >
                <div className="grid gap-2">{additionalPermissions.map(permission)}</div>
              </NativeDisclosure>
            </fieldset>
            {missing.length > 0 && (
              <p role="status">
                Also select the permissions needed to review these changes:{' '}
                {missing.map(([, label]) => label).join(', ')}.
              </p>
            )}
            <label className="flex items-center gap-2 border-t border-border pt-3">
              <Checkbox checked={remember} onCheckedChange={setRemember} />
              Remember this device in protected storage
            </label>
            <p className="muted">Access renews while in use. You can revoke it in REZICS Security.</p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!online || action.pending || !name.trim() || !scopes.length || missing.length > 0}
                onClick={approve}
              >
                Request sign-in code
              </Button>
              <Button
                variant="ghost"
                disabled={!online || action.pending}
                onClick={() =>
                  void action.run(async () => {
                    await web();
                    finish('web');
                  })
                }
              >
                Use browser only <ExternalLink aria-hidden="true" />
              </Button>
            </div>
          </>
        )}
        <Failure error={action.error} />
      </DialogContent>
    </Dialog>
  );
}
