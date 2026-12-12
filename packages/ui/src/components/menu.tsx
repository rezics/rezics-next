import {
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useLayoutEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactElement,
  type Ref,
  type ReactNode,
} from 'react';
import { DropdownMenu, DropdownMenuTrigger, Popover, PopoverTrigger } from './menu-triggers.tsx';

export type MenuEntry =
  | {
      type: 'item' | 'destructive';
      label: string;
      icon?: ReactNode;
      onSelect: () => void;
      disabled?: boolean;
      current?: boolean;
      keepOpen?: boolean;
    }
  | { type: 'link'; label: string; href: string; icon?: ReactNode; disabled?: boolean; current?: boolean }
  | { type: 'separator' }
  | { type: 'submenu'; label: string; entries: MenuEntry[] }
  | {
      type: 'radio';
      label: string;
      value: string;
      options: { label: string; value: string; lang?: string }[];
      onValueChange: (value: string) => void;
    };

export type NavigationMenuOpener = (source: HTMLButtonElement) => void;

export interface MenuProps {
  entries?: MenuEntry[] | undefined;
  content?: ReactNode;
  trigger: ReactElement;
  title: string;
  backLabel?: string;
  /** Close after a link or an explicitly admitted contextual selection. */
  closeOnNavigation?: boolean;
  /** The router's current public address when it differs from the browser address. */
  navigationAddress?: string | undefined;
  onOpenChange?: (open: boolean) => void;
  /** Identity of the admitted navigation visit; replacement retires pending opener focus. */
  navigationScope?: object;
  /** An admitted phone workspace can open this same sheet from its section heading. */
  navigationOpener?: Ref<NavigationMenuOpener> | undefined;
  children?: ReactNode;
  triggerSlot?: boolean;
}

// Both forms retain their native triggers. Menu bodies and positioning code load on their first opening.
let dropdown: typeof import('./menu-dropdown-panel.tsx') | undefined;
let sheet: typeof import('./menu-sheet-panel.tsx') | undefined;

function preferredForm() {
  return window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches
    ? 'sheet'
    : 'dropdown';
}

async function loadPresentation(form: 'sheet' | 'dropdown') {
  if (form === 'sheet') sheet ??= await import('./menu-sheet-panel.tsx');
  else dropdown ??= await import('./menu-dropdown-panel.tsx');
}

// A keyboard or pointer reaching a trigger can start its own panel before the activation event.
function preparePresentation() {
  void loadPresentation(preferredForm()).catch(() => {
    // An actual opening handles a failed import.
  });
}

const TriggerContext = createContext<ReactElement | null>(null);
const navigationSelection = 'rezics-menu-navigation-selection';

/** Signal an accepted selection through its physical host, including route-owned portals. */
export function dismissMenuForNavigation(host: HTMLElement | null) {
  if (!host) return false;
  const Event = host.ownerDocument.defaultView!.Event;
  return !host.dispatchEvent(new Event(navigationSelection, { bubbles: true, cancelable: true }));
}

export function MenuTriggerSlot() {
  return useContext(TriggerContext);
}

type NavigationClick = Pick<
  globalThis.MouseEvent,
  'target' | 'button' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'preventDefault'
>;

function navigationLink(event: NavigationClick) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return null;
  const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
  return anchor !== null &&
    !anchor.hasAttribute('download') &&
    !anchor.closest('[data-menu-navigation-selection]') &&
    (!anchor.getAttribute('target') || anchor.getAttribute('target') === '_self') &&
    anchor.getAttribute('aria-disabled') !== 'true'
    ? anchor
    : null;
}

