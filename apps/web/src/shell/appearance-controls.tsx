import { useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { Alert, AlertTitle } from '@rezics/ui/shadcn/alert';
import { Button } from '@rezics/ui/shadcn/button';
import { dismissMenuForNavigation, Menu } from '@rezics/ui/menu';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { cn } from '@rezics/ui/utils';
import { CircleAlert, Check, ChevronDown, Globe, Monitor, Moon, Sun } from 'lucide-react';
import { getLocale, locales, setLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { useShellStyleNonce } from './csp-rendering/style-nonce';
import { useLocaleNavigation } from './locale-navigation/context';
import {
  deriveLocaleDestinations,
  isDestinationVisit,
  isSameLocaleVisit,
  type Locale,
  type LocaleDestination,
  type LocaleNavigationLocation,
} from './locale-navigation/routing';
const noSubscription = () => () => {};
function useHydrated() {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}
const names = {
  en: 'English',
  'zh-Hant': '繁體中文',
  'zh-Hans': '简体中文',
  ja: '日本語',
  ko: '한국어',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
} as const;

// Older media-query implementations and browsers without a matching feature keep the fallback.
function watchPreference(query: string, apply: (matches: boolean) => void) {
  let media: MediaQueryList | undefined;
  try {
    media = window.matchMedia?.(query);
  } catch {}
  const update = () => apply(media?.matches ?? false);
  update();
  if (!media) return;
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }
  media.addListener?.(update);
  return () => media.removeListener?.(update);
}

function useAppearancePreferences() {
  const hydrated = useHydrated();
  const [theme, setTheme] = useState<'system' | 'light' | 'dark' | null>(null);
  const [contrast, setContrast] = useState<'system' | 'standard' | 'more' | null>(null);
  useLayoutEffect(() => {
    const sync = () => {
      const cookie = /(?:^|;\s*)rezics_theme=(system|light|dark)(?:;|$)/.exec(document.cookie)?.[1];
      setTheme(cookie === 'light' || cookie === 'dark' ? cookie : 'system');
    };
    sync();
    window.addEventListener('rezics:theme', sync);
    return () => window.removeEventListener('rezics:theme', sync);
  }, []);
  useLayoutEffect(() => {
    const sync = () => {
      const cookie = /(?:^|;\s*)rezics_contrast=(system|standard|more)(?:;|$)/.exec(document.cookie)?.[1];
      setContrast(cookie === 'standard' || cookie === 'more' ? cookie : 'system');
    };
    sync();
    window.addEventListener('rezics:contrast', sync);
    return () => window.removeEventListener('rezics:contrast', sync);
  }, []);
  useLayoutEffect(() => {
    if (theme === null) return;
    const apply = (matches = false) => {
      const dark = theme === 'dark' || (theme === 'system' && matches);
      document.documentElement.classList.toggle('dark', dark);
      document.documentElement.classList.toggle('light', !dark);
    };
    if (theme === 'system') return watchPreference('(prefers-color-scheme: dark)', apply);
    apply();
  }, [theme]);
  useLayoutEffect(() => {
    if (contrast === null) return;
    const apply = (matches = false) => {
      document.documentElement.dataset.contrast =
        contrast === 'more' || (contrast === 'system' && matches) ? 'more' : 'standard';
    };
    if (contrast === 'system') return watchPreference('(prefers-contrast: more)', apply);
    apply();
  }, [contrast]);
  return { hydrated, theme, setTheme, contrast, setContrast };
}

/** Keep system preference listeners alive even while the account menu is closed. */
export function AppearancePreferenceSync() {
  useAppearancePreferences();
  return null;
}

export function ThemeControl({ menu = false }: { menu?: boolean } = {}) {
  const { hydrated, theme, setTheme, contrast, setContrast } = useAppearancePreferences();
  const icons = { system: Monitor, light: Sun, dark: Moon };
  const Icon = icons[theme ?? 'system'];
  const label = m.shell_theme();
  const choose = (value: string) => {
    const next = value as Exclude<typeof theme, null>;
    setTheme(next);
    document.documentElement.classList.remove('light', 'dark');
    if (next !== 'system') document.documentElement.classList.add(next);
    document.cookie = `rezics_theme=${next}; Max-Age=31536000; Path=/; SameSite=Lax`;
    window.dispatchEvent(new Event('rezics:theme'));
  };
  const chooseContrast = (value: string) => {
    const next = value === 'standard' || value === 'more' ? value : 'system';
    setContrast(next);
    document.cookie = `rezics_contrast=${next}; Max-Age=31536000; Path=/; SameSite=Lax`;
    window.dispatchEvent(new Event('rezics:contrast'));
  };
  return (
    <Menu
      closeOnNavigation={menu}
      title={label}
      entries={[
        {
          type: 'radio',
          label,
          value: theme ?? 'system',
          options: [
            { value: 'system', label: m.shell_theme_system() },
            { value: 'light', label: m.shell_theme_light() },
            { value: 'dark', label: m.shell_theme_dark() },
          ],
          onValueChange: choose,
        },
        { type: 'separator' },
        {
          type: 'submenu',
          label: m.shell_contrast(),
          entries: [
            {
              type: 'radio',
              label: m.shell_contrast(),
              value: contrast ?? 'system',
              options: [
                { value: 'system', label: m.shell_contrast_system() },
                { value: 'standard', label: m.shell_contrast_standard() },
                { value: 'more', label: m.shell_contrast_more() },
              ],
              onValueChange: chooseContrast,
            },
          ],
        },
      ]}
      trigger={
        menu ? (
          <button type="button" className="ui-menu-row" disabled={!hydrated}>
            <Icon aria-hidden="true" />
            {label}
          </button>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className="ui-touch-target"
            disabled={!hydrated}
            aria-label={label}
            title={label}
          >
            <Icon aria-hidden="true" />
          </Button>
        )
      }
    />
  );
}
type LanguageProps = { accountTrigger?: RefObject<HTMLButtonElement | null> | undefined };

export function LanguageControl({ accountTrigger }: LanguageProps = {}) {
  const menu = !!accountTrigger;
  const trigger = useRef<HTMLButtonElement>(null);
  const hydrated = useHydrated();
  const nonce = useShellStyleNonce();
  const navigation = useLocaleNavigation();
  const locale = navigation?.location.locale ?? getLocale();
  const location: LocaleNavigationLocation = navigation?.location ?? {
    pathname: '/',
    searchStr: '',
    hash: '',
    locale,
    visitKey: 'isolated-control',
    supported: false,
  };
  const destinations = deriveLocaleDestinations(location, hydrated);
  const [status, setStatus] = useState<
    | { kind: 'pending'; locale: Locale }
    | {
        kind: 'failed';
        locale: Locale;
        source: LocaleNavigationLocation;
        recovery: LocaleDestination;
        selection: Element | null;
      }
    | null
  >(null);
  const sequence = useRef(0);
  const pending = useRef<{
    source: LocaleNavigationLocation;
    destination: LocaleDestination;
    reached: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    if (!navigation) return;
    const current = navigation.location;
    const active = pending.current;
    if (active) {
      if (isDestinationVisit(current, active.destination)) {
        active.reached = true;
        return;
      }
      if (active.reached || !isSameLocaleVisit(current, active.source)) {
        sequence.current++;
        pending.current = null;
        setStatus(null);
      }
      return;
    }
    if (status?.kind === 'failed' && !isSameLocaleVisit(current, status.source)) setStatus(null);
  }, [navigation, status]);

  useLayoutEffect(
    () => () => {
      sequence.current++;
      pending.current = null;
    },
    [],
  );

  const change = async (value: string) => {
    const next = locales.find((candidate) => candidate === value);
    if (!next || next === locale || !navigation || pending.current) return;
    const source = navigation.readCurrentLocation();
    const choices = deriveLocaleDestinations(source, true);
    const destination = choices.find((candidate) => candidate.locale === next);
    if (!destination) return;

    const id = ++sequence.current;
    const selection = document.activeElement;
    const fail = () => {
      if (sequence.current !== id) return;
      pending.current = null;
      const recovery = choices.find((candidate) => candidate.locale === source.locale)!;
      setStatus({ kind: 'failed', locale: next, source, recovery, selection });
    };
    pending.current = { source, destination, reached: false };
    setStatus({ kind: 'pending', locale: next });
    try {
      const result = await navigation.navigate(destination.href, accountTrigger?.current ?? trigger.current);
      if (sequence.current !== id) return;
      if (!isDestinationVisit(result, destination)) {
        if (isSameLocaleVisit(result, source)) {
          pending.current = null;
          setStatus(null);
          // The phone account sheet can otherwise remain over the draft after Stay.
          if (accountTrigger) dismissMenuForNavigation(trigger.current);
          return;
        }
        return fail();
      }

      // The URL strategy now resolves `next`; the normal runtime call commits its cookie without a second navigation.
      await (navigation.commitLocale ? navigation.commitLocale(next) : setLocale(next));
      if (sequence.current !== id || !isDestinationVisit(navigation.readCurrentLocation(), destination)) return;
      pending.current = null;
      setStatus(null);
      void navigation.revalidate().catch(() => undefined);
    } catch {
      fail();
    }
  };

  useLayoutEffect(() => {
    if (status?.kind !== 'failed') return;
    const frame = requestAnimationFrame(() => {
      // The closing menu option can still own focus during its exit animation.
      if (document.activeElement === document.body || document.activeElement === status.selection)
        trigger.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [status]);

  const pendingLocale = status?.kind === 'pending' ? status.locale : null;
  const label = m.shell_language({}, { locale });
  const name = `${label}: ${names[locale]}`;
  const triggerProps = {
    ref: trigger,
    'aria-label': menu ? undefined : name,
    title: name,
    disabled: !hydrated || pendingLocale !== null,
  };
  const language = (
    <span lang={locale} className={cn('min-w-0 text-start', menu && 'ms-auto text-muted-foreground')}>
      {names[locale]}
    </span>
  );
  const fallbackNote = destinations.every((destination) => destination.kind === 'home')
    ? m.shell_language_page_fallback({}, { locale })
    : null;
  return (
    <div className={menu ? 'min-w-0' : 'contents'} aria-busy={pendingLocale !== null}>
      <div data-language-js className="contents">
        <Menu
          closeOnNavigation
          title={label}
          entries={[
            {
              type: 'radio',
              label,
              value: locale,
              options: destinations.map(({ locale }) => ({
                value: locale,
                label: names[locale],
                lang: locale,
              })),
              onValueChange: change,
            },
          ]}
          trigger={
            menu ? (
              <button type="button" className="ui-menu-row" {...triggerProps}>
                <Globe aria-hidden="true" />
                {label}
                {language}
              </button>
            ) : (
              <Button variant="ghost" className="ui-control max-w-36" {...triggerProps}>
                <Globe aria-hidden="true" />
                {language}
              </Button>
            )
          }
        />
        {fallbackNote ? (
          <p role="note" className={cn('mt-1 break-words text-xs text-muted-foreground', menu ? 'mx-3' : 'max-w-48')}>
            {fallbackNote}
          </p>
        ) : null}
      </div>
      {status?.kind === 'pending' ? (
        <p
          role="status"
          aria-live="polite"
          className={cn('mt-1 break-words text-xs text-muted-foreground', menu ? 'mx-3' : 'max-w-48')}
        >
          {m.shell_language_switching({ language: names[status.locale] }, { locale })}
        </p>
      ) : null}
      {status?.kind === 'failed' ? (
        <Alert
          className={cn('min-w-0 gap-y-2 text-start wrap-anywhere', menu ? 'mt-1 max-w-sm' : 'order-last basis-full')}
        >
          <CircleAlert aria-hidden="true" className="text-destructive" />
          <AlertTitle>{m.shell_language_switch_failed({ language: names[status.locale] }, { locale })}</AlertTitle>
          <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
            <Button
              type="button"
              className="ui-control-sm"
              size="sm"
              variant="outline"
              onClick={() => void change(status.locale)}
            >
              {m.settings_retry({}, { locale })}
            </Button>
            <a
              className="ui-touch-target inline-flex min-w-0 items-center underline underline-offset-2"
              href={status.recovery.href}
              onClick={(event) => {
                if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                if (!navigation || !isDestinationVisit(navigation.readCurrentLocation(), status.recovery)) return;
                event.preventDefault();
                setStatus(null);
                trigger.current?.focus();
              }}
            >
              {m.shell_language_recovery({ language: names[status.source.locale] }, { locale })}
            </a>
          </div>
        </Alert>
      ) : null}
      <noscript>
        <details className="group/language">
          <NativeDisclosureSummary className="ui-menu-row">
            {name}
            <ChevronDown aria-hidden="true" className="ms-auto group-open/language:rotate-180" />
          </NativeDisclosureSummary>
          {fallbackNote ? <p className="max-w-64 break-words p-2 text-sm">{fallbackNote}</p> : null}
          <div className="ui-menu-list absolute z-50 grid max-w-64 rounded-2xl bg-popover p-1">
            {destinations.map((destination) => (
              <a
                key={destination.locale}
                lang={destination.locale}
                href={destination.href}
                aria-current={destination.locale === locale ? 'true' : undefined}
                className="ui-menu-row"
              >
                {names[destination.locale]}
                {destination.locale === locale ? <Check aria-hidden className="ms-auto" /> : null}
              </a>
            ))}
          </div>
        </details>
        <style nonce={nonce}>{'[data-language-js]{display:none!important}'}</style>
      </noscript>
    </div>
  );
}

export type AppearanceControlsProps = LanguageProps & { className?: string };
/** Reusable display region for Settings and the phone You sheet. Uses the existing preference protocol. */
export function AppearanceControls({ className, accountTrigger }: AppearanceControlsProps) {
  const menu = !!accountTrigger;
  return (
    <section aria-label={m.shell_appearance()} className={cn('space-y-3', className)}>
      <div className={menu ? 'grid min-w-0 gap-1' : 'flex min-w-0 flex-wrap items-start gap-3'}>
        <LanguageControl accountTrigger={accountTrigger} />
        <ThemeControl menu={menu} />
      </div>
    </section>
  );
}
