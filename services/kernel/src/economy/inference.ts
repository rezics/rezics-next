export type InferencePurpose = 'book_plan' | 'book_shortlist' | 'book_preview' | 'feed_tuning' | 'list_order';

export type InferenceLimits = Readonly<{ model: string; maxInputTokens: number; maxOutputTokens: number }>;
export type InferencePrice = Readonly<{
  assetId: string;
  priceVersion: string;
  inputPerMillion: string;
  outputPerMillion: string;
}>;

export type InferencePolicy = InferenceLimits &
  InferencePrice &
  Readonly<{
    recipientId: string;
    dailyLimit: string;
    quoteSeconds: number;
    reviewSeconds: number;
  }>;

export type InferenceQuote = InferenceLimits &
  InferencePrice &
  Readonly<{
    purpose: InferencePurpose;
    quoteId: string;
    scale: number;
    maximum: string;
    expiresAt: string;
  }>;

export type InferenceReceipt = InferenceQuote &
  Readonly<{
    reservedAt: string;
    status: 'reserved' | 'uncertain' | 'captured' | 'released';
    inputTokens: number | null;
    outputTokens: number | null;
    cost: string | null;
  }>;

export type InferenceOutcome =
  | Readonly<{ kind: 'verified'; inputTokens: number; outputTokens: number }>
  | Readonly<{ kind: 'failed' }>
  | Readonly<{ kind: 'uncertain' }>;

export type InferencePage = { entries: InferenceReceipt[]; next: string | null };
export type InferencePageRequest = Readonly<{ after?: string; limit: number }>;
type Owner = Readonly<{ accountId: string; deadline: number }>;
type Task = Readonly<{ requestHash: string; authnEpoch: number }>;

export interface InferenceMeter extends InferenceLimits {
  quote(input: Owner & Task & InferenceLimits & { purpose: InferencePurpose }): Promise<InferenceQuote>;
  /** Dispatch at most once, only after the first reservation commit was acknowledged. */
  reserve(
    input: Owner &
      Task & {
        quoteId: string;
        authorizedMaximum: string;
        idempotencyKey: string;
      },
  ): Promise<{ dispatch: boolean; receipt: InferenceReceipt }>;
  /** Trusted provider adapter only. A timeout is uncertain until independently verified. */
  settle(input: Owner & { quoteId: string; outcome: InferenceOutcome }): Promise<InferenceReceipt>;
  /** Recheck the original reader after settlement, without storing or receiving model text. */
  canReturnAnswer(input: Owner & { authnEpoch: number }): Promise<boolean>;
  history(input: Owner & InferencePageRequest): Promise<InferencePage>;
}
