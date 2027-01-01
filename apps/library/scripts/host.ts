import { isInstallPlatform, type HostCommandDeclaration, type Instance } from '@rezics/launcher-contract';
import { createRezicsLibraryReader, syncPreferences, type DeviceAccess } from '@rezics/launcher-core';
import { initExtension, prepareExtension, testExtension } from './extension-author';
import { serveMcp } from './mcp';
import { developExtension } from './extension-dev';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { addAbortSignal } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { version } from '../package.json';
import {
  automationDeclaration,
  describeAutomationCommands,
  automationNeedsRunningHost,
  isAutomationCommand,
  type AutomationRequest,
} from '../src/main/automation-commands';
import { automationError, type AutomationResult } from '../src/main/automation-types';
import { automationFrameLimit, sendAutomation } from '../src/main/automation-transport';
import { createLibraryHost, LibraryProfileBusyError, type LibraryHost } from '../src/main/host';
import { optionalText, record, text } from '../src/main/rpc-values';
import { readPackagedMinecraftClientId } from '../src/shared/minecraft-client';
import { createLibraryDeviceClient, deviceAccess } from '@rezics/client/device';

declare const REZICS_PACKAGED_LIBRARY_HOST: boolean;
const resources =
  typeof REZICS_PACKAGED_LIBRARY_HOST !== 'undefined' && REZICS_PACKAGED_LIBRARY_HOST
    ? resolve(dirname(process.execPath), 'resources')
    : undefined;
const catalogUrl = process.env.REZICS_CATALOG_URL ?? 'https://api.rezics.com';
const locale = Intl.DateTimeFormat().resolvedOptions().locale;

const localCommands = {
  'agent-mcp': {
    input: 'none',
    description:
      'Serve desktop-reviewed Library resources, repairs, visual novel plans and Overlay status over MCP stdio.',
  },
  'extension-init': {
    input: 'json-with-base',
    description:
      'Create a project with directory, id and optional name. Choose a template from command, library, servers, game, resource or loader.',
  },
  'extension-test': {
    input: 'json-with-base',
    argument: 'fixture',
    description: 'Check activation and expected guest output in a new offline profile.',
  },
  'extension-debug': {
    input: 'json-with-base',
    argument: 'fixture',
    description: 'Trace fixture context and expected and actual guest output.',
  },
  'extension-prepare': {
    input: 'json-with-base',
    description:
      'Test a packed extension and prepare a GitHub asset locally. Supply fixture, repository and directory.',
  },
  'extension-mcp': {
    input: 'none',
    description: 'Serve schema, validation and offline fixture tools over local MCP stdio.',
  },
  'dev-extension': {
    input: 'path',
    argument: 'manifest',
    description: 'Watch a local extension manifest and reload reviewed capabilities.',
  },
  'sync-preferences': {
    input: 'json',
    description: 'Preview or sync preferences with one browser approval.',
  },
  'read-library': { input: 'json', description: 'Read a REZICS shelf using a credential from standard input.' },
  'read-library-device': {
    input: 'json',
    description: 'Authorize this REZICS shelf read in a browser. Pass --revoke to revoke the session after the read.',
  },
  run: { input: 'path', argument: 'module', description: 'Run a local JavaScript or TypeScript module.' },
  serve: { input: 'none', description: 'Keep the selected Library profile open to commands.' },
  'steam-play': {
    input: 'text',
    argument: 'instance-id',
    description: 'Start an installed game in the running host or own its session until game cleanup finishes.',
  },
} as const satisfies Record<string, HostCommandDeclaration>;

for (const name of Object.keys(localCommands)) {
  if (isAutomationCommand(name)) throw new Error(`Duplicate Library command: ${name}.`);
}

type CommandDescription = HostCommandDeclaration & { name: string; plugin?: string };

function describeCommand(declaration: CommandDescription) {
  if (declaration.input === 'none') return declaration;
  const argument = declaration.argument ?? (declaration.input === 'text' ? 'value' : 'file');
  if (declaration.name === 'read-library-device' || declaration.name === 'sync-preferences')
    return { ...declaration, argument };
  const stdin =
    declaration.name === 'read-library'
      ? 'credential'
      : declaration.input === 'json' || declaration.input === 'json-with-base'
        ? 'json'
        : undefined;
  return { ...declaration, argument, ...(stdin && { stdin }) };
}

