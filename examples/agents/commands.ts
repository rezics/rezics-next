import { join } from 'node:path';

// These entry points remain independent processes. Only the installed terminal
// launcher selects one. A tool request cannot resolve a script or start a host.
type Command = readonly [name: string, summary: string, usage?: readonly string[]];
const commands: readonly Command[] = [
  [
    'audit',
    'Inspect local declarations without credentials.',
    ['', '--json', '--start NAME', '--tool NAME', '--operation ID', '--topic NAME', '--scope NAME', '--family NAME'],
  ],
  ['watch', 'Choose sources, read a digest or acknowledge a page.'],
  ['continuity', 'Start, resume, transfer or stop one private review.'],
  ['task-desk', 'Open the current review in a private terminal.'],
  ['list-review', 'Inspect a Web list request and review an order.'],
  ['reader-sync', 'Check an enrolled reader and a single reading session.'],
  ['review-rule', 'Review a recipe or start from new completions.', ['--new OUTPUT', 'REQUEST OUTPUT']],
  [
    'review-community',
    'Review a discussion or club decision with an account token.',
    ['discussion PROPOSAL OUTPUT', 'club PROPOSAL OUTPUT'],
  ],
  ['review-opening', 'Review one opening with an account token.', ['PROPOSAL OUTPUT']],
];

export function commandHelp(name?: string) {
  const selected = commands.find(([key]) => key === name);
  if (selected) {
    const [key, purpose, usage] = selected;
    return [
      purpose,
      '',
      ...(usage ?? ['--help']).map((args) => ('  rezics-agent ' + key + ' ' + args).trimEnd()),
      '',
      'From source, run bun --no-env-file examples/agents/' + key + '.ts with the same arguments.',
    ].join('\n');
  }
  return [
    'REZICS personal agent',
    '',
    '  rezics-agent audit --start memos   Inspect one read-only setup offline.',
    '  rezics-agent connect --help        Choose a name, permissions and a private store.',
    '  rezics-agent status                Inspect this connection.',
    '  rezics-agent disconnect            End the connection.',
    '  rezics-agent review                Review calls in a separate trusted terminal.',
    '  rezics-agent review --show-config  Show private MCP settings for a read-only start.',
    '  rezics-agent approve FILE OUT [MINUTES]',
    '                                     Save a fixed policy after review.',
    '  rezics-agent activity              Read the optional local log.',
    '  rezics-agent tools                 List tools for this host and connection.',
    '  rezics-agent TOOL                  Read one JSON object from standard input.',
    '  rezics-agent mcp                   Serve this host over standard input and output.',
    '',
    'Separate commands in the installed launcher',
    ...commands.map(([key, purpose]) => '  ' + key.padEnd(18) + purpose),
    '',
    'Use rezics-agent COMMAND --help for a separate command.',
    'From source, run bun --no-env-file examples/agents/COMMAND.ts with the same arguments.',
    'Keep approval, connection and session files outside the assistant’s reach.',
  ].join('\n');
}

const quote = (text: string) => "'" + text.replaceAll("'", "'\\''") + "'";

export function launcher(bun: string, directory: string) {
  const generic = quote(join(directory, 'cli.ts'));
  const invoke = 'exec ' + quote(bun) + ' --no-env-file ';
  return [
    '#!/bin/sh',
    'cd ' + quote(join(directory, '../..')) + ' || exit 1',
    'case "$1" in',
    ...commands.flatMap(([key, , usage]) => {
      const help = 'if [ "$#" -eq 1 ] && [ "$1" = --help ]; then ' + invoke + generic + ' --help ' + key + '; fi';
      return [
        '  ' + key + ')',
        '    shift',
        ...(usage ? ['    ' + help] : []),
        '    ' + invoke + quote(join(directory, key + '.ts')) + ' "$@" ;;',
      ];
    }),
    '  *) ' + invoke + generic + ' "$@" ;;',
    'esac',
    '',
  ].join('\n');
}
