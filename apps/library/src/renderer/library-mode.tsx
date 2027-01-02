import { useGameText } from './game-text';
import { LanguageMenu } from './library-language';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowRight, CloudOff, ExternalLink, UserRound } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useCallback,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import type { DesktopApi } from '../shared/desktop';
import type { RezicsDeviceApi } from '../shared/rezics-device';
import { DeviceDialog } from './device-dialog';
import { deviceMessage } from './device-messages';
import { Failure, useRemote } from './actions';

type Mode = 'offline' | 'mock' | 'web' | 'device';
const preference = 'rezics.library.mode';
const Offline = createContext(false);
const Device = createContext<{ id: string; name: string } | undefined>(undefined);

export function useDeviceAccount() {
  return useContext(Device)?.id;
}

export function useDeviceAccountName() {
  return useContext(Device)?.name;
}

export function useOfflineMode() {
  return useContext(Offline);
}

function subscribeNetwork(change: () => void) {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => {
    window.removeEventListener('online', change);
    window.removeEventListener('offline', change);
  };
}

function connected() {
  return window.navigator.onLine !== false;
}

export function useConnection() {
  return useSyncExternalStore(subscribeNetwork, connected);
}

export function useOnlineCatalogue() {
  const offline = useOfflineMode();
  const online = useConnection();
  const [requested, setRequested] = useState(false);
  if (requested && (!offline || !online)) setRequested(false);
  return {
    visible: online && (!offline || requested),
    open: online ? () => setRequested(true) : undefined,
  };
}

function readMode(development: boolean): Mode | undefined {
  try {
    const mode = window.localStorage.getItem(preference);
    if (mode === 'offline' || (mode === 'mock' && development) || mode === 'web' || mode === 'device') return mode;
  } catch {
    // A damaged or read-only profile must still allow local play.
  }
}