const commandDescriptions = [
  ...describeAutomationCommands(),
  ...Object.entries(localCommands).map(([name, info]) => ({ name, ...info })),
].map(describeCommand);

function usage() {
  const commands = commandDescriptions.map((entry) =>
    entry.input === 'none' ? `  ${entry.name}` : `  ${entry.name} <${entry.argument}>`,
  );
  return [
    'host --data-dir <folder> <command> [argument]',
    'host --help | --commands',
    ...commands,
    'read-library-device accepts --revoke after the query file.',
    'sync-preferences accepts --device after the request file for one browser approval.',
    'Use - for piped JSON. read-library reserves standard input for the credential.',
  ].join('\n');
}

const [flag, directory, command, input, ...extra] = process.argv.slice(2);
const approveSync = command === 'sync-preferences' && extra.length === 1 && extra[0] === '--device';
const revokeDevice = command === 'read-library-device' && extra.length === 1 && extra[0] === '--revoke';
const declaration = isAutomationCommand(command)
  ? automationDeclaration(command)
  : command && Object.hasOwn(localCommands, command)
    ? localCommands[command as keyof typeof localCommands]
    : undefined;

if (flag === '--help') {
  console.log(usage());
} else if (flag === '--commands') {
  console.log(JSON.stringify({ schemaVersion: 1, commands: commandDescriptions }));
} else if (
  flag !== '--data-dir' ||
  !directory ||
  !command ||
  !declaration ||
  (extra.length > 0 && !revokeDevice && !approveSync) ||
  (declaration.input === 'none' ? !!input : !input)
) {
  console.error(usage());
  process.exitCode = 1;
} else {
  try {
    await invoke(resolve(directory), command, input ?? '', revokeDevice);
  } catch (error) {
    console.error(automationError(error));
    process.exitCode = 1;
  }
}

async function invoke(dataDir: string, command: string, input: string, revokeDevice: boolean) {
  if (command === 'extension-mcp' || command === 'agent-mcp') return serveMcp(dataDir, command);
  if (isAutomationCommand(command) && command.startsWith('agent-')) {
    try {
      const request = await createRequest(command, input, new AbortController().signal);
      print(await sendAutomation(dataDir, request));
    } catch {
      throw new Error('Open the desktop agent review and check the command input.');
    }
    return;
  }
  if (
    command === 'extension-init' ||
    command === 'extension-test' ||
    command === 'extension-debug' ||
    command === 'extension-prepare'
  ) {
    const base = input === '-' ? process.cwd() : dirname(resolve(input));
    const request = input === '-' ? await readStdinJson(new AbortController().signal) : await readJson(resolve(input));
    const result =
      command === 'extension-init'
        ? await initExtension(base, request)
        : command === 'extension-prepare'
          ? await prepareExtension(dataDir, base, request)
          : await testExtension(dataDir, base, request, command === 'extension-debug');
    console.log(JSON.stringify(result));
    if ('passed' in result && !result.passed) process.exitCode = 1;
    return;
  }
  if (command === 'dev-extension') {
    const controller = new AbortController();
    const stop = () => controller.abort();
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    try {
      await developExtension(
        resolve(input),
        (request, signal) => localAutomation(dataDir, request, signal),
        controller.signal,
      );
    } finally {
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
    }
    return;
  }
  if (command === 'sync-preferences') {
    if (input === '-') throw new Error('Supply a sync request file for device approval.');
    const request = record(await readJson(resolve(input)));
    const sync = (access: DeviceAccess) =>
      syncPreferences(catalogUrl, request, {
        access,
        readLocal: async () => (await localAutomation(dataDir, { command: 'read-portable-preferences' })).value,
        applyLocal: async (patch, expected) =>
          (
            await localAutomation(dataDir, {
              command: 'apply-portable-preference',
              argument: { patch, expected },
            })
          ).value,
      });
    const result = await withSettingsApproval(request, sync);
    console.log(JSON.stringify(result));
    return;
  }
  if (command === 'read-library' || command === 'read-library-device') {
    await readLibrary(dataDir, input, command === 'read-library-device' ? { revoke: revokeDevice } : undefined);
    return;
  }
  if (isAutomationCommand(command)) {
    const cancel = new AbortController();
    const interrupt = () => cancel.abort(new Error('The Library command was interrupted.'));
    process.on('SIGINT', interrupt);
    process.once('SIGTERM', interrupt);
    try {
      print(await localAutomation(dataDir, await createRequest(command, input, cancel.signal), cancel.signal));
    } finally {
      process.off('SIGINT', interrupt);
      process.off('SIGTERM', interrupt);
    }
    return;
  }
  if (command === 'serve' || command === 'steam-play') {
    await serveHost(dataDir, command === 'steam-play' ? input : undefined);
    return;
  }
  const host = await openHost(dataDir);
  try {
    const script = await import(pathToFileURL(resolve(input)).href);
    if (typeof script.default !== 'function')
      throw new Error('Export a default function that receives the Library host.');
    await script.default(host);
  } finally {
    await host.close();
  }
}

