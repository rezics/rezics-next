export type AccountActor = { kind: 'account'; accountId: string; clientId: string; scopes: readonly string[]; requestedBy: string | null; authnEpoch: number; };
