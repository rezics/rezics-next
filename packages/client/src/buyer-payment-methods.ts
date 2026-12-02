type Method =
  | { id: string; state: 'ready'; brand: string; last4: string; expiryMonth: number; expiryYear: number }
  | { id: string; state: 'removing'; brand: null; last4: null; expiryMonth: null; expiryYear: null };

type List = {
  methods: Method[];
  setup: { id: string; state: 'pending' | 'recovery_required' } | null;
};

type Setup = {
  id: string;
  state: 'pending' | 'succeeded' | 'canceled' | 'recovery_required';
  clientSecret: string | null;
  publishableKey: string | null;
};

type Removal = { id: string; state: 'removed' };

type Route<Result, Body = unknown, Params = {}, Headers = unknown> = {
  body: Body;
  params: Params;
  query: unknown;
  headers: Headers;
  response: {
    200: Result;
    400: unknown;
    401: unknown;
    403: unknown;
    404: unknown;
    409: unknown;
    422: unknown;
    503: unknown;
  };
  error: never;
};

/** Preserve the mounted wire contract until the next managed Kernel client emission. */
export type BuyerPaymentMethodRoutes = {
  get: Route<List>;
  setups: {
    post: Route<Setup, { onSessionReuse: true }, {}, { 'idempotency-key': string; authorization?: string }>;
    ':id': {
      resume: { post: Route<Setup, Record<string, never>, { id: string }> };
      confirm: { post: Route<Setup, Record<string, never>, { id: string }> };
    };
  };
  ':id': { delete: Route<Removal, unknown, { id: string }> };
};
