import type { EconomyFailure, WalletTransferReceipt } from './contract.ts';

export type AssetSaleLedgerConfig = Readonly<{
  mode: 'test';
  node: string;
  bookId: string;
  assetId: string;
  escrowAccountId: string;
  feeAccountId: string;
}>;

export type AssetSaleOrder = Readonly<{
  orderId: string;
  buyerId: string;
  grossUnits: string;
  refundedUnits: string;
  feeBps: number;
  creators: readonly Readonly<{ accountId: string; shareBps: number }>[];
}>;

export class AssetSaleLedgerError extends Error {
  constructor(readonly kind: 'denied' | EconomyFailure) {
    super(kind);
  }
}

type CreatorUnits = Readonly<{ accountId: string; units: string }>;

/** The caller keeps its order and every posting on the same transaction. */
export type AssetSaleLedger<Transaction> = Omit<AssetSaleLedgerConfig, 'mode'> &
  Readonly<{
    calculateAssetSettlement(order: AssetSaleOrder): { feeUnits: string; creators: readonly CreatorUnits[] };
    charge(tx: Transaction, order: AssetSaleOrder): Promise<WalletTransferReceipt>;
    refund(
      tx: Transaction,
      order: AssetSaleOrder,
      refund: Readonly<{ refundId: string; units: string }>,
    ): Promise<WalletTransferReceipt>;
    settle(
      tx: Transaction,
      order: AssetSaleOrder,
    ): Promise<{
      feeUnits: string;
      feeReceipt: WalletTransferReceipt | null;
      creators: readonly (CreatorUnits & { receipt: WalletTransferReceipt | null })[];
    }>;
  }>;
