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
  partialPermissions,
  type DevicePermission,
  type DeviceState,
  type RezicsDeviceApi,
} from '../shared/rezics-device';
import { Failure, useAction } from './actions';
import { deviceMessage } from './device-messages';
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
  const [name, setName] = useState(() => t('Gaming PC', '游戏电脑', '遊戲電腦'));
  const [remember, setRemember] = useState(false);
  const [scopes, setScopes] = useState<string[]>([...devicePermissions[0].scopes]);
  const needs = [
    [
      'subject:read',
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
    ['library_resource:read', ['library_resource:write']],
    ['footprint:read', ['footprint:write']],
    ['app_data:read', ['app_data:write']],
    ['private_file:read', ['private_file:write']],
    ['library_entry:read', ['library_entry:update']],
    ['progress_session:list', ['progress_session:create', 'progress_session:update']],
  ] as const;
  const missing = needs
    .filter(([scope, actions]) => !scopes.includes(scope) && actions.some((action) => scopes.includes(action)))
    .map(([scope]) => {
      const permission = devicePermissions.find((item) => item.scopes.some((value) => value === scope));
      return permission ? permissionLabel(permission) : scope;
    });
  const [waiting, setWaiting] = useState(false);
  const request = useRef<string | undefined>(undefined);
  const active = useRef(true);
  const action = useAction();
  const browser = useAction();
  const { account, offer } = state ?? {};

  const additionalCount = additionalPermissions.filter(({ scopes: group }) =>
    group.every((scope) => scopes.includes(scope)),
  ).length;

  function permissionLabel(item: DevicePermission) {
    return t(...item.label);
  }

  function permission(item: DevicePermission) {
    const { label, scopes: group } = item;
    return (
      <label className="flex items-center gap-2" key={label[0]}>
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
          <DialogTitle>
            {account
              ? t('REZICS device access', 'REZICS 设备权限', 'REZICS 裝置權限')
              : t('Sign in to REZICS', '登录 REZICS', '登入 REZICS')}
          </DialogTitle>
          <DialogDescription>
            {account
              ? t(
                  'Local games and Microsoft accounts stay on this computer when you change REZICS accounts.',
                  '切换 REZICS 账号时，这台电脑会保留本地游戏和 Microsoft 账号。',
                  '切換 REZICS 帳號時，這部電腦會保留本機遊戲和 Microsoft 帳號。',
                )
              : t(
                  'Choose what REZICS Library can access and approve this device in your browser. Uploads are separate.',
                  '选择 REZICS Library 可使用的权限，然后在浏览器中授权此设备。上传需另行操作。',
                  '選擇 REZICS Library 可使用的權限，然後在瀏覽器中授權此裝置。上傳需另行操作。',
                )}
          </DialogDescription>
        </DialogHeader>
        {!online && (
          <p role="status">
            {t(
              'Offline. Connect to sign in or revoke this device.',
              '当前处于离线状态。联网后才能登录或撤销此设备的授权。',
              '目前處於離線狀態。連線後才能登入或撤銷此裝置的授權。',
            )}
          </p>
        )}
        <Failure error={deviceMessage(error ?? state?.warning, t)} />
        {!state ? (
          !error && <p role="status">{t('Checking saved sign-in…', '正在检查已保存的登录信息…', '正在檢查已儲存的登入資訊…')}</p>
        ) : state.blocked ? (
          <Button variant="outline" disabled={action.pending} onClick={() => signOut(false, true)}>
            {t('Forget saved sign-in', '清除已保存的登录信息', '清除已儲存的登入資訊')}
          </Button>
        ) : waiting ? (
          <>
            {offer ? (
              <>
                <p>
                  {t(
                    'Only enter a code you requested. Verify the device name, account and permissions before approving.',
                    '请只输入你本人申请的登录码。授权前请核对设备名称、账号和权限。',
                    '請只輸入你本人申請的登入碼。授權前請核對裝置名稱、帳號與權限。',
                  )}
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
                  {t('Open verification page', '打开验证页面', '開啟驗證頁面')} <ExternalLink aria-hidden="true" />
                </Button>
                <p role="status">{t('Waiting for approval…', '等待授权…', '等候授權…')}</p>
                <Failure error={deviceMessage(browser.error, t)} />
              </>
            ) : (
              <p role="status">{t('Requesting a sign-in code…', '正在获取登录码…', '正在取得登入碼…')}</p>
            )}
            <Button variant="outline" onClick={close}>
              {t('Cancel sign-in', '取消登录', '取消登入')}
            </Button>
          </>
        ) : account ? (
          <>
            <div className="grid gap-1 wrap-anywhere">
              <strong>
                <bdi>{account.name}</bdi>
              </strong>
              <NativeDisclosure label={t('Verify account', '核对账号', '核對帳號')}>
                <Identifier full value={account.id} label={t('Account', '账号', '帳號')} />
              </NativeDisclosure>
              <p>
                {account.remembered
                  ? t(
                      'Remembered in protected storage',
                      '登录信息已保存在受保护的存储空间中',
                      '登入資訊已儲存在受保護的儲存空間中',
                    )
                  : t(
                      'Only until REZICS Library quits',
                      '退出 REZICS Library 后需重新登录',
                      '結束 REZICS Library 後需重新登入',
                    )}
              </p>
            </div>
            <ul className="list-inside list-disc">
              {devicePermissions.map((item) => {
                const { label, scopes } = item;
                const granted = scopes.filter((scope) => account.scopes.includes(scope));
                return (
                  granted.length > 0 && (
                    <li key={label[0]}>
                      {granted.length === scopes.length
                        ? permissionLabel(item)
                        : granted
                            .map((scope) => {
                              const label = partialPermissions[scope];
                              return label ? t(...label) : scope;
                            })
                            .join(t(', ', '、', '、'))}
                    </li>
                  )
                );
              })}
            </ul>
            <p className="muted">
              {t(
                'Switching accounts revokes this device before a new sign-in. Use the same option to request different permissions. Forgetting locally leaves the grant in REZICS Security.',
                '切换账号或更改权限时，会先撤销此设备的授权，然后重新登录。仅清除本机登录信息会保留 REZICS 安全设置中的授权。',
                '切換帳號或變更權限時，會先撤銷此裝置的授權，然後重新登入。僅清除本機登入資訊會保留 REZICS 安全性設定中的授權。',
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {!state.connected && (
                <Button disabled={!online || action.pending} onClick={() => finish('device')}>
                  {t('Resume session', '恢复会话', '恢復工作階段')}
                </Button>
              )}
              <Button variant="outline" disabled={!online || action.pending} onClick={() => signOut(true, true)}>
                {t('Switch account or permissions', '切换账号或更改权限', '切換帳號或變更權限')}
              </Button>
              <Button variant="outline" disabled={!online || action.pending} onClick={() => signOut(true)}>
                {t('Sign out and revoke', '退出登录并撤销授权', '登出並撤銷授權')}
              </Button>
              <Button variant="ghost" disabled={action.pending} onClick={() => signOut(false)}>
                {t('Forget locally', '仅清除本机登录信息', '僅清除本機登入資訊')}
              </Button>
            </div>
          </>
        ) : (
          <>
            <label className="grid gap-1">
              {t('Device name', '设备名称', '裝置名稱')}
              <Input
                name="device-name"
                value={name}
                maxLength={DEVICE_NAME_LIMIT}
                onChange={(event) => setName(event.target.value)}
              />
              <span className="muted">
                {t(
                  'Visible in Security. Avoid personal information and file paths.',
                  '名称会显示在安全设置中。请勿填写个人信息或文件路径。',
                  '名稱會顯示在安全性設定中。請勿填入個人資訊或檔案路徑。',
                )}
              </span>
            </label>
            <fieldset className="grid gap-2">
              <legend className="mb-2 font-semibold">{t('Permissions', '权限', '權限')}</legend>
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
                {t(
                  `Also select the permissions needed to review these changes: ${missing.join(', ')}.`,
                  `请同时勾选以下权限以便核对更改：${missing.join('、')}。`,
                  `請一併勾選以下權限以便核對變更：${missing.join('、')}。`,
                )}
              </p>
            )}
            <label className="flex items-center gap-2 border-t border-border pt-3">
              <Checkbox checked={remember} onCheckedChange={setRemember} />
              {t(
                'Remember this device in protected storage',
                '在受保护的存储空间中记住此设备',
                '在受保護的儲存空間中記住此裝置',
              )}
            </label>
            <p className="muted">
              {t(
                'Access renews while in use. You can revoke it in REZICS Security.',
                '使用期间会自动续期。你可以在 REZICS 安全设置中撤销授权。',
                '使用期間會自動續期。你可以在 REZICS 安全性設定中撤銷授權。',
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!online || action.pending || !name.trim() || !scopes.length || missing.length > 0}
                onClick={approve}
              >
                {t('Request sign-in code', '获取登录码', '取得登入碼')}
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
                {t('Use browser only', '仅使用浏览器', '僅使用瀏覽器')} <ExternalLink aria-hidden="true" />
              </Button>
            </div>
          </>
        )}
        <Failure error={deviceMessage(action.error, t)} />
      </DialogContent>
    </Dialog>
  );
}
