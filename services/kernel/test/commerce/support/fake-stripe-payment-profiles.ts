// Isolated Stripe API fixture for the buyer settings rail. No Checkout, charging, or real card inputs.
type Customer = {
  id: string;
  object: 'customer';
  livemode: false;
  metadata: Record<string, string>;
};
type DeletedCustomer = { id: string; object: 'customer'; deleted: true };
type SetupIntent = {
  id: string;
  object: 'setup_intent';
  livemode: false;
  customer: string;
  usage: 'on_session';
  payment_method_types: ['card'];
  status: 'requires_payment_method' | 'succeeded' | 'canceled';
  client_secret: string;
  metadata: Record<string, string>;
  payment_method: string | null;
};
type PaymentMethod = {
  id: string;
  object: 'payment_method';
  livemode: false;
  customer: string | null;
  type: 'card';
  card: { brand: string; last4: string; exp_month: number; exp_year: number };
};
type Write = 'customer' | 'setup' | 'detach' | 'delete';

export function startFakeStripePaymentProfiles() {
  const customers = new Map<string, Customer | DeletedCustomer>();
  const setups = new Map<string, SetupIntent>();
  const methods = new Map<string, PaymentMethod>();
  const requests: { method: string; path: string; key: string | null; params: URLSearchParams }[] = [];
  const replays = new Map<string, { fingerprint: string; bytes: string }>();
  const lose = new Set<Write>();
  let sequence = 0;
  const nextId = (prefix: string) => `${prefix}_${++sequence}`;
  const jsonHeaders = { 'content-type': 'application/json' };
  const error = (status: number, message: string) =>
    Response.json({ error: { type: 'invalid_request_error', message } }, { status });

  function lost(kind: Write, bytes: string) {
    return new Response(lose.delete(kind) ? '{' : bytes, { headers: jsonHeaders });
  }

  function write(kind: Write, path: string, key: string | null, params: URLSearchParams, effect: () => unknown) {
    if (!key) return error(400, 'Missing idempotency key');
    const fingerprint = `${path}?${params.toString()}`;
    const replay = replays.get(key);
    if (replay) {
      return replay.fingerprint === fingerprint
        ? new Response(replay.bytes, { headers: jsonHeaders })
        : error(409, 'Changed retry operands');
    }
    const bytes = JSON.stringify(effect());
    replays.set(key, { fingerprint, bytes });
    return lost(kind, bytes);
  }

  function metadata(params: URLSearchParams) {
    return Object.fromEntries(
      [...params].flatMap(([key, value]) => {
        const entry = /^metadata\[([a-z_]+)\]$/.exec(key)?.[1];
        return entry ? [[entry, value]] : [];
      }),
    );
  }

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const { pathname: path } = url;
      const { method } = request;
      const params = method === 'POST' ? new URLSearchParams(await request.text()) : url.searchParams;
      const key = request.headers.get('idempotency-key');
      requests.push({ method, path, key, params });

      if (method === 'POST' && path === '/v1/customers') {
        return write('customer', path, key, params, () => {
          const id = nextId('cus');
          const customer = { id, object: 'customer', livemode: false, metadata: metadata(params) } as const;
          customers.set(id, customer);
          return customer;
        });
      }
      if (method === 'GET' && path === '/v1/customers/search') {
        const query = params.get('query');
        const terms = query?.split(' AND ').map((term) => /^metadata\['([a-z_]+)'\]:'([a-zA-Z0-9_-]+)'$/.exec(term));
        if (terms?.length !== 2 || terms.some((match) => !match) || params.get('limit') !== '2')
          return error(400, 'Invalid Customer search');
        const found = [...customers.values()].filter(
          (customer): customer is Customer =>
            !('deleted' in customer) && terms.every((match) => customer.metadata[match![1]!] === match![2]),
        );
        return Response.json({
          object: 'search_result',
          data: found.slice(0, 2),
          has_more: found.length > 2,
          next_page: found.length > 2 ? 'more' : null,
          url: path,
        });
      }
      const customer = customers.get(path.match(/^\/v1\/customers\/([^/]+)$/)?.[1] ?? '');
      if (customer && method === 'GET') return Response.json(customer);
      if (customer && method === 'DELETE') {
        const id = customer.id;
        const deleted = { id, object: 'customer', deleted: true } as const;
        customers.set(id, deleted);
        return lost('delete', JSON.stringify(deleted));
      }
      if (method === 'POST' && path === '/v1/setup_intents') {
        const customerId = params.get('customer') ?? '';
        const owner = customers.get(customerId);
        if (
          !owner ||
          'deleted' in owner ||
          params.get('usage') !== 'on_session' ||
          params.get('payment_method_types[0]') !== 'card' ||
          params.has('payment_method_types[1]') ||
          params.has('automatic_payment_methods[enabled]')
        )
          return error(400, 'Invalid SetupIntent parameters');

        return write('setup', path, key, params, () => {
          const id = nextId('seti');
          const setup: SetupIntent = {
            id,
            object: 'setup_intent',
            livemode: false,
            customer: customerId,
            usage: 'on_session',
            payment_method_types: ['card'],
            client_secret: `${id}_secret_local`,
            status: 'requires_payment_method',
            metadata: metadata(params),
            payment_method: null,
          };
          setups.set(id, setup);
          return setup;
        });
      }
      const setup = setups.get(path.match(/^\/v1\/setup_intents\/([^/]+)$/)?.[1] ?? '');
      if (setup && method === 'GET') return Response.json(setup);
      const [, methodId, detach] = path.match(/^\/v1\/payment_methods\/([^/]+)(\/detach)?$/) ?? [];
      const paymentMethod = methodId && methods.get(methodId);
      if (paymentMethod && method === 'GET' && !detach) return Response.json(paymentMethod);
      if (paymentMethod && method === 'POST' && detach) {
        return write('detach', path, key, params, () => {
          paymentMethod.customer = null;
          return paymentMethod;
        });
      }
      return error(404, 'Unknown Stripe payment profile fixture endpoint');
    },
  });

  return {
    port: server.port!,
    requests,
    customers,
    setups,
    methods,
    loseNext(write: Write) {
      lose.add(write);
    },
    succeedSetup(id: string) {
      const setup = setups.get(id);
      if (!setup || setup.status !== 'requires_payment_method') throw new Error('Setup cannot be confirmed');
      const paymentMethodId = nextId('pm');
      setup.status = 'succeeded';
      setup.payment_method = paymentMethodId;
      methods.set(paymentMethodId, {
        id: paymentMethodId,
        object: 'payment_method',
        livemode: false,
        customer: setup.customer,
        type: 'card',
        card: { brand: 'visa', last4: '4242', exp_month: 12, exp_year: 2040 },
      });
      return paymentMethodId;
    },
    stop() {
      void server.stop(true);
    },
  };
}
