import type { ControllerPreferences } from '@rezics/launcher-contract';
import { navigateController, type ControllerAction } from '@rezics/ui/hooks/controller-navigation';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Switch } from '@rezics/ui/shadcn/switch';
import { Gamepad2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { version } from '../../package.json';
import type { DesktopApi } from '../shared/desktop';
import { Failure, useAction, useRemote } from './actions';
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
  }, [active]);
  return { preferences, options, device, active, label };
}

type Controls = ReturnType<typeof useController>;

export function ControllerHints({ controls }: { controls: Controls }) {
  if (!controls.active) return null;
  return (
    <div className="controller-strip">
      <Gamepad2 aria-hidden="true" />
      {controls.device ? (
        <>
          <span className="controller-label">{controls.label}</span>
          <span>↑↓ Move</span>
          <span>←→ Adjust</span>
          <span>LB/RB Area</span>
          <span>{controls.options.primary === 'south' ? 'A Select · B Back' : 'B Select · A Back'}</span>
          <span>Menu Settings</span>
        </>
      ) : (
        <span role="status">Controller disconnected. Reconnect and release all buttons to continue.</span>
      )}
    </div>
  );
}

export function ControllerSettings({ controls, api }: { controls: Controls; api: DesktopApi }) {
  const { device, options, preferences } = controls;
  const save = useAction();
  const id = useId();
  function toggle(name: string, checked: boolean, change: (value: boolean) => Partial<ControllerPreferences>) {
    return (
      <Field orientation="horizontal" className="max-w-xl">
        <FieldLabel htmlFor={id + name.replaceAll(' ', '-')}>{name}</FieldLabel>
        <Switch
          id={id + name.replaceAll(' ', '-')}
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
      <h2 id="controller-heading">Controller</h2>
      <p role="status" className="text-sm wrap-anywhere">
        {device ? 'Standard controller ' + device : 'Press and release a button on a standard controller to connect.'}
      </p>
      <p className="max-w-prose text-sm text-muted-foreground">
        Library {version} · Hardware verification pending. Use up and down to browse games, left and right for actions,
        LB/RB to change areas and Menu for Settings. Text entry, system file pickers and browser sign-in may need a
        keyboard or touch.
      </p>
      {toggle('Swap A and B', options.primary === 'east', (swap) => ({ primary: swap ? 'east' : 'south' }))}
      {toggle('Larger controls (125%)', options.large, (large) => ({ large }))}
      {toggle('Use controller in Overlay', options.overlay, (overlay) => ({ overlay }))}
      <p className="max-w-prose text-sm text-muted-foreground">
        {preferences.data && !preferences.data.enabled && 'Overlay is off. Enable it in Extensions first. '}
        Overlay requires Windows x64, an XInput controller and a tracked windowed or borderless game. Hold View + Menu
        for one second to open or close. The game can also receive these buttons.
      </p>
      <Failure error={preferences.error} retry={preferences.reload} />
      <Failure error={save.error} />
    </section>
  );
}