export function LibraryMode({
  api,
  development,
  device,
  children,
}: {
  api: Pick<DesktopApi, 'openRezicsLibrary'>;
  device?: RezicsDeviceApi;
  development: boolean;
  children: (account: ReactNode) => ReactNode;
}) {
  const t = useGameText();
  const [mode, setMode] = useState(() => readMode(development));
  const [temporary, setTemporary] = useState(false);
  const [expired, setExpired] = useState(false);
  const online = useConnection();
  const [dialog, setDialog] = useState(false);
  const managed = device && (mode === 'device' || dialog) ? device : undefined;
  const read = useRemote(useCallback(async () => managed?.readRezicsDevice(), [managed]));
  useEffect(() => managed?.onRezicsDeviceChanged(read.reload), [managed, read.reload]);
  useEffect(() => {
    if (!managed || (online && mode !== 'device')) return;
    void managed.setRezicsConnected(online, !online && mode === 'device').then(read.reload, read.reload);
  }, [managed, online, mode, read.reload]);
  const deviceAccount =
    mode === 'device' && (online ? read.data?.connected : read.data?.localOnly) ? read.data?.account : undefined;
  const accountId = deviceAccount?.id;
  const offline = mode === 'offline' || !online || (mode === 'device' && !accountId);

  function select(next: Mode, expire = false) {
    if (mode === 'device' && next !== mode) void device?.setRezicsConnected(false).catch(() => {});
    if (mode === 'device' && next === mode && online)
      void device?.setRezicsConnected(true).then(read.reload, read.reload);
    try {
      window.localStorage.setItem(preference, next);
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
    setExpired(expire);
    setMode(next);
  }

  function connect() {
    if (development) select('mock');
    else setDialog(true);
  }

  const management = dialog && device && (
    <DeviceDialog
      api={device}
      state={read.data}
      error={read.error}
      online={online}
      close={() => setDialog(false)}
      select={select}
      web={api.openRezicsLibrary}
    />
  );
  const unavailable = !development && !online;
  if (!mode) {
    return (
      <main className="welcome">
        <section aria-labelledby="welcome-title">
          <LanguageMenu />
          <RezicsMark product="library" className="size-16" />
          <h1 id="welcome-title">REZICS Library</h1>
          <p>
            {t(
              'Organize projects, games and apps on this device. You can switch modes later.',
              '管理这台设备上的项目、游戏和应用。之后可切换模式。',
              '管理這部裝置上的專案、遊戲和應用程式。稍後可切換模式。',
            )}
          </p>
          <div className="welcome-choices">
            <Button className="ui-control-lg" size="lg" disabled={unavailable} onClick={connect}>
              {t('Sign in to REZICS', '登录 REZICS', '登入 REZICS')}
              {development ? <ArrowRight aria-hidden="true" /> : <ExternalLink aria-hidden="true" />}
            </Button>
            <Button className="ui-control-lg" size="lg" variant="outline" onClick={() => select('offline')}>
              <CloudOff aria-hidden="true" /> {t('Offline mode', '离线模式', '離線模式')}
            </Button>
          </div>
          <p className="muted">
            {development
              ? t(
                  'Development build. Sign-in uses a mock account.',
                  '开发版本。登录时会使用模拟账号。',
                  '開發版本。登入時會使用模擬帳號。',
                )
              : unavailable
                ? t(
                    'No connection. You can still use your local library.',
                    '网络未连接，仍可使用本地游戏库。',
                    '網路未連線，仍可使用本機遊戲庫。',
                  )
                : t(
                    'Choose permissions, then approve this device in your browser.',
                    '选择权限后，在浏览器中授权此设备。',
                    '選擇權限後，在瀏覽器中授權此裝置。',
                  )}
          </p>
          <Failure error={deviceMessage(read.error, t)} />
        </section>
        {management}
      </main>
    );
  }

  const account = (
    <section className="launcher-account" aria-label={t('REZICS account', 'REZICS 账号', 'REZICS 帳號')}>
      <div role="status">
        {mode === 'offline' ? <CloudOff aria-hidden="true" /> : <UserRound aria-hidden="true" />}
        {mode === 'offline'
          ? t('Offline mode', '离线模式', '離線模式')
          : mode === 'mock'
            ? t('Mock account', '模拟账号', '模擬帳號')
            : mode === 'web'
              ? t('REZICS web', 'REZICS 网页版', 'REZICS 網頁版')
              : accountId
                ? online
                  ? t('REZICS device', 'REZICS 设备', 'REZICS 裝置')
                  : t('Device · Offline', '设备 · 离线', '裝置 · 離線')
                : t('Disconnected', '连接已断开', '連線已中斷')}
      </div>
      {mode === 'device' && !dialog && (
        <>
          <Failure error={deviceMessage(read.error ?? read.data?.warning, t)} />
          {online && !read.pending && !read.data?.account && (
            <p className="muted">
              {t('Sign in again to use online features.', '重新登录后可使用在线功能。', '重新登入後可使用線上功能。')}
            </p>
          )}
        </>
      )}
      {expired && <p className="muted">{t('Mock session expired.', '模拟会话已过期。', '模擬工作階段已過期。')}</p>}
      {!online && mode !== 'offline' && (
        <p className="muted">
          {t(
            'No connection. Using your local library.',
            '网络未连接，正在使用本地游戏库。',
            '網路未連線，正在使用本機遊戲庫。',
          )}
          {accountId &&
            t(' Manage pending changes in Settings.', '请在设置中管理待处理更改。', '請在設定中管理待處理變更。')}
        </p>
      )}
      {temporary && (
        <p role="alert">{t('Could not save this choice for next time.', '无法保存此次选择。', '無法儲存這次選擇。')}</p>
      )}
      {device && (mode !== 'offline' || unavailable) && (
        <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => setDialog(true)}>
          {mode === 'device' ? t('Manage device', '管理设备', '管理裝置') : t('Device access', '设备权限', '裝置權限')}
        </Button>
      )}
      {mode === 'offline' ? (
        <>
          <Button className="ui-control-sm" size="sm" variant="outline" disabled={unavailable} onClick={connect}>
            {t('Sign in to REZICS', '登录 REZICS', '登入 REZICS')}
            {!development && <ExternalLink aria-hidden="true" />}
          </Button>
          {development && <p className="muted">{t('Uses a mock account.', '使用模拟账号。', '使用模擬帳號。')}</p>}
          {unavailable && <p className="muted">{t('Connect to sign in.', '联网后可登录。', '連線後可登入。')}</p>}
        </>
      ) : (
        <>
          <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => select('offline')}>
            {mode === 'mock'
              ? t('Sign out', '退出登录', '登出')
              : t('Use offline mode', '使用离线模式', '使用離線模式')}
          </Button>
          {mode === 'mock' && (
            <Button className="ui-control-sm" size="sm" variant="ghost" onClick={() => select('offline', true)}>
              {t('Expire session', '使会话过期', '讓工作階段過期')}
            </Button>
          )}
        </>
      )}
    </section>
  );
  return (
    <Offline.Provider value={offline}>
      <Device.Provider value={deviceAccount}>
        {children(account)}
        {management}
      </Device.Provider>
    </Offline.Provider>
  );
}
