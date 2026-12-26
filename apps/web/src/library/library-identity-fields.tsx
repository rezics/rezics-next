import { useEffect, useState, type ReactNode } from 'react';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { AccountChoiceLabel, AccountPicker, type AccountChoice } from '../accounts/account-picker';
import { findAccountChoice } from '../accounts/account-choice';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { CopyEditionPicker } from './copy-edition-picker';
import { useCatalogueTarget } from './personal-list-import/catalogue-target';

function Clear({ onClick }: { onClick: () => void }) {
  return (
    <Button className="ui-control justify-self-start" type="button" variant="outline" onClick={onClick}>
      {m.collection_workbench_clear_selection()}
    </Button>
  );
}

export function PublicAccountName({ id }: { id: string }) {
  return usePublicAccountName(id);
}

export function usePublicAccountName(id: string | undefined) {
  const [account, setAccount] = useState<AccountChoice | null>(null);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void findAccountChoice({ data: { viewer: null, input: id }, signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setAccount(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAccount(null);
      });
    return () => controller.abort();
  }, [id]);
  if (!id) return null;
  return account?.id === id ? <AccountChoiceLabel account={account} /> : <ResourceIdentifier value={id} />;
}

/** Applied filters survive edits to adjacent fields even if a public preview is missing. */
export function CuratorFilter({
  label,
  current,
  children,
}: {
  label: string;
  current: string | undefined;
  children: ReactNode;
}) {
  const [retained, keep] = useState(current);
  if (!retained) return <AccountPicker name="curator" label={label} viewer={null} required={false} />;
  return (
    <div role="group" aria-label={label} className="grid min-w-0 gap-2 text-sm">
      <span className="font-medium">{label}</span>
      <input type="hidden" name="curator" value={retained} />
      {children}
      <Clear onClick={() => keep(undefined)} />
    </div>
  );
}

export function CatalogueName({ id }: { id: string }) {
  const { root, record } = useCatalogueTarget(id);
  return (
    <div ref={root} className="min-w-0 wrap-anywhere">
      {record?.title || <ResourceIdentifier value={id} />}
    </div>
  );
}

export function CatalogueField({
  label,
  name,
  current,
  required,
}: {
  label: string;
  name: string;
  current?: string | undefined;
  required?: boolean;
}) {
  const [retained, keep] = useState(current);
  const [choice, choose] = useState<EntityPickerSubject | null>(null);
  const value = retained ?? choice?.id;
  return (
    <div role="group" aria-label={label} className="grid min-w-0 gap-2 text-sm">
      <span className="font-medium">{label}</span>
      {value ? (
        <>
          <input type="hidden" name={name} value={value} />
          {choice ? (
            <span className="wrap-anywhere">
              {[choice.title, choice.typeLabel, choice.year].filter(Boolean).join(' · ')}
            </span>
          ) : (
            <CatalogueName id={value} />
          )}
          <Clear
            onClick={() => {
              keep(undefined);
              choose(null);
            }}
          />
        </>
      ) : (
        <CopyEditionPicker
          label={label}
          disabled={false}
          value={null}
          onChange={choose}
          required={required}
          mustChoose
        />
      )}
    </div>
  );
}