function legacyEntries(content: ReactNode): MenuEntry[] {
  const output: MenuEntry[] = [];
  for (const node of Array.isArray(content) ? content : [content]) {
    if (!isValidElement<Record<string, unknown>>(node)) continue;
    const name =
      (node.type as { displayName?: string; name?: string }).displayName ?? (node.type as { name?: string }).name ?? '';
    const props = node.props;
    if (name.includes('Separator')) {
      output.push({ type: 'separator' });
      continue;
    }
    if (name.includes('RadioGroup')) {
      const children = Array.isArray(props.children) ? props.children : [props.children];
      const options = children
        .filter(isValidElement<Record<string, unknown>>)
        .map((child) => ({ value: String(child.props.value ?? ''), label: String(child.props.children ?? '') }));
      output.push({
        type: 'radio',
        label: String(props['aria-label'] ?? ''),
        value: String(props.value ?? ''),
        options,
        onValueChange: props.onValueChange as (value: string) => void,
      });
      continue;
    }
    if (name.includes('RadioItem')) continue;
    if (name.includes('Item')) {
      output.push({
        type: props.variant === 'destructive' ? 'destructive' : 'item',
        label: String(props.children ?? ''),
        onSelect: (props.onClick as (() => void) | undefined) ?? (() => {}),
        ...(props.disabled ? { disabled: true } : {}),
      });
      continue;
    }
    output.push(...legacyEntries(props.children as ReactNode));
  }
  return output;
}

