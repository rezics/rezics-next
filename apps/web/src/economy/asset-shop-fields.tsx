import type { AccountPickerProps } from '../accounts/picker-contract';
import type { AccountIdentity as AccountChoice } from '../accounts/reference';
import { Button } from '@rezics/ui/shadcn/button';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState, type ComponentType } from 'react';
import { ResourceIdentifier } from '../resource-identifier';
import { economyAmountInput } from './amount';
import { m } from '../paraglide/messages.js';

export type ShopCreatorPicker = { AccountPicker: ComponentType<AccountPickerProps> };

type Creator = { accountId: string; shareBps: number };
export function ShopCreatorFields({
  subject,
  AccountPicker,
  initial,
  locale,
}: ShopCreatorPicker & { subject: string; initial?: Creator[] | undefined; locale: string }) {
  const [rows, setRows] = useState<{ key: string; account: AccountChoice | null; saved?: Creator }[]>(
    () => initial?.slice(1).map((saved) => ({ key: saved.accountId, account: null, saved })) ?? [],
  );
  const prefix = useId();
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{m.economy_shop_shares()}</legend>
      <div className="flex flex-wrap items-center gap-3">
        <FieldLabel className="flex-1" htmlFor={prefix}>
          {m.messaging_chat_self()}
        </FieldLabel>
        <Input
          name="share"
          id={prefix}
          required
          className="w-24"
          inputMode="decimal"
          defaultValue={economyAmountInput(locale, String(initial?.[0]?.shareBps ?? 10000), 2)}
        />{' '}
        %
      </div>
      {rows.map(({ key, account, saved }, index) => (
        <div key={key} className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 basis-full">
            {saved ? (
              <>
                <ResourceIdentifier locale={locale} value={saved.accountId} label={m.economy_shop_collaborator()} />
                <input type="hidden" name="creator" value={saved.accountId} />
                <input type="hidden" name="creatorHandle" value="" />
              </>
            ) : (
              <AccountPicker
                name="creator"
                label={m.economy_shop_collaborator() + ' ' + (index + 1)}
                viewer={subject}
                exclude={[
                  subject,
                  ...rows.flatMap((row) =>
                    row.saved ? [row.saved.accountId] : row.key !== key && row.account ? [row.account.id] : [],
                  ),
                ]}
                onChange={(next) =>
                  setRows((current) => current.map((row) => (row.key === key ? { ...row, account: next } : row)))
                }
              />
            )}
            {account && <input type="hidden" name="creatorHandle" value={account.handle ?? ''} />}
          </div>
          <FieldLabel className="sr-only" htmlFor={prefix + 'share' + key}>
            {m.economy_shop_creator_share()} {index + 1} (%)
          </FieldLabel>
          <Input
            defaultValue={saved ? economyAmountInput(locale, String(saved.shareBps), 2) : undefined}
            name="share"
            id={prefix + 'share' + key}
            className="w-24"
            inputMode="decimal"
            required
          />{' '}
          %
          <Button
            type="button"
            className="ui-control-sm"
            size="sm"
            variant="ghost"
            onClick={() => setRows(rows.filter((row) => row.key !== key))}
          >
            {m.relation_remove()}
            <span className="sr-only"> {index + 1}</span>
          </Button>
        </div>
      ))}
      {rows.length < 7 && (
        <Button
          type="button"
          className="ui-control-sm"
          size="sm"
          variant="outline"
          onClick={() => setRows([...rows, { key: crypto.randomUUID(), account: null }])}
        >
          {m.economy_shop_add_creator()}
        </Button>
      )}
    </fieldset>
  );
}