async function openHost(dataDir: string, onTerminalQuit?: () => void) {
  const overlayExecutable = resources ? resolve(resources, 'rezics-overlay.exe') : process.env.REZICS_OVERLAY_PATH;
  const minecraftClientId = resources
    ? await readPackagedMinecraftClientId(resources)
    : process.env.REZICS_MINECRAFT_CLIENT_ID;
  return createLibraryHost({
    dataDir,
    catalogUrl,
    webUrl: process.env.REZICS_WEB_URL ?? 'https://rezics.com',
    launcherVersion: version,
    locale,
    ...(overlayExecutable && { overlayExecutable: resolve(overlayExecutable) }),
    ...(minecraftClientId && { minecraftClientId }),
    ...(onTerminalQuit && { automation: { onTerminalQuit } }),
    openExternal: async (url) => console.error(url),
  });
}

async function localAutomation(dataDir: string, request: AutomationRequest, signal?: AbortSignal) {
  let host: LibraryHost;
  try {
    signal?.throwIfAborted();
    host = await openHost(dataDir);
  } catch (error) {
    if (!(error instanceof LibraryProfileBusyError)) throw error;
    return sendAutomation(dataDir, request, signal);
  }
  try {
    if (automationNeedsRunningHost(request.command)) {
      if (request.command === 'quit-host')
        throw new Error('Start the terminal host with serve before requesting quit.');
      const purpose = request.command === 'start-game' ? 'starting a game' : `running ${request.command}`;
      throw new Error(`Open REZICS Library or start the terminal host with serve before ${purpose}.`);
    }
    return await host.automate(request, signal);
  } finally {
    await host.close();
  }
}

async function createRequest(
  command: AutomationRequest['command'],
  input: string,
  signal: AbortSignal,
): Promise<AutomationRequest> {
  const { input: format } = automationDeclaration(command);
  if (format === 'none') return { command };
  if (format === 'text') return { command, argument: input };
  const file = resolve(input);
  if (format === 'path') return { command, argument: file };
  const base = input === '-' ? process.cwd() : dirname(file);
  const value = input === '-' ? await readStdinJson(signal) : await readJson(file);
  if (format === 'json-with-base') return { command, argument: { base, batch: value } };
  if (command === 'export-backup' || command === 'import-backup') {
    const fields = record(value);
    return { command, argument: { ...fields, folder: resolve(base, text(fields.folder, 32_767)) } };
  }
  return { command, argument: value };
}

function print(result: AutomationResult) {
  console.log(JSON.stringify(result.value));
  if (result.partial) process.exitCode = 2;
}

async function readLibrary(dataDir: string, input: string, device?: { revoke: boolean }) {
  if (input === '-')
    throw new Error(
      device
        ? 'Supply a Library query file for device authorization.'
        : 'Supply a Library query file. Standard input is reserved for the REZICS credential.',
    );
  const fields = record(await readJson(resolve(input)));
  const { kind, installedOnly, installPlatform } = fields;
  if (kind !== 'visual-novels' && kind !== 'video-games') throw new Error('Choose a REZICS Library shelf.');
  if (installedOnly !== undefined && typeof installedOnly !== 'boolean') {
    throw new Error('Use a boolean for the Installed filter.');
  }
  const cursor = optionalText(fields.cursor, 4096);
  if (installPlatform !== undefined && !isInstallPlatform(installPlatform))
    throw new Error('Invalid installation source.');
  const query = {
    kind,
    ...(cursor && { cursor }),
    ...(installedOnly && { installedOnly }),
    ...(installPlatform && { installPlatform }),
  } as const;

  async function report(credential: typeof readToken | (() => DeviceAccess), signal?: AbortSignal) {
    const read = createRezicsLibraryReader(
      catalogUrl,
      async (signal) => {
        const { value } = await localAutomation(dataDir, { command: 'list-installed' }, signal);
        if (!Array.isArray(value)) throw new Error('The Library host did not return an installation list.');
        return value as Instance[];
      },
      credential,
      locale,
    );
    const result = await read(query, signal);
    console.log(JSON.stringify(result));
    if (result.status !== 'ready') process.exitCode = 2;
  }

  if (!device) return report(readToken);
  const client = createLibraryDeviceClient(process.env.REZICS_AUTH_URL, catalogUrl);
  const cancel = new AbortController();
  const interrupt = () => cancel.abort(new Error('The Library command was interrupted.'));
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  try {
    const access = await client.authorize(
      (code, url) => console.error(`On a device with a browser, open ${url} and enter code ${code}.`),
      cancel.signal,
    );
    try {
      await report(() => access, cancel.signal);
    } finally {
      if (device.revoke) await access.revoke();
    }
  } finally {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
  }
}

