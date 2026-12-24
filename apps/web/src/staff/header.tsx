import { useLocation, useRouter } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { ShellPathLink } from '../shell/path-link';
import { staffAddress, staffHref, type staffRoute } from './address';
import { StaffNavigation, useStaffGroups } from './navigation';
import { useStaffWorkspace } from './workspace';

type Route = NonNullable<ReturnType<typeof staffRoute>>;

export default function StaffHeader({ route }: { route: Route }) {
  const search = useLocation({ select: (location) => location.search });
  const active = route === 'staff' ? (staffAddress(search).view ?? 'overview') : route;
  const { revision } = useStaffWorkspace();
  const groups = useStaffGroups();
  if (route !== 'staff' && !groups.length)
    return (
      <ShellPathLink
        href={localizeHref('/platform/staff')}
        path="/platform/staff"
        className="ui-control flex items-center text-sm font-medium text-primary hover:underline"
      >
        {m.staff_tools_title()}
      </ShellPathLink>
    );
  return (
    <>
      <StaffNavigation active={active} />
      <StaffSearch
        key={JSON.stringify([revision, active])}
        accountPage={route === 'staff' && active === 'accounts'}
        reportPage={active === 'tasks'}
      />
    </>
  );
}

function StaffSearch({ accountPage, reportPage }: { accountPage: boolean; reportPage: boolean }) {
  const router = useRouter();
  const { permitted, valid, tasks } = useStaffWorkspace();
  const accounts = permitted('accounts');
  const [scope, setScope] = useState(accountPage ? 'accounts' : reportPage ? 'tasks' : 'content');
  const input = useRef<HTMLInputElement>(null);
  const selected = scope === 'accounts' ? accounts : scope === 'tasks' ? tasks : undefined;
  const unavailable = scope !== 'content' && !selected;
  const local = accountPage && scope === 'accounts';
  function focusSearch() {
    if (unavailable) return;
    const field = local ? document.querySelector<HTMLInputElement>('#staff-account-query') : input.current;
    field?.focus();
    field?.select();
  }
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (
        unavailable ||
        event.defaultPrevented ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== 'k'
      )
        return;
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      focusSearch();
    }
    document.addEventListener('keydown', focus);
    return () => document.removeEventListener('keydown', focus);
  }, [local, unavailable]);
  return (
    <form
      role="search"
      aria-label={m.staff_nav_search()}
      className="flex min-w-0 items-center gap-1 sm:gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        const value = input.current?.value.trim();
        if (local || !value || unavailable || (selected && !valid(selected))) return;
        const href =
          scope === 'accounts'
            ? staffHref({ view: 'accounts', q: value })
            : scope === 'tasks'
              ? staffHref({ view: 'tasks', reportId: value.toLowerCase() })
              : `/search?${new URLSearchParams({ q: value })}`;
        void router.navigate({ href: localizeHref(href) });
      }}
    >
      <NativeSelect
        aria-label={m.staff_nav_scope()}
        className="max-w-[45%] shrink-0 [&_select]:min-h-10 [&_select]:field-sizing-content"
        value={scope}
        onChange={(event) => setScope(event.currentTarget.value)}
      >
        <NativeSelectOption value="content">{m.staff_nav_content()}</NativeSelectOption>
        {accounts && <NativeSelectOption value="accounts">{m.staff_nav_account()}</NativeSelectOption>}
        {tasks && <NativeSelectOption value="tasks">{m.staff_nav_case()}</NativeSelectOption>}
        {unavailable && (
          <NativeSelectOption disabled value={scope}>
            {scope === 'accounts' ? m.staff_nav_account() : m.staff_nav_case()}
          </NativeSelectOption>
        )}
      </NativeSelect>
      {unavailable ? (
        <span role="status" className="text-xs text-muted-foreground">
          {m.staff_nav_unavailable()}
        </span>
      ) : local ? (
        <Button
          type="button"
          variant="secondary"
          className="ui-control min-w-0 flex-1"
          onClick={focusSearch}
          aria-keyshortcuts="Meta+k Control+k"
        >
          <Search aria-hidden /> <span className="truncate">{m.staff_nav_lookup()}</span>
        </Button>
      ) : (
        <>
          <Input
            ref={input}
            key={scope}
            type="search"
            required
            maxLength={scope === 'accounts' ? 65 : 128}
            autoComplete="off"
            className="min-h-10 flex-1 px-2 placeholder:text-sm [&:placeholder-shown::-webkit-search-cancel-button]:hidden"
            aria-label={m.staff_nav_search()}
            aria-keyshortcuts="Meta+k Control+k"
            placeholder={
              scope === 'accounts' ? m.staff_nav_lookup() : scope === 'tasks' ? undefined : m.staff_nav_content_search()
            }
            pattern={
              scope === 'tasks'
                ? '[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}'
                : undefined
            }
          />
          <Button type="submit" className="ui-touch-target" variant="secondary" size="icon" aria-label={m.nav_search()}>
            <Search aria-hidden />
          </Button>
        </>
      )}
    </form>
  );
}
