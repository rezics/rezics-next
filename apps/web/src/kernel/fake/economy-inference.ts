import type { WalletViewData } from '../../economy/native';

type Page = Extract<WalletViewData['usage'], { kind: 'ready' }>['value'];
type Entry = NonNullable<WalletViewData['statement']>['entries'][number];

export function inferenceFixture(asset: NonNullable<WalletViewData['balance']>['asset']) {
  const usage: Page['entries'] = [];
  const statement: Entry[] = [];
  const start = Date.UTC(2026, 10, 22, 7);
  const record = (kind: Entry['kind'], at: number, postedDelta: string, heldDelta: string) => {
    const position = String(statement.length + 1);
    statement.unshift({
      position,
      kind,
      postedDelta,
      heldDelta,
      recordedAt: new Date(at).toISOString(),
      operationId: `fixture-${kind}-${position}`,
    });
  };
  record('issue', start, '10000', '0');
  // One request still under review lies just beyond Wallet's first page.
  for (let index = 1; index <= 13; index++) {
    const status = index === 1 ? 'uncertain' : index === 12 ? 'released' : index === 13 ? 'reserved' : 'captured';
    const at = start + index * 120_000;
    const captured = status === 'captured';
    usage.unshift({
      quoteId: `80000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      purpose:
        index === 9
          ? 'list_order'
          : index === 10
            ? 'book_shortlist'
            : index % 3 === 0
              ? 'book_preview'
              : index % 3 === 1
                ? 'book_plan'
                : 'feed_tuning',
      model: 'demo-reader',
      assetId: asset.id,
      scale: asset.scale,
      priceVersion: 'demo-1',
      inputPerMillion: '10000',
      outputPerMillion: '30000',
      maxInputTokens: 4000,
      maxOutputTokens: 2000,
      maximum: '100',
      expiresAt: new Date(at + 60_000).toISOString(),
      reservedAt: new Date(at).toISOString(),
      status,
      cost: captured ? '35' : status === 'released' ? '0' : null,
      inputTokens: captured ? 1250 : null,
      outputTokens: captured ? 750 : null,
    });
    record('reserve', at, '0', '100');
    if (captured) record('capture', at + 3000, '-35', '-100');
    if (status === 'released') record('release', at + 1000, '0', '-100');
  }
  const directory = [{ asset, posted: '9650', held: '200', available: '9450', restricted: '0', pending: '0' }];
  return { directory, statement, usage };
}