async function withSettingsApproval<T>(request: Record<string, unknown>, sync: (access: DeviceAccess) => Promise<T>) {
  const { action, accountId } = request;
  if (
    typeof action !== 'string' ||
    !['preview', 'pull-overlay', 'pull-favorites', 'push', 'clear'].includes(action) ||
    typeof accountId !== 'string' ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu.test(accountId)
  )
    throw new Error('Choose an account and a sync action.');
  const client = createLibraryDeviceClient(process.env.REZICS_AUTH_URL, catalogUrl);
  const scopes = ['app_data:read'];
  if (action === 'push' || action === 'clear') scopes.push('app_data:write');
  const cancel = new AbortController();
  const interrupt = () => cancel.abort(new Error('The Library command was interrupted.'));
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  try {
    const session = await client.approveDevice(
      'Library settings CLI',
      scopes,
      (code, url) => console.error(`Open ${url} and enter code ${code} to approve this settings command.`),
      cancel.signal,
    );
    try {
      cancel.signal.throwIfAborted();
      if (accountId.toLowerCase() !== session.grant.accountId.toLowerCase())
        throw new Error('The approved REZICS account does not match the request.');
      return await sync(deviceAccess(client.catalog, session.token, session.grant.key));
    } finally {
      await client
        .revoke(session.grant)
        .catch(() => console.error('Could not confirm sign-out. Revoke Library settings CLI in account security.'));
    }
  } finally {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
  }
}

async function serveHost(dataDir: string, steamInstanceId?: string) {
  const start: AutomationRequest | undefined =
    steamInstanceId === undefined ? undefined : { command: 'start-game', argument: steamInstanceId };
  const quit = Promise.withResolvers<void>();
  let host: LibraryHost;
  try {
    host = await openHost(dataDir, quit.resolve);
  } catch (error) {
    if (!start || !(error instanceof LibraryProfileBusyError)) throw error;
    print(await sendAutomation(dataDir, start));
    return;
  }
  const requestQuit = host.requestTerminalQuit;
  process.on('SIGINT', requestQuit);
  process.on('SIGTERM', requestQuit);
  try {
    if (start) {
      // Admit exactly this launch before restricting the temporary host to inspection and stop commands.
      const session = host.automate(start);
      requestQuit();
      print(await session);
    } else {
      console.log(JSON.stringify({ status: 'ready' }));
    }
    await quit.promise;
    await host.waitForTerminalWork();
  } finally {
    try {
      await host.close();
    } finally {
      process.off('SIGINT', requestQuit);
      process.off('SIGTERM', requestQuit);
    }
  }
}

async function readToken(signal?: AbortSignal) {
  if (process.stdin.isTTY) return;
  const bytes = await readStdin(16_384, 'The REZICS authorization is too large.', signal);
  return bytes.toString('utf8').trim();
}

async function readStdinJson(signal: AbortSignal): Promise<unknown> {
  const bytes = await readStdin(automationFrameLimit, 'This JSON input is too large. Use a smaller batch.', signal);
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('Supply one UTF-8 JSON value on standard input.');
  }
}

async function readStdin(limit: number, sizeError: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of signal ? addAbortSignal(signal, process.stdin) : process.stdin) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > limit) throw new Error(sizeError);
    chunks.push(bytes);
  }
  signal?.throwIfAborted();
  return Buffer.concat(chunks, size);
}

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await readFile(file, 'utf8'));
}
