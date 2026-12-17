import { SHOP_FILE_BYTES, type ShopProposal } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, type ComponentProps } from 'react';
import * as v from 'valibot';
import { localFileDigest } from '../features/catalogue/local-file-digest';
import { m } from '../paraglide/messages.js';
import { formatEconomyAmount } from './amount';
import { shopProposal } from './asset-shop';
import { kinds, Terms } from './asset-shop-offers';
import type { Progress } from './asset-shop-upload';

export type Draft = {
  submissionId: string;
  proposal: v.InferOutput<typeof shopProposal>;
  selected: File[];
  assetId: string;
  feeBps: number;
};

export async function prepareProposal(
  form: FormData,
  subject: string,
  signal: AbortSignal,
  progress: Progress,
): Promise<Pick<Draft, 'selected' | 'proposal' | 'submissionId'>> {
  const selected = form.getAll('files').filter((item): item is File => typeof item !== 'string' && !!item.name);
  const value = (name: string) => String(form.get(name) ?? '').trim();
  const creators = value('creators')
    .split(/\r?\n/)
    .map((line) => {
      const [accountId, share, ...extra] = line.trim().split(/\s+/);
      if (!share || extra.length || !/^[0-9]{1,5}$/.test(share)) throw new Error('Invalid share');
      return { accountId, shareBps: Number(share) };
    });
  if (
    creators[0]?.accountId !== subject ||
    !selected.length ||
    selected.length > 8 ||
    selected.some((file) => !file.size || file.size > SHOP_FILE_BYTES) ||
    selected.reduce((total, file) => total + file.size, 0) > 4 * 1024 ** 3
  )
    throw new Error('Check creator and file limits');
  const files = [];
  for (const file of selected) {
    const digest = await localFileDigest(file, signal, (fraction) => progress(file.name, fraction, false));
    files.push({ name: file.name, ...digest });
  }
  const proposal = v.parse(shopProposal, {
    id: value('id'),
    title: value('title'),
    kind: value('kind'),
    price: value('price'),
    version: value('version'),
    productId: value('productId'),
    targetId: value('targetId'),
    requires: value('requires')
      .split(/[,\s]+/)
      .filter(Boolean),
    creators,
    active: false,
    files,
    license: {
      name: value('license'),
      terms: value('terms'),
      seats: Number(value('seats')),
      commercial: form.has('commercial'),
      modify: form.has('modify'),
      redistribute: form.has('redistribute'),
      attribution: form.has('attribution'),
      training: form.has('training'),
    },
  });
  return { submissionId: crypto.randomUUID(), proposal, selected };
}

type Details = { proposal: ShopProposal; assetId: string; feeBps: number };

export function SaleTerms({ value, locale, accepted = [] }: { value: Details; locale: string; accepted?: string[] }) {
  const { proposal, assetId, feeBps } = value;
  const percentage = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 });
  return (
    <div className="space-y-3 text-sm">
      <h4 className="font-semibold">
        {proposal.title} ·{' '}
        {m.economy_amount_and_asset({ asset: assetId, amount: formatEconomyAmount(locale, proposal.price) })}
      </h4>
      <Terms offer={proposal} locale={locale} />
      <p>{m.economy_shop_fee({ rate: percentage.format(feeBps / 10000) })}</p>
      <ul>
        {proposal.creators.map((creator) => (
          <li key={creator.accountId} className="flex flex-wrap items-baseline gap-x-3">
            <code>{creator.accountId}</code>
            <span>{percentage.format(creator.shareBps / 10000)}</span>
            {accepted.includes(creator.accountId) && <span>{m.relation_accepted()}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProposalForm({ subject, review }: { subject: string; review: (form: FormData) => void }) {
  const prefix = useId();
  function input(name: string, label: string, props: ComponentProps<typeof Input> = {}) {
    return (
      <div className="min-w-0 space-y-1">
        <FieldLabel htmlFor={prefix + name}>{label}</FieldLabel>
        <Input name={name} id={prefix + name} required maxLength={144} {...props} />
      </div>
    );
  }
  const permissions = {
    commercial: m.economy_shop_commercial(),
    modify: m.economy_shop_modify(),
    redistribute: m.economy_shop_redistribute(),
    attribution: m.economy_shop_attribution(),
    training: m.economy_shop_training(),
  };
  return (
    <form
      className="space-y-3"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        review(new FormData(event.currentTarget));
      }}
    >
      <div className="grid gap-3 @2xl:grid-cols-2">
        {input('title', m.collection_review_title())}
        {input('id', m.creator_offers_offer_id(), {
          maxLength: 64,
          placeholder: 'quay-lights-1.0',
          pattern: '[a-z0-9][a-z0-9._\\-]{0,63}',
        })}
        {input('productId', m.economy_shop_product(), { maxLength: 36 })}
        {input('targetId', m.economy_shop_target(), { maxLength: 36 })}
        {input('version', m.definition_publication_version())}
        <div className="space-y-1">
          <FieldLabel htmlFor={prefix + 'kind'}>{m.home_kind_label()}</FieldLabel>
          <NativeSelect id={prefix + 'kind'} name="kind">
            {Object.entries(kinds).map(([key, label]) => (
              <NativeSelectOption key={key} value={key}>
                {label()}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {input('price', m.economy_listing_price(), {
          inputMode: 'numeric',
          pattern: '[1-9][0-9]{0,14}',
          maxLength: 15,
        })}
        {input('requires', m.economy_shop_prerequisites(), { required: false, maxLength: 520 })}
        {input('license', m.creator_licence())}
        {input('seats', m.economy_shop_seats(), { type: 'number', defaultValue: '1', min: 1, max: 10000 })}
      </div>
      <FieldLabel htmlFor={prefix + 'terms'}>{m.economy_shop_license_text()}</FieldLabel>
      <Textarea name="terms" id={prefix + 'terms'} required maxLength={2048} />
      <div className="flex flex-wrap gap-4">
        {Object.entries(permissions).map(([name, label]) => (
          <FieldLabel key={name} htmlFor={prefix + name}>
            <Checkbox name={name} id={prefix + name} />
            {label}
          </FieldLabel>
        ))}
      </div>
      <FieldLabel htmlFor={prefix + 'creators'}>{m.economy_shop_shares()}</FieldLabel>
      <Textarea
        name="creators"
        id={prefix + 'creators'}
        required
        maxLength={400}
        spellCheck={false}
        defaultValue={subject + ' 10000'}
      />
      <FieldLabel htmlFor={prefix + 'files'}>{m.economy_shop_pins()}</FieldLabel>
      <Input type="file" id={prefix + 'files'} name="files" multiple required />
      <Button size="sm" type="submit" className="ui-control-sm">
        {m.authored_review_step()}
      </Button>
    </form>
  );
}
