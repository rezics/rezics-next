import { writeFile } from 'node:fs/promises';
import { AgentError, manualAgentToken, rezicsAgent, type OpeningPreview } from '@rezics/client/agent';
import { errorData, terminalText } from './stdio.ts';

// Run in the person's private terminal, outside the model's tools. This process can only read Kernel.
async function review() {
  const { REZICS_ORIGIN: origin, REZICS_ACCOUNT_ID: accountId, REZICS_ACCESS_TOKEN: token } = process.env;
  const [source, destination] = process.argv.slice(2);
  if (!origin || !accountId || !token || !source || !destination || !process.stdin.isTTY || !process.stdout.isTTY)
    throw new AgentError('Use an authenticated terminal with a proposal file and a new private selection file.');
  if (process.env.REZICS_AGENT_SESSION !== undefined || process.env.REZICS_AGENT_POLICY_FILE !== undefined)
    throw new AgentError('Use one account token without a personal session or an existing assistant policy.');
  const current = () => manualAgentToken(accountId, token) === token;
  const host = rezicsAgent({
    origin,
    accountId,
    token: manualAgentToken(accountId, token),
    topics: ['openings'],
    host: { isCurrent: current },
  });
  const file = Bun.file(source);
  if (file.size > 16_384) throw new AgentError('Opening proposal exceeds 16 KiB.');
  const proposal = await file.json();
  const preview = (await host.call('opening_prepare', proposal)) as OpeningPreview;
  const { timezone, currency, exponent } = preview.review;
  const time = new Intl.DateTimeFormat('en', { timeZone: timezone, dateStyle: 'full', timeStyle: 'long' });
  const amount = (n: number) => currency + ' ' + (n / 10 ** exponent).toFixed(exponent);
  function display(key: string, value: unknown) {
    if (typeof value !== 'number') return value;
    if (['start', 'end', 'deadline', 'from', 'until'].includes(key)) return time.format(value) + ' (' + value + ')';
    if (key === 'price') return amount(value) + ' posted per seat';
    if (key === 'ceiling' || key === 'bid' || key === 'unitPrice') return amount(value) + ' per seat';
    if (key === 'total') return amount(value) + ' total';
    return value;
  }
  console.log(terminalText(JSON.parse(JSON.stringify({ origin, accountId, preview }, display))));
  console.log('Replacement or withdrawal clears prior replies. A poll reply declines every omitted eligible date.');
  if (prompt('Authorize this exact change in the host? Type approve to save it.') !== 'approve') return;
  const selection = { origin, accountId, key: crypto.randomUUID(), change: preview.change };
  manualAgentToken(accountId, token);
  await writeFile(destination, JSON.stringify(selection), { flag: 'wx', mode: 0o600 });
  console.log('Selection saved locally. No change has been sent.');
}

try {
  await review();
} catch (error) {
  console.error(JSON.stringify(errorData(error)));
  process.exitCode = 1;
}
