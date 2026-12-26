import { ChoiceHint, Reference } from './references';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRight } from 'lucide-react';
import type { Login } from './site-logins';
import { useItemList } from './item-list';
import { ItemAudience } from './item-audience';
import { ProfileIdentity } from './vault-profile';
import { CancelPrompt, date, Prompt, useClient } from './ui';
import { access, items } from './messages';

export function Account({
  login,
  review = false,
  showId = false,
}: {
  login: Login;
  review?: boolean;
  showId?: boolean;
}) {
  return (
    <span className="grid min-w-0 flex-1 gap-1 wrap-anywhere whitespace-normal text-left font-normal">
      <bdi className="font-semibold">{login.username}</bdi>
      <span>
        <bdi>{login.title}</bdi> · <bdi>{login.vault}</bdi>
        {login.path && (
          <>
            {' '}
            / <bdi>{login.path}</bdi>
          </>
        )}
      </span>
      {review ? (
        <ItemAudience audience={login.audience} />
      ) : (
        <span className="text-xs text-muted-foreground">
          {access.readers(login.audience.readers)}
          {login.readOnly && ' · Read-only'}
        </span>
      )}
      {login.deleted && login.recorded && (
        <span className="text-xs text-muted-foreground">In trash · {date(login.recorded)}</span>
      )}
      {review && (login.duplicate || showId || login.deleted || login.repeatedVault) ? (
        <span className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
          <span>
            Item <Reference label={items.id} value={login.item} prefixLength={login.shortId?.length} />
          </span>
          {login.repeatedVault && (
            <span>
              Vault <Reference label="Vault" value={login.vaultId} prefixLength={login.shortVault?.length} />
            </span>
          )}
        </span>
      ) : (
        login.duplicate && (
          <ChoiceHint item={login.shortId} vault={login.repeatedVault ? login.shortVault : undefined} />
        )
      )}
    </span>
  );
}

export function useLoginChoice(matches: Login[], initial?: string) {
  const list = useItemList(matches[0]?.deleted ? 4 : 5);
  const [choice, select] = useState(initial ?? (matches.length === 1 ? matches[0]!.id : ''));
  const last = useRef('');
  const focusReview = useCallback((node: HTMLDivElement | null) => {
    if (last.current) node?.focus();
  }, []);
  const selected = matches.find((login) => login.id === choice);
  const terms = list.query.split(/\s+/);
  const results = matches.filter((login) => {
    const words = [
      login.title,
      login.username,
      login.vault,
      login.path,
      login.readOnly ? 'read-only' : '',
      access.readers(login.audience.readers),
    ]
      .join(' ')
      .toLocaleLowerCase();
    return terms.every(
      (term) =>
        words.includes(term) || (term.length >= 8 && (login.item.startsWith(term) || login.vaultId.startsWith(term))),
    );
  });
  return {
    selected,
    focusReview,
    back: (busy: boolean) =>
      matches.length > 1 && (
        <Button variant="ghost" className="mr-auto" disabled={busy} onClick={() => select('')}>
          Back
        </Button>
      ),
    choices: (
      <section className="grid min-w-0 gap-2">
        {choice && <p role="alert">The login changed. Choose again.</p>}
        {list.input('Search logins', 'Account, vault, folder or ID')}
        {results.length ? (
          <>
            <ul className="grid min-w-0 divide-y">
              {list.slice(results).map((login) => (
                <li key={login.id} className="min-w-0">
                  <Button
                    variant="ghost"
                    className="h-auto w-full gap-3 rounded-lg px-2 py-2"
                    ref={(node) => {
                      if (node && login.id === last.current) {
                        last.current = '';
                        node.focus();
                      }
                    }}
                    onClick={() => {
                      last.current = login.id;
                      select(login.id);
                    }}
                  >
                    <Account login={login} />
                    <ChevronRight aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
            {list.controls(results.length)}
          </>
        ) : (
          <div className="grid justify-items-start gap-3 py-3">
            <p role="status">No matching login on this site.</p>
            <Button variant="outline" onClick={list.clear}>
              Clear search
            </Button>
          </div>
        )}
      </section>
    ),
  };
}

export function SiteLoginPicker({
  site,
  matches,
  initialChoice,
  busy,
  failed,
  close,
  password,
  edit,
  fill,
}: {
  site: string;
  matches: Login[];
  initialChoice?: string;
  busy: boolean;
  failed?: string;
  close: () => void;
  password?: (login: Login) => void;
  edit?: (login: Login, signal: AbortSignal) => void;
  fill?: (login: Login) => void;
}) {
  const client = useClient();
  const editing = useRef<AbortController | null>(null);
  useEffect(() => () => editing.current?.abort(), []);
  const { selected, focusReview, back, choices } = useLoginChoice(matches, initialChoice);
  return (
    <Prompt
      title={selected ? 'Review login' : 'Choose a login'}
      description={<bdi className="wrap-anywhere font-semibold text-foreground">{site}</bdi>}
      close={() => {
        editing.current?.abort();
        close();
      }}
    >
      {selected ? (
        <div className="grid gap-4">
          {fill && <ProfileIdentity state={client.snapshot()} />}
          <div tabIndex={-1} ref={focusReview} className="rounded-lg bg-muted p-3">
            <Account login={selected} review showId={selected.id === initialChoice} />
            {selected.readOnly && (
              <p className="mt-1 text-sm">
                {fill
                  ? 'Read-only · You can fill this login but cannot edit it here.'
                  : 'Read-only · You cannot edit this login.'}
              </p>
            )}
          </div>
          {selected.duplicate && (
            <p>These details match another login. Compare the references in Vault before continuing.</p>
          )}
          {!selected.readOnly && password && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={busy} onClick={() => password(selected)}>
                Update password
              </Button>
              {edit && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    editing.current = new AbortController();
                    edit(selected, editing.current.signal);
                  }}
                >
                  Edit login
                </Button>
              )}
            </div>
          )}
          {fill && password && !selected.readOnly && (
            <p className="text-sm text-muted-foreground">
              Sign-up rejected? Choose Update password to generate a replacement.
            </p>
          )}
          {fill ? (
            <p>The site can read both fields once filled. Review the form before you submit it.</p>
          ) : !edit ? (
            <p>The site request ended. Open Vault again from the site to edit this login.</p>
          ) : (
            !selected.readOnly && (
              <p>
                Opening this login discards your new draft. No fields will be copied. You can review your changes before
                saving.
              </p>
            )
          )}
          {failed === selected.id && (
            <p role="alert">Could not open this login. Try again or check your access in Vault.</p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {back(busy)}
            {!fill && edit && !selected.readOnly && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  editing.current = new AbortController();
                  edit(selected, editing.current.signal);
                }}
              >
                Discard draft and edit
              </Button>
            )}
            {!busy && <CancelPrompt />}
            {fill && (
              <Button disabled={busy} onClick={() => fill(selected)}>
                Fill login
              </Button>
            )}
          </div>
        </div>
      ) : (
        choices
      )}
    </Prompt>
  );
}
