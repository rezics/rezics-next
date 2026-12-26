import { identifierPreview } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { walletStatementEntryHref } from './address';
import { EconomyLink } from './frame';

/** Give a tied receipt and its link the same cue, keeping navigation separate from copying. */
export function WalletReceiptLink({
  locale,
  asset,
  transaction,
  peers,
  label,
}: {
  locale: string;
  asset: string;
  transaction: string;
  label: string;
  peers?: readonly string[] | undefined;
}) {
  const preview = peers && peers.length > 1 ? identifierPreview(transaction, peers) : undefined;
  const link = (
    <EconomyLink href={walletStatementEntryHref(locale, asset, transaction)} preview={preview}>
      {label}
      {preview && <span className="sr-only"> · {preview.text}</span>}
    </EconomyLink>
  );
  if (!preview) return link;
  return (
    <span className="inline-flex max-w-full flex-wrap items-baseline gap-x-2">
      {link}
      <ResourceIdentifier value={transaction} preview={preview} label={label} locale={locale} />
    </span>
  );
}
