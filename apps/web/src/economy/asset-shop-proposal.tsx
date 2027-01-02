import { SHOP_FILE_BYTES, type ShopProposal } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, type ComponentProps } from 'react';
import * as v from 'valibot';
import { localFileDigest } from '../features/catalogue/local-file-digest';
import { m } from '../paraglide/messages.js';
import { formatEconomyAmount, parseEconomyAmount, assetAmount, economyAmountInput } from './amount';
import { isShopSubject } from './address';
import { ResourceIdentifier } from '../resource-identifier';
import { SubjectField } from '../subject/choice-field';
import { ShopCreatorFields, type ShopCreatorPicker } from './asset-shop-fields';
import { shopProposal } from './asset-shop';
import { kinds, Terms } from './asset-shop-offers';
import type { Progress } from './asset-shop-upload';

export type Draft = {
  submissionId: string;
  proposal: v.InferOutput<typeof shopProposal>;
  selected: File[];
  assetId: string;
  scale: number;
  labels: Record<string, string>;
  creatorHandles: Record<string, string>;
  feeBps: number;
};

export async function prepareProposal(
  form: FormData,
  subject: string,
  locale: string,
  scale: number,
  signal: AbortSignal,
  progress: Progress,
): Promise<Pick<Draft, 'selected' | 'proposal' | 'submissionId' | 'labels' | 'creatorHandles'>> {
  const selected = form.getAll('files').filter((item): item is File => typeof item !== 'string' && !!item.name);
  const value = (name: string) => String(form.get(name) ?? '').trim();
  const price = parseEconomyAmount(locale, value('price'), scale);
  if (!price || price.length > 15) throw new Error('Check the price');
  const shares = form.getAll('share');
  const accounts = [subject, ...form.getAll('creator').map(String)];
  const handles = ['', ...form.getAll('creatorHandle').map(String)];
  const creatorHandles: Record<string, string> = {};
  if (accounts.length > 8 || accounts.length !== shares.length || accounts.length !== handles.length)
    throw new Error('Check the number of creators');
  const labels: Record<string, string> = {};
  for (const field of ['productId', 'targetId']) {
    const label = value(field + 'Label');
    const id = value(field);
    if (!isShopSubject(id)) throw new Error('Select a catalogue entry');
    if (label) labels[id] = label;
  }
  const creators = accounts.map((accountId, index) => {
    const units = parseEconomyAmount(locale, String(shares[index]), 2);
    if (!isShopSubject(accountId) || !units || BigInt(units) > 10000n) throw new Error('Check creator share');
    const handle = handles[index];
    if (handle) creatorHandles[accountId] = handle;
    return { accountId, shareBps: Number(units) };
  });
  signal.throwIfAborted();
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
    price,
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
  return { submissionId: crypto.randomUUID(), proposal, selected, labels, creatorHandles };
}

type Details = {
  proposal: ShopProposal;
  assetId: string;
  feeBps: number;
  labels?: Record<string, string>;
  creatorHandles?: Record<string, string>;
};

