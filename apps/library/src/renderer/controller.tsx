import type { ControllerPreferences } from '@rezics/launcher-contract';
import { navigateController, type ControllerAction } from '@rezics/ui/hooks/controller-navigation';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Switch } from '@rezics/ui/shadcn/switch';
import { Gamepad2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { version } from '../../package.json';
import type { DesktopApi } from '../shared/desktop';
import { Failure, useAction, useRemote } from './actions';
import { useGameText } from './game-text';
import './controller.css';

const defaults: ControllerPreferences = { primary: 'south', large: false, overlay: false };
const buttons: [number, ControllerAction][] = [
  [0, 'south'],
  [1, 'east'],
  [4, 'previous'],
  [5, 'next'],
  [9, 'menu'],
  [12, 'up'],
  [13, 'down'],
  [14, 'left'],
  [15, 'right'],
];

function readAction(pad: Gamepad) {
  const action = buttons.find(([index]) => pad.buttons[index]?.pressed)?.[1];
  if (action) return action;
  const [x = 0, y = 0] = pad.axes;
  if (Math.abs(y) > 0.65) return y > 0 ? 'down' : 'up';
  if (Math.abs(x) > 0.65) return x > 0 ? 'right' : 'left';
}

function observeController(status: (value: string | null) => void, respond: (action: ControllerAction) => void) {
  if (typeof navigator.getGamepads !== 'function') return;
  let source: string | null = null;
  let held: ControllerAction | undefined;
  let armed = false;
  let repeatAt = 0;
  function release() {
    armed = false;
    held = undefined;
  }
  function sample() {
    if (!document.hasFocus() || document.hidden) {
      release();
      return;
    }
    let pad: Gamepad | null | undefined;
    try {
      pad = Array.from(navigator.getGamepads()).find((value) => value?.connected && value.mapping === 'standard');
    } catch {
      release();
    }
    const id = pad ? pad.index + ' · ' + pad.id : null;
    if (id !== source) {
      release();
      source = id;
      status(source);
    }
    if (!pad) return;
    const action = readAction(pad);
    if (!action) {
      held = undefined;
      armed = true;
      return;
    }
    if (!armed) return;
    const now = performance.now();
    if (held) {
      if (held !== action || !['up', 'down', 'left', 'right'].includes(action) || now < repeatAt) return;
      repeatAt = now + 155;
    } else {
      held = action;
      repeatAt = now + 450;
    }
    respond(action);
  }
  let timer: number;
  function poll() {
    window.clearTimeout(timer);
    sample();
    timer = window.setTimeout(poll, source && !document.hidden && document.hasFocus() ? 32 : 500);
  }
  poll();
  window.addEventListener('gamepadconnected', poll);
  window.addEventListener('focus', poll);
  window.addEventListener('blur', release);
  window.addEventListener('gamepaddisconnected', release);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener('gamepadconnected', poll);
    window.removeEventListener('focus', poll);
    window.removeEventListener('blur', release);
    window.removeEventListener('gamepaddisconnected', release);
  };
}

export function useController(api: DesktopApi, back: () => void, settings: () => void) {
  const t = useGameText();
  const preferences = useRemote(api.overlayPreferences);
  const { reload, data } = preferences;
  const options = data?.controller ?? defaults;
  const [device, setDevice] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  const [label, setLabel] = useState('');
  const handlers = useRef({ back, settings, primary: options.primary });
  handlers.current = { back, settings, primary: options.primary };
  useEffect(() => api.onOverlayPreferences(reload), [api, reload]);
  useEffect(
    () =>
      observeController(setDevice, (action) => {
        setActive(true);
        const { primary, back, settings } = handlers.current;
        navigateController(action, {
          primary,
          back,
          menu: settings,
          regions: '.launcher-top, .desktop > .rail, .desktop > main',
        });
      }),
    [],
  );
  useEffect(() => {
    if (!active) return;
    const update = () => {
      const target = document.activeElement;
      setLabel(
        target instanceof HTMLElement && target !== document.body
          ? (
              target.getAttribute('aria-label') ||
              target.title ||
              document.getElementById(target.getAttribute('aria-labelledby') ?? '')?.innerText ||
              (target.id &&
                document.querySelector<HTMLLabelElement>('label[for="' + CSS.escape(target.id) + '"]')?.innerText) ||
              target.closest('label')?.innerText ||
              target.innerText ||
              ''
            )
              .trim()
              .slice(0, 256)
          : '',
      );
    };
    const resized = () => {
      if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
        document.activeElement.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };
    const leave = () => setActive(false);
    update();
    document.addEventListener('focusin', update);
    window.addEventListener('resize', resized);
    document.addEventListener('pointerdown', leave);
    document.addEventListener('keydown', leaveKeyboard);
    function leaveKeyboard(event: KeyboardEvent) {
      if (event.isTrusted) leave();
    }
    return () => {
      document.removeEventListener('focusin', update);
      window.removeEventListener('resize', resized);
      document.removeEventListener('pointerdown', leave);
      document.removeEventListener('keydown', leaveKeyboard);
    };
  }, [active, t]);
  return { preferences, options, device, active, label };
}

