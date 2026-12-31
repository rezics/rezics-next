import { writeFile } from 'node:fs/promises';
import {
  AgentError,
  manualAgentToken,
  previewRule,
  rezicsAgent,
  type PersonalRule,
  type RuleRequest,
  type RuleSelection,
} from '@rezics/client/agent';
import { personalConnection } from './personal.ts';
import { errorData, terminalText } from './stdio.ts';

const limit = 256 * 1024;

function show(value: unknown) {
  console.log(terminalText(value));
}

async function load(source: string, host: ReturnType<typeof rezicsAgent>): Promise<RuleRequest | RuleSelection> {
  if (source === '--new') {
    const templates = (await host.call('rule_describe', {})) as { rule: PersonalRule }[];
    const template = templates.find(({ rule }) => rule.kind === 'read_next' && rule.mode === 'new');
    if (!template) throw new AgentError('The next-volume template is unavailable.');
    return { rule: template.rule };
  }
  const file = Bun.file(source);
  if (file.size > limit) throw new AgentError('Rule request exceeds 256 KiB.');
  return file.json();
}

// The person runs this in a private terminal. No tool can choose a path, issue approval or advance a visit.
async function review() {
  const [source, destination] = process.argv.slice(2);
  if (!source || !destination || !process.stdin.isTTY || !process.stdout.isTTY)
    throw new AgentError('Use a private terminal with --new or a saved request and one new output file.');
  if (process.env.REZICS_AGENT_POLICY_FILE !== undefined)
    throw new AgentError('Unset REZICS_AGENT_POLICY_FILE before reviewing a rule in the owner terminal.');
  const personalSession = await personalConnection();
  const origin = personalSession?.origin ?? process.env.REZICS_ORIGIN;
  const accountId = personalSession?.accountId ?? process.env.REZICS_ACCOUNT_ID;
  const token = process.env.REZICS_ACCESS_TOKEN;
  if (!origin || !accountId || (!personalSession && !token))
    throw new AgentError('Connect your personal session or supply one site, account and token.');
  const current = () =>
    personalSession
      ? personalSession.isActive() && Date.now() < personalSession.expiresAt
      : manualAgentToken(accountId, token!) === token;
  const save = async (value: unknown) => {
    const text = JSON.stringify(value, null, 2) + '\n';
    if (Buffer.byteLength(text) > limit) throw new AgentError('This private record exceeds 256 KiB.');
    if (!current()) throw new AgentError('The connection changed. Review the rule again.');
    await writeFile(destination, text, { flag: 'wx', mode: 0o600 });
  };
  const host = rezicsAgent({
    topics: ['rules'],
    host: { isCurrent: current },
    ...(personalSession ? { personalSession } : { origin, accountId, token: manualAgentToken(accountId, token!) }),
  });
  // Reopen a reviewed page without passing the old key, effect or approval to a tool.
  const saved = await load(source, host);
  const revisit = 'request' in saved;
  if (revisit && (saved.origin !== new URL(origin).origin || saved.accountId !== accountId))
    throw new AgentError('Reopen the decision with the original site and account.');
  const input = revisit ? saved.request : saved;
  const description = await host.call('rule_describe', { rule: input.rule });
  show({ origin, accountId, description, resuming: !!input.checkpoint });
  const invitation = revisit
    ? 'After reconciling the append, type preview to recheck only the saved step.'
    : 'Type preview to read this private step.';
  if (prompt(invitation) !== 'preview') return;
  const page = await previewRule(host, input);
  show(page);
  if (page.kind === 'read_next' && page.request.rule.mode === 'new') {
    if (page.state === 'baseline')
      console.log('Earlier completions were skipped. Save this baseline and use it as your next input.');
    else if (page.state === 'empty')
      console.log('No completion remains on this page. A finish may have been removed or reopened.');
    else if (page.unavailable)
      console.log('Some evidence is unavailable. Check the omission before saving or keep this input to retry.');
  }
  if (page.kind === 'read_next' && page.effects.length) {
    const subject = prompt(
      'Enter one proposed book ID to prepare approval, or press Enter to skip this page’s changes.',
    );
    if (subject === null) return;
    if (subject) {
      const effect = page.effects.find((candidate) => candidate.subjectId === subject);
      if (!effect) throw new AgentError('Choose an exact proposed book ID.');
      const match = page.matches.find((item) => item.book.subjectId === subject);
      show({ origin, accountId, rule: page.request.rule, match, effect });
      if (effect.revision === 0) console.log('This also authorizes creating the private Read next queue.');
      if (
        personalSession &&
        (!personalSession.allows('collection_member.create') ||
          (effect.revision === 0 && !personalSession.allows('collection.create')))
      )
        throw new AgentError('Review with a connection that can add books to Read next.');
      if (prompt('Type approve to authorize this append for up to 10 minutes.') !== 'approve') return;
      const selection: RuleSelection = {
        origin: new URL(origin).origin,
        accountId,
        ...(personalSession && { sessionId: personalSession.sessionId }),
        key: crypto.randomUUID(),
        request: page.request,
        effect,
        expiresAt: Math.min(Date.now() + 600_000, personalSession?.expiresAt ?? Infinity),
      };
      await save(selection);
      console.log('Saved one private selection. No command sent. Reopen the saved selection after reconciliation.');
      return;
    }
  }
  if ('state' in page && page.state === 'review') {
    console.log('A gap needs review. Keep the previous completed visit. No position saved.');
    return;
  }
  if (page.kind === 'following' && page.state === 'restart')
    console.log('Replay Following from the returned position. Match activity IDs to avoid counting results twice.');
  if (page.kind === 'curate' && page.proposal) {
    const choice = prompt('Type propose for a separate Collections preview, or press Enter to continue.');
    if (choice === null) return;
    if (choice === 'propose') {
      await save({ key: crypto.randomUUID(), change: page.proposal });
      console.log('Saved a request for library_operation_preview. Check the current destination and audience there.');
      return;
    }
  }
  if (page.checkpoint) {
    const kind = page.end ? 'next visit' : 'next step';
    if (prompt('Type save after reviewing these results to record the ' + kind + '.') === 'save') {
      await save({ rule: input.rule, checkpoint: page.checkpoint });
      console.log('Saved the ' + kind + '. Keep the last completed visit until this pass is complete.');
    }
  } else console.log('End of this selection. For a new visit use the original recipe without a checkpoint.');
}

try {
  await review();
} catch (error) {
  console.error(JSON.stringify(errorData(error)));
  process.exitCode = 1;
}
