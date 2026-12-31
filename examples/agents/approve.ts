import { writeFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import {
  AgentError,
  rezicsAgent,
  reviewAgentProposal,
  type AgentPolicy,
  type RezicsAgentOptions,
} from '@rezics/client/agent';
import { privateRecord } from './access.ts';
import { optionsFromEnvironment } from './cli.ts';
import { errorData } from './stdio.ts';

function display(value: unknown) {
  // Data from a proposal must not reposition the terminal or change text direction.
  console.log(
    JSON.stringify(value, null, 2).replace(
      /[\p{Bidi_Control}\u0080-\u009f\u2028\u2029]/gu,
      (character) => '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'),
    ),
  );
}

export function prepareApproval(options: RezicsAgentOptions, proposed: unknown, duration: string) {
  if (!/^[1-9][0-9]{0,3}$/.test(duration) || Number(duration) > 1440)
    throw new AgentError('Choose a lifetime of one to 1440 minutes.');
  const { personalSession: paired, continuity } = options;
  const accountId = paired?.accountId ?? options.accountId;
  const origin = paired?.origin ?? options.origin;
  if (
    !accountId ||
    !origin ||
    (!options.token && !paired) ||
    options.host?.policy ||
    options.publishingAs ||
    options.openingSelection ||
    options.communitySelection ||
    options.ruleSelection ||
    (continuity && (options.topics?.length !== 1 || options.topics[0] !== 'continuity'))
  )
    throw new AgentError(
      'Use one account without an existing approval. Review a task using the continuity topic alone.',
    );
  // The callback allows discovery of eligible changes but cannot authorize a call.
  const preview = rezicsAgent({ ...options, host: { authorize: () => false } });
  const reviewed = reviewAgentProposal(proposed, preview.tools);
  if (continuity) {
    const version = continuity.store.load().version;
    for (const { rule, readOnly } of reviewed) {
      if (!rule.tool.startsWith('continuity_') || (!readOnly && (!('exact' in rule) || rule.exact.version !== version)))
        throw new AgentError('Use the current task version and review the exact proposed step.');
    }
  }
  const expiresAt = Math.min(Date.now() + Number(duration) * 60_000, paired?.expiresAt ?? Infinity);
  const policy: AgentPolicy = {
    origin,
    accountId,
    expiresAt,
    ...(paired && { sessionId: paired.sessionId }),
    ...(continuity && { assignment: { taskId: continuity.taskId, assistantId: continuity.assistantId } }),
    rules: reviewed.map(({ rule }) => rule),
  };
  const access = new Map(preview.permissions.map(({ name, access }) => [name, access]));
  return { policy, reviewed, access };
}

/** A human reviews a proposed allowlist in a separate process. No MCP request
 * can start the review, choose either file or confirm a change. */
async function approve() {
  const [source, destination, duration = '15', ...rest] = process.argv.slice(2);
  if (
    !source ||
    !destination ||
    !isAbsolute(destination) ||
    rest.length ||
    !process.stdin.isTTY ||
    !process.stdout.isTTY
  )
    throw new AgentError('Use a private terminal with an absolute proposal path and new absolute approval path.');
  const proposed = privateRecord(source);
  const options = await optionsFromEnvironment();
  const paired = options.personalSession;
  const { policy, reviewed, access } = prepareApproval(options, proposed.value, duration);
  const { accountId, origin, expiresAt, assignment } = policy;
  const encoded = JSON.stringify(policy);
  if (Buffer.byteLength(encoded) > 8 * 1024 * 1024) throw new AgentError('Reduce the size of this approval.');
  display({ origin, accountId, connection: paired?.sessionId, assignment, expires: new Date(expiresAt).toISOString() });
  console.log('Each read pins only the fields shown. Empty read braces allow every input to that tool.');
  console.log('Exact calls can repeat with the same arguments until expiry. Review every destination and change.');
  for (const item of reviewed) {
    display({ access: access.get(item.rule.tool), ...item });
    if (prompt('Type allow to include this rule, or press Enter to cancel the entire proposal.') !== 'allow') return;
  }
  if (!proposed.isCurrent() || Date.now() >= expiresAt || (paired && !paired.isActive()))
    throw new AgentError('The proposal or connection changed. Review again.');
  await writeFile(destination, encoded, { flag: 'wx', mode: 0o600 });
  console.log('Saved locally. Start a separate host with REZICS_AGENT_POLICY_FILE set to this approval.');
}

if (import.meta.main) {
  try {
    await approve();
  } catch (error) {
    console.error(JSON.stringify(errorData(error)));
    process.exitCode = 1;
  }
}
