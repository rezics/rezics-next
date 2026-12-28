import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from '@tanstack/react-router';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { searchSessionOwner } from '../../search/search-session-owner';
import { useSession } from '../../session/query';
import { downloadLocalBlob } from '../../shell/local-download';
import { shoppingProgress } from './recipe-shopping-totals';
import { shoppingBlob, type Dish } from './recipe-shopping';

type List = {
  owner: string | null;
  dishes: Dish[];
  change: (dishes: Dish[], restored?: boolean) => void;
  setChoosing: (choosing: boolean) => void;
};
const Shopping = createContext<List | null>(null);
export function useShoppingList() {
  const list = useContext(Shopping);
  if (!list) throw new Error('Missing shopping list');
  return list;
}

// Only one shopping picker can be mounted at a time. An unapplied choice has
// no representation in the shopping file, even if the list itself is unchanged.
export function useShoppingChoice(changed: boolean) {
  const { setChoosing } = useShoppingList();
  useLayoutEffect(() => {
    if (!changed) return;
    setChoosing(true);
    return () => setChoosing(false);
  }, [changed, setChoosing]);
}

type Draft = { owner: string | null; dishes: Dish[]; baseline?: string | undefined; dirty: boolean };
const empty = (owner: string | null): Draft => ({ owner, dishes: [], dirty: false });

// The catalogue editor is keyed to one visit. Keep its applied shopping list
// through a fresh reading without retaining cooking progress across readings.
export function ShoppingWorkspace({ locale, children }: { locale: string; children: ReactNode }) {
  const owner = searchSessionOwner(useSession());
  const [draft, setDraft] = useState(() => empty(owner));
  const [choosing, setChoosing] = useState(false);
  if (draft.owner !== owner) {
    setDraft(empty(owner));
    setChoosing(false);
  }
  function change(dishes: Dish[], restored = false) {
    setDraft((previous) => {
      if (previous.owner !== owner) return previous;
      if (!dishes.length) return empty(owner);
      const baseline = restored ? JSON.stringify(dishes) : previous.baseline;
      return { owner, dishes, baseline, dirty: !restored && (!baseline || JSON.stringify(dishes) !== baseline) };
    });
  }
  return (
    <Shopping.Provider value={{ owner, dishes: draft.dishes, change, setChoosing }}>
      {children}
      {(draft.dirty || choosing) && <ShoppingDeparture dishes={draft.dishes} choosing={choosing} locale={locale} />}
    </Shopping.Provider>
  );
}

type Decision = { resolve: (stay: boolean) => void; opener: HTMLElement | null };

function ShoppingDeparture({ dishes, choosing, locale }: { dishes: Dish[]; choosing: boolean; locale: string }) {
  const o = { locale: locale as never };
  const router = useRouter({ warn: false });
  const pending = useRef<Decision | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  const [checking, setChecking] = useState(false);
  const leaving = useRef(false);

  useLayoutEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    if (!router) {
      window.addEventListener('beforeunload', unload);
      return () => window.removeEventListener('beforeunload', unload);
    }
    const unblock = router.history.block({
      enableBeforeUnload: true,
      blockerFn: ({ currentLocation, nextLocation }) => {
        // For document loads the router passes the same location on both sides.
        if (
          currentLocation.href !== nextLocation.href &&
          currentLocation.pathname === nextLocation.pathname &&
          currentLocation.search === nextLocation.search
        )
          return false;
        if (pending.current) return true;
        const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return new Promise<boolean>((resolve) => {
          leaving.current = false;
          pending.current = { resolve, opener };
          setNotice('');
          setChecking(false);
          setDecision(pending.current);
        });
      },
    });
    function follow(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.hasAttribute('download') ||
        (link.target && link.target !== '_self') ||
        link.relList.contains('external')
      )
        return;
      if (link.origin !== location.origin || !/^https?:$/.test(link.protocol)) return;
      if (link.href.includes('#') && link.pathname === location.pathname && link.search === location.search) return;
      event.preventDefault();
      if (pending.current) return;
      link.focus({ preventScroll: true });
      // Keep the native document destination. This runs all registered guards,
      // including any independent correction, without an approval for a later link.
      void router!.navigate({ href: link.href, reloadDocument: true });
    }
    document.addEventListener('click', follow);
    return () => {
      document.removeEventListener('click', follow);
      unblock();
      pending.current?.resolve(true);
      pending.current = null;
      setDecision(null);
    };
  }, [router, dishes, choosing]);

  function settle(leave: boolean) {
    if (!decision || pending.current !== decision) return;
    leaving.current = leave;
    pending.current = null;
    setDecision(null);
    decision.resolve(!leave);
  }
  function save() {
    try {
      downloadLocalBlob(shoppingBlob(dishes), 'shopping.json');
      setNotice(m.recipe_leave_requested({}, o));
    } catch {
      setNotice(m.recipe_adapt_download_error({}, o));
    }
  }
  async function verify(copy: File) {
    if (!decision || decision !== pending.current || checking) return;
    setChecking(true);
    try {
      const expected = shoppingBlob(dishes);
      if (copy.size === expected.size) {
        const actual = new Uint8Array(await copy.arrayBuffer());
        const wanted = new Uint8Array(await expected.arrayBuffer());
        if (actual.length === wanted.length && wanted.every((byte, index) => byte === actual[index])) {
          settle(true);
          return;
        }
      }
    } catch {
      // An unreadable file cannot authorize this departure.
    }
    if (decision !== pending.current) return;
    setChecking(false);
    setNotice(m.recipe_leave_wrong({}, o));
  }
  const { done, total } = shoppingProgress(dishes);
  const action = 'ui-control h-auto min-h-11 whitespace-normal';
  return (
    <AlertDialog
      open={!!decision}
      onOpenChange={(open) => {
        if (!open) settle(false);
      }}
    >
      {decision && (
        <AlertDialogContent
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto [overflow-wrap:anywhere]"
          initialFocus={stay}
          finalFocus={() => (!leaving.current && decision.opener?.isConnected ? decision.opener : false)}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{m.recipe_leave_title({}, o)}</AlertDialogTitle>
            {total > 0 && (
              <p className="text-sm font-medium tabular-nums">
                {m.recipe_shop_title({}, o)} ({dishes.length}) · {m.recipe_cook_progress({ done, total }, o)}
              </p>
            )}
            <AlertDialogDescription>
              {choosing ? m.recipe_leave_choices({}, o) : m.recipe_leave_info({}, o)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {!choosing && (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button type="button" className={action} disabled={checking} onClick={save}>
                  {m.recipe_adapt_save({}, o)}
                </Button>
                <input
                  hidden
                  type="file"
                  accept=".json,application/json"
                  ref={file}
                  onChange={(event) => {
                    const copy = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    if (copy) void verify(copy);
                  }}
                />
                <Button
                  type="button"
                  className={action}
                  variant="outline"
                  aria-disabled={checking}
                  onClick={() => {
                    if (!checking) file.current?.click();
                  }}
                >
                  {m.recipe_leave_verify({}, o)}
                </Button>
              </div>
              {notice && (
                <p role="status" className="text-sm">
                  {notice}
                </p>
              )}
            </>
          )}
          <AlertDialogFooter className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button type="button" className={action} variant="outline" ref={stay} onClick={() => settle(false)}>
              {m.thread_authoring_stay({}, o)}
            </Button>
            <Button
              type="button"
              className={action}
              disabled={checking}
              variant="destructive"
              onClick={() => settle(true)}
            >
              {m.recipe_leave_discard({}, o)}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