export function SaleTerms({
  value,
  locale,
  accepted = [],
  subject,
  scale,
}: {
  value: Details;
  locale: string;
  accepted?: string[];
  subject: string;
  scale: number | undefined;
}) {
  const { proposal, assetId, feeBps } = value;
  const peers = proposal.creators.map((creator) => creator.accountId);
  const percentage = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 });
  return (
    <div className="space-y-3 text-sm">
      <h4 className="font-semibold">
        {proposal.title} ·{' '}
        {scale === undefined
          ? m.economy_amount_and_asset({ asset: assetId, amount: formatEconomyAmount(locale, proposal.price) })
          : assetAmount(locale, { assetId, scale }, proposal.price)}
      </h4>
      <Terms offer={proposal} locale={locale} labels={value.labels} />
      <p>{m.economy_shop_fee({ rate: percentage.format(feeBps / 10000) })}</p>
      <ul>
        {proposal.creators.map((creator) => (
          <li key={creator.accountId} className="flex flex-wrap items-baseline gap-x-3">
            {creator.accountId === subject ? (
              m.messaging_chat_self()
            ) : (
              <>
                {value.creatorHandles?.[creator.accountId] && (
                  <bdi dir="ltr">@{value.creatorHandles[creator.accountId]}</bdi>
                )}
                <ResourceIdentifier
                  value={creator.accountId}
                  locale={locale}
                  peers={peers}
                  label={m.economy_shop_collaborator()}
                />
              </>
            )}
            <span>{percentage.format(creator.shareBps / 10000)}</span>
            {accepted.includes(creator.accountId) && <span>{m.relation_accepted()}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProposalForm({
  initial,
  AccountPicker,
  subject,
  locale,
  currency,
  review,
}: ShopCreatorPicker & {
  initial?: ShopProposal | undefined;
  locale: string;
  subject: string;
  currency: { assetId: string; scale: number };
  review: (form: FormData) => void;
}) {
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
        {input('title', m.collection_review_title(), { defaultValue: initial?.title })}
        {input('id', m.economy_shop_code_name(), {
          maxLength: 64,
          placeholder: 'quay-lights-1.0',
          defaultValue: initial?.id,
          pattern: '[a-z0-9][a-z0-9._\\-]{0,63}',
        })}
        <SubjectField
          {...(initial ? { initial: { id: initial.productId, label: initial.productId } } : {})}
          name="productId"
          labelName="productIdLabel"
          label={m.economy_shop_product()}
        />
        <SubjectField
          {...(initial ? { initial: { id: initial.targetId, label: initial.targetId } } : {})}
          name="targetId"
          labelName="targetIdLabel"
          label={m.economy_shop_target()}
        />
        {input('version', m.definition_publication_version(), { defaultValue: initial?.version })}
        <ChoiceField
          label={m.home_kind_label()}
          name="kind"
          defaultValue={initial?.kind}
          items={Object.entries(kinds).map(([value, label]) => ({ value, label: label() }))}
        />
        {input('price', m.economy_asking_price({ asset: currency.assetId }), {
          defaultValue: initial ? economyAmountInput(locale, initial.price, currency.scale) : undefined,
          inputMode: currency.scale ? 'decimal' : 'numeric',
          placeholder: economyAmountInput(locale, '1', currency.scale),
        })}
        {input('requires', m.economy_shop_prerequisites(), {
          required: false,
          maxLength: 520,
          defaultValue: initial?.requires.join(', '),
        })}
        {input('license', m.creator_licence(), { defaultValue: initial?.license.name })}
        {input('seats', m.economy_shop_seats(), {
          type: 'number',
          defaultValue: initial?.license.seats ?? '1',
          min: 1,
          max: 10000,
        })}
      </div>
      <FieldLabel htmlFor={prefix + 'terms'}>{m.economy_shop_license_text()}</FieldLabel>
      <Textarea defaultValue={initial?.license.terms} name="terms" id={prefix + 'terms'} required maxLength={2048} />
      <div className="flex flex-wrap gap-4">
        {Object.entries(permissions).map(([name, label]) => (
          <FieldLabel key={name} htmlFor={prefix + name}>
            <Checkbox
              defaultChecked={Boolean(initial?.license[name as keyof typeof permissions])}
              name={name}
              id={prefix + name}
            />
            {label}
          </FieldLabel>
        ))}
      </div>
      <ShopCreatorFields initial={initial?.creators} locale={locale} subject={subject} AccountPicker={AccountPicker} />
      <FieldLabel htmlFor={prefix + 'files'}>{m.economy_shop_pins()}</FieldLabel>
      <Input type="file" id={prefix + 'files'} name="files" multiple required />
      <Button size="sm" type="submit" className="ui-control-sm">
        {m.authored_review_step()}
      </Button>
    </form>
  );
}