type Controls = ReturnType<typeof useController>;

export function ControllerHints({ controls }: { controls: Controls }) {
  const t = useGameText();
  if (!controls.active) return null;
  const select = controls.options.primary === 'south' ? 'A' : 'B';
  const back = controls.options.primary === 'south' ? 'B' : 'A';
  return (
    <div className="controller-strip">
      <Gamepad2 aria-hidden="true" />
      {controls.device ? (
        <>
          <span className="controller-label">{controls.label}</span>
          <span>↑↓ {t('Move', '移动', '移動')}</span>
          <span>←→ {t('Adjust', '调整', '調整')}</span>
          <span>LB/RB {t('Area', '切换区域', '切換區域')}</span>
          <span>
            {select} {t('Select', '选择', '選取')} · {back} {t('Back', '返回', '返回')}
          </span>
          <span>Menu {t('Settings', '设置', '設定')}</span>
        </>
      ) : (
        <span role="status">
          {t(
            'Controller disconnected. Reconnect and release all buttons to continue.',
            '手柄已断开。请重新连接并松开所有按键后继续。',
            '控制器已中斷連線。請重新連線並放開所有按鈕後繼續。',
          )}
        </span>
      )}
    </div>
  );
}

export function ControllerSettings({ controls, api }: { controls: Controls; api: DesktopApi }) {
  const t = useGameText();
  const { device, options, preferences } = controls;
  const save = useAction();
  const id = useId();
  function toggle(
    key: keyof ControllerPreferences,
    name: string,
    checked: boolean,
    change: (value: boolean) => Partial<ControllerPreferences>,
  ) {
    return (
      <Field orientation="horizontal" className="max-w-xl">
        <FieldLabel htmlFor={id + key}>{name}</FieldLabel>
        <Switch
          id={id + key}
          disabled={save.pending || !preferences.data}
          checked={checked}
          onCheckedChange={(value) =>
            void save.run(() =>
              api.updateOverlayPreferences({
                controller: { ...options, ...change(value) },
              }),
            )
          }
        />
      </Field>
    );
  }
  return (
    <section className="stack" aria-labelledby="controller-heading">
      <h2 id="controller-heading">{t('Controller', '手柄', '控制器')}</h2>
      <p role="status" className="text-sm wrap-anywhere">
        {device
          ? t('Standard controller', '标准手柄', '標準控制器') + ' ' + device
          : t(
              'Press and release a button on a standard controller to connect.',
              '按下并松开标准手柄上的任意按键即可连接。',
              '按下並放開標準控制器上的任一按鈕即可連線。',
            )}
      </p>
      <p className="max-w-prose text-sm text-muted-foreground">
        Library {version} ·{' '}
        {t(
          'Hardware verification pending. Use up and down to browse games, left and right for actions, LB/RB to change areas and Menu for Settings. Text entry, system file pickers and browser sign-in may need a keyboard or touch.',
          '尚未验证硬件兼容性。用上下键浏览游戏，左右键选择操作，LB/RB 切换区域，Menu 打开设置。输入文字、选择系统文件或登录浏览器可能需要键盘或触屏。',
          '尚未驗證硬體相容性。用上下鍵瀏覽遊戲，左右鍵選擇操作，LB/RB 切換區域，Menu 開啟設定。輸入文字、選取系統檔案或透過瀏覽器登入可能需要鍵盤或觸控螢幕。',
        )}
      </p>
      {toggle('primary', t('Swap A and B', '交换 A 和 B', '交換 A 和 B'), options.primary === 'east', (swap) => ({
        primary: swap ? 'east' : 'south',
      }))}
      {toggle(
        'large',
        t('Larger controls (125%)', '放大控件（125%）', '放大控制項（125%）'),
        options.large,
        (large) => ({ large }),
      )}
      {toggle(
        'overlay',
        t('Use controller in Overlay', '在 Overlay 中使用手柄', '在 Overlay 中使用控制器'),
        options.overlay,
        (overlay) => ({ overlay }),
      )}
      <p className="max-w-prose text-sm text-muted-foreground">
        {preferences.data &&
          !preferences.data.enabled &&
          t(
            'Overlay is off. Enable it in Extensions first. ',
            'Overlay 已关闭。请先在扩展中启用。',
            'Overlay 已關閉。請先在擴充功能中啟用。',
          )}
        {t(
          'Overlay requires Windows x64, an XInput controller and a tracked windowed or borderless game. Hold View + Menu for one second to open or close. The game can also receive these buttons.',
          'Overlay 需要 Windows x64 和 XInput 手柄，且游戏须以窗口或无边框模式运行并启用进程跟踪。同时按住 View 和 Menu 一秒即可打开或关闭。游戏也可能响应这两个按键。',
          'Overlay 需要 Windows x64 和 XInput 控制器，遊戲須以視窗或無邊框模式執行並啟用程序追蹤。同時按住 View 和 Menu 一秒即可開啟或關閉。遊戲也可能回應這兩個按鈕。',
        )}
      </p>
      <Failure error={preferences.error} retry={preferences.reload} />
      <Failure error={save.error} />
    </section>
  );
}
