import { createVideoClient, VideoClientError } from '@rezics/client/video';

// Keep the Web origin and the selected account in trusted host configuration.
const { REZICS_WEB_ORIGIN: origin, REZICS_ACCOUNT_ID: expected, REZICS_ACCESS_TOKEN: token } = process.env;
const [id] = process.argv.slice(2);
if (!origin || !expected || !token || !id)
  throw new Error('Configure the Web origin, account and access token, then pass one submission ID.');

try {
  const client = createVideoClient({ origin, token: () => token });
  const signal = AbortSignal.timeout(30_000);
  const account = await client.capabilities({}, { signal });
  if (account.accountId !== expected) throw new Error('Unexpected account');
  const row = await client.read({ id }, { signal });
  if (row.id !== id) throw new Error('Unexpected submission');
  const { revision, state, review, reservedParts, confirmedParts, verifiedParts } = row;
  console.log(JSON.stringify({ id, revision, state, review, reservedParts, confirmedParts, verifiedParts }));
} catch (error) {
  const failure =
    error instanceof VideoClientError
      ? { code: error.code, status: error.status, retryAfter: error.retryAfter }
      : { code: 'status_unavailable' };
  console.error(JSON.stringify(failure));
  process.exitCode = 1;
}