export function Menu({
  entries: entryProps,
  content,
  trigger,
  title,
  backLabel,
  closeOnNavigation = false,
  navigationAddress,
  onOpenChange,
  navigationScope,
  navigationOpener,
  children,
  triggerSlot = false,
}: MenuProps) {
  const entries = entryProps ?? legacyEntries(content);
  const resolvedBackLabel =
    backLabel ??
    (
      {
        de: 'Zurück',
        en: 'Back',
        es: 'Atrás',
        fr: 'Retour',
        ja: '戻る',
        ko: '뒤로',
        'zh-Hans': '返回',
        'zh-Hant': '返回',
      } as const
    )[
      typeof document === 'undefined'
        ? 'en'
        : (document.documentElement.lang as 'de' | 'en' | 'es' | 'fr' | 'ja' | 'ko' | 'zh-Hans' | 'zh-Hant')
    ] ??
    'Back';
  const [form, setForm] = useState<'sheet' | 'dropdown' | null>(null);
  const [open, setOpen] = useState(false);
  const [stack, setStack] = useState<{ label: string; entries: MenuEntry[] }[]>([]);
  const triggerRef = useRef<HTMLElement | null>(null);
  const secondaryTrigger = useRef<HTMLButtonElement | null>(null);
  const rememberTrigger = useCallback((node: HTMLElement | null) => {
    triggerRef.current = node;
  }, []);
  const historyDepth = useRef(0);
  const formRef = useRef(form);
  const openingRef = useRef(false);
  const openRef = useRef(false);
  const returnFocus = useRef<number | null>(null);
  const cancelReturnFocus = () => {
    if (returnFocus.current !== null) cancelAnimationFrame(returnFocus.current);
    returnFocus.current = null;
  };
  const navigationVisit = closeOnNavigation ? (navigationAddress ?? content) : undefined;
  useLayoutEffect(
    () => () => {
      secondaryTrigger.current = null;
      cancelReturnFocus();
    },
    [navigationScope, navigationVisit],
  );
  formRef.current = form;
  const page = stack.at(-1);
  const customContent = content !== undefined;
  const openMenu = () => {
    cancelReturnFocus();
    openRef.current = true;
    const next = preferredForm();
    openingRef.current = true;
    formRef.current = next;
    setForm(next);
    setOpen(true);
    onOpenChange?.(true);
    if (next === 'sheet' && historyDepth.current === 0 && !closeOnNavigation) {
      window.history.pushState({ rezicsMenu: true }, '', window.location.href);
      historyDepth.current = 1;
    }
  };
  useImperativeHandle(navigationOpener, () => (source: HTMLButtonElement) => {
    if (!closeOnNavigation || openRef.current || preferredForm() !== 'sheet' || !source.isConnected || source.disabled)
      return;
    secondaryTrigger.current = source;
    openMenu();
  });
  const close = (fromHistory = false, restoreFocus = true) => {
    // Opening taps and callbacks from an exiting panel can both request dismissal.
    if (!openRef.current || (openingRef.current && formRef.current === 'sheet')) return;
    openingRef.current = false;
    openRef.current = false;
    cancelReturnFocus();
    setOpen(false);
    onOpenChange?.(false);
    setStack([]);
    if (historyDepth.current && !fromHistory) window.history.go(-historyDepth.current);
    historyDepth.current = 0;
    const secondary = secondaryTrigger.current;
    secondaryTrigger.current = null;
    if (restoreFocus) {
      const opener = secondary ?? triggerRef.current;
      const owner = document.activeElement;
      returnFocus.current = requestAnimationFrame(() => {
        returnFocus.current = null;
        const active = document.activeElement;
        if (
          !openRef.current &&
          opener?.isConnected &&
          (secondary ? !secondary.disabled && !secondary.closest('[inert],[hidden]') : triggerRef.current === opener) &&
          (active === owner || active === document.body)
        )
          opener.focus();
      });
    }
  };
  const [, presentationLoaded] = useReducer((n: number) => n + 1, 0);
  const [loadFailure, setLoadFailure] = useState<{ error: unknown } | null>(null);
  const dismissPending = useRef(close);
  dismissPending.current = close;
  useLayoutEffect(() => {
    if (!open || !form || (form === 'sheet' ? sheet : dropdown)) return;
    let current = true;
    void loadPresentation(form).then(
      () => {
        if (current) presentationLoaded();
      },
      (error: unknown) => {
        if (current) setLoadFailure({ error });
      },
    );
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      openingRef.current = false;
      dismissPending.current();
    };
    document.addEventListener('keydown', dismiss);
    return () => {
      current = false;
      document.removeEventListener('keydown', dismiss);
    };
  }, [open, form, form === 'sheet' ? sheet : dropdown]);
  if (loadFailure) throw loadFailure.error;
  const dismissNavigation = (restoreFocus = false) => {
    if (!closeOnNavigation || !openRef.current) return false;
    openingRef.current = false;
    close(false, restoreFocus);
    // A navigation destination can mount before the drawer's exit transition ends.
    // Retire its focus trap with the selection so it cannot reclaim focus from the new page.
    if (formRef.current === 'sheet') {
      formRef.current = null;
      setForm(null);
    }
    return true;
  };
  const closeAfterNavigation = (event: NavigationClick) => {
    if (!closeOnNavigation || !openRef.current) return;
    const anchor = navigationLink(event);
    if (!anchor) return;
    const address = navigationAddress ?? anchor.ownerDocument.URL;
    const staysHere = anchor.href === new URL(address, anchor.baseURI).href;
    if (staysHere) event.preventDefault();
    dismissNavigation(staysHere);
  };
  const navigationHandlers = useRef({ dismissNavigation, closeAfterNavigation });
  navigationHandlers.current = { dismissNavigation, closeAfterNavigation };
  const physicalNavigationHost = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const selection = (event: Event) => {
      // A retired route/reader can invalidate an already closed Menu's queued return.
      cancelReturnFocus();
      if (navigationHandlers.current.dismissNavigation()) event.preventDefault();
    };
    const link = (event: globalThis.MouseEvent) => navigationHandlers.current.closeAfterNavigation(event);
    node.addEventListener(navigationSelection, selection);
    node.addEventListener('click', link, true);
    return () => {
      node.removeEventListener(navigationSelection, selection);
      node.removeEventListener('click', link, true);
    };
  }, []);
  const ignoreOpeningDismiss = (reason: string | undefined) =>
    openingRef.current && (reason === 'outside-press' || reason === 'trigger-press');
  useEffect(() => {
    if (!open) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        openingRef.current = false;
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [open, form]);
  useEffect(() => {
    if (!open || form !== 'sheet') return;
    const back = () => {
      openingRef.current = false;
      historyDepth.current = Math.max(0, historyDepth.current - 1);
      if (stack.length && !closeOnNavigation) {
        setStack((value) => value.slice(0, -1));
      } else close(true);
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [open, form, stack, closeOnNavigation]);
  const select = (entry: MenuEntry) => {
    if (entry.type === 'item' || entry.type === 'destructive') {
      if (!entry.keepOpen) close();
      entry.onSelect();
    }
    if (entry.type === 'link') close();
  };
  const triggerNode = (
    <span
      ref={(node) => {
        triggerRef.current = node?.querySelector('button, [role=button]') ?? node;
      }}
      onClick={openMenu}
      onFocus={preparePresentation}
      onPointerDownCapture={preparePresentation}
    >
      {trigger}
    </span>
  );
  const slot = triggerSlot ? (
    form === 'dropdown' ? (
      <DropdownMenu
        open={open}
        onOpenChange={(value) => {
          if (value) openMenu();
          else if (formRef.current === 'dropdown') close();
        }}
      >
        <DropdownMenuTrigger
          ref={rememberTrigger}
          render={trigger}
          onFocus={preparePresentation}
          onPointerDownCapture={preparePresentation}
        />
        {dropdown && (
          <dropdown.DropdownMenuContent className={dropdown.entryPanelClassName}>
            <dropdown.DropdownEntries entries={entries} select={select} close={() => close()} />
          </dropdown.DropdownMenuContent>
        )}
      </DropdownMenu>
    ) : (
      triggerNode
    )
  ) : null;
  return (
    <TriggerContext.Provider value={slot}>
      {children}
      {!triggerSlot &&
        (customContent ? (
          <Popover
            open={open && form === 'dropdown'}
            onOpenChange={(value, details) => {
              if (value) {
                openMenu();
                return;
              }
              if (ignoreOpeningDismiss(details.reason)) return;
              if (details.reason === 'outside-press' || details.reason === 'focus-out') {
                // A focus-out event starts inside the popup. Its related target already owns focus.
                const target =
                  details.reason === 'focus-out' ? (details.event as FocusEvent).relatedTarget : details.event.target;
                if (target instanceof Element && target.closest('nav a[href]')) details.cancel();
                else close(false, false);
                return;
              }
              close();
            }}
          >
            <PopoverTrigger
              ref={rememberTrigger}
              render={trigger}
              onFocus={preparePresentation}
              onPointerDownCapture={preparePresentation}
            />
            {form === 'dropdown' && dropdown && (
              <dropdown.PopoverContent
                ref={physicalNavigationHost}
                side="bottom"
                align="start"
                sideOffset={4}
                role="dialog"
                aria-label={title}
                initialFocus
                finalFocus={false}
                onClickCapture={closeAfterNavigation}
                className="max-h-[var(--available-height)] w-max min-w-[min(16rem,var(--available-width))] max-w-[min(32rem,var(--available-width))] overflow-x-hidden overflow-y-auto overscroll-contain"
              >
                {content}
              </dropdown.PopoverContent>
            )}
          </Popover>
        ) : form === 'sheet' ? (
          triggerNode
        ) : (
          <DropdownMenu
            open={open && form === 'dropdown'}
            onOpenChange={(value) => {
              if (value) openMenu();
              else if (formRef.current === 'dropdown') close();
            }}
          >
            <DropdownMenuTrigger
              ref={rememberTrigger}
              render={trigger}
              onFocus={preparePresentation}
              onPointerDownCapture={preparePresentation}
            />
            {form === 'dropdown' && dropdown && (
              <dropdown.DropdownMenuContent
                className={dropdown.entryPanelClassName}
                ref={physicalNavigationHost}
                finalFocus={false}
                onClickCapture={closeAfterNavigation}
              >
                {content ?? <dropdown.DropdownEntries entries={entries} select={select} close={() => close()} />}
              </dropdown.DropdownMenuContent>
            )}
          </DropdownMenu>
        ))}
      {form === 'sheet' && sheet && (
        <sheet.MenuBottomSheet
          open={open}
          onOpenChange={(value, details) => {
            if (value) openMenu();
            else {
              // An explicit dismissal can arrive before the two opening animation frames.
              if (
                details.reason === 'escape-key' ||
                details.reason === 'close-press' ||
                details.reason === 'close-watcher'
              )
                openingRef.current = false;
              close();
            }
          }}
          title={title}
          page={page}
          resolvedBackLabel={resolvedBackLabel}
          goBack={() => {
            if (closeOnNavigation) setStack((value) => value.slice(0, -1));
            else window.history.back();
          }}
          physicalNavigationHost={physicalNavigationHost}
          closeAfterNavigation={closeAfterNavigation}
          content={content}
          entries={entries}
          openSubmenu={(entry) => {
            setStack((value) => [...value, entry]);
            // A destination click must own the next browser history entry.
            if (!closeOnNavigation) {
              window.history.pushState({ rezicsMenuPage: true }, '', window.location.href);
              historyDepth.current += 1;
            }
          }}
          close={() => close()}
          select={select}
        />
      )}
    </TriggerContext.Provider>
  );
}
