#!/usr/bin/env -S bun --no-env-file
import { account } from './access.ts';
import { parseArgs } from 'node:util';
import { isBlogLanguage } from '@rezics/blog';
import { BlogClientError } from '@rezics/client/blog';
import { filename, init, markdown, project, save, slugs } from './project.ts';
import { exportHexo, importHexo } from './hexo.ts';
import { connect, requireIdle, session } from './session.ts';
import { configure, fields, pull, push, release, status } from './sync.ts';
import { build, scaffold, serve } from './website.ts';

const usage = `rezics-blog — run in a project directory

  init NAME [--site HTTPS_URL] [--web ORIGIN] [--language en]
  new SLUG TITLE [--page] [--language TAG]
  import-hexo SOURCE_DIR              Import as drafts
  export-hexo SOURCE_DIR              Write Markdown without replacing files
  theme                               Create theme.js for independent deployment
  dev [--connected] [--port 4100] [--theme FILE]
  build [--local] [--theme FILE]      Export public entries to dist/
  deploy [--local] [--theme FILE] -- PROGRAM [ARG...]

  login NAME [--scope read,draft,publish,manage] [--api ORIGIN --issuer ORIGIN]
  whoami | logout                    Inspect or revoke the paired connection
  create [--organization ID]          Create a Page with Blog from blog.json
  connect PAGE_ID                     Link an existing Page
  settings [--apply VERSION]          Review or update Page settings
  appearance [--apply VERSION]        Review or apply visual theme settings
  fields [--add]                      List fields or add missing local labels
  status                              Compare local and managed articles
  pull [SLUG] [--backup]              Save remote drafts without discarding edits
  push [SLUG]                         Upload draft changes
  publish SLUG [--unlisted] [--at ISO_UTC] [--replace-schedule]
  cancel-schedule SLUG
  withdraw SLUG
  retry KEY | acknowledge KEY         Resolve an interrupted write

Local dev includes drafts. Build reads the connected public Page by default.
Use login for account operations. Manual mode uses REZICS_ACCOUNT_ID and REZICS_ACCESS_TOKEN.
Set REZICS_ORIGIN only to your trusted Kernel origin.`;

const commands: Record<string, [number, number, ...string[]]> = {
  init: [1, 1, 'site', 'web', 'language'],
  new: [2, 2, 'page', 'language'],
  'import-hexo': [1, 1],
  'export-hexo': [1, 1],
  theme: [0, 0],
  dev: [0, 0, 'connected', 'port', 'theme'],
  build: [0, 0, 'local', 'theme'],
  deploy: [0, 0, 'local', 'theme'],
  login: [1, 1, 'scope', 'api', 'issuer'],
  logout: [0, 0],
  whoami: [0, 0],
  create: [0, 0, 'organization'],
  connect: [1, 1],
  settings: [0, 0, 'apply'],
  appearance: [0, 0, 'apply'],
  fields: [0, 0, 'add'],
  status: [0, 0],
  pull: [0, 1, 'backup'],
  push: [0, 1],
  publish: [1, 1, 'at', 'unlisted', 'replace-schedule'],
  'cancel-schedule': [1, 1],
  withdraw: [1, 1],
  retry: [1, 1],
  acknowledge: [1, 1],
};

async function main([command, ...argv]: string[]) {
  if (!command || ['help', '-h', '--help'].includes(command)) return console.log(usage);
  if (!Object.hasOwn(commands, command)) throw new Error(usage);
  const [min, max, ...allowed] = commands[command]!;
  const separator = argv.indexOf('--');
  const deploy = command === 'deploy' && separator >= 0 ? argv.splice(separator).slice(1) : undefined;
  if (command === 'deploy' && !deploy?.[0]) throw new Error('Supply an explicit deployment command after --.');
  const flag = { type: 'boolean' } as const;
  const value = { type: 'string' } as const;
  const { values, positionals } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: true,
    options: {
      scope: value,
      api: value,
      issuer: value,
      site: value,
      web: value,
      language: value,
      page: flag,
      connected: flag,
      port: value,
      theme: value,
      local: flag,
      organization: value,
      apply: value,
      add: flag,
      backup: flag,
      at: value,
      unlisted: flag,
      'replace-schedule': flag,
    },
  });
  if (
    positionals.length < min ||
    positionals.length > max ||
    Object.keys(values).some((k) => !allowed.includes(k)) ||
    positionals.some((p) => !p.trim()) ||
    Object.values(values).includes('')
  )
    throw new Error(usage);
  const first = positionals[0]!;
  if (values.language && !isBlogLanguage(values.language)) throw new Error('Use a valid BCP 47 language tag.');
  if (command === 'init') {
    init(first, values.language ?? 'en', values.site ?? 'http://127.0.0.1:4100', values.web ?? 'https://rezics.com');
    return console.log('Edit blog.json, then run rezics-blog new SLUG TITLE.');
  }
  if (command === 'login' || command === 'logout' || command === 'whoami') {
    return account(command, first, {
      ...(values.scope && { scope: values.scope }),
      ...(values.api && { api: values.api }),
      ...(values.issuer && { issuer: values.issuer }),
    });
  }
  const config = project();
  switch (command) {
    case 'new': {
      const path = filename(first);
      save(
        path,
        markdown(
          {
            title: positionals[1]!,
            language: values.language ?? config.settings.language,
            date: new Date().toISOString(),
            kind: values.page ? 'page' : 'article',
            draft: true,
          },
          '\n',
        ),
      );
      return console.log(path);
    }
    case 'import-hexo':
      return importHexo(first, config.settings.language);
    case 'export-hexo':
      return exportHexo(first);
    case 'theme':
      return scaffold();
    case 'dev':
      return serve(config, !!values.connected, Number(values.port ?? 4100), values.theme);
    case 'build':
    case 'deploy':
      return build(config, !!values.local, values.theme, deploy);
  }

  const remote = await session();
  if (command === 'retry' || command === 'acknowledge') return remote.resolve(first, command);
  if (command !== 'status') requireIdle();
  if (command === 'create' || command === 'connect') {
    if (remote.target) throw new Error('This project is already connected. Use another directory for another Page.');
    if (command === 'create') {
      if (!config.settings.blogEnabled) throw new Error('Enable Blog in blog.json before creating the Page.');
      return remote.write({
        op: 'createPage',
        settings: config.settings,
        theme: config.theme,
        ...(values.organization && { organizationId: values.organization }),
      });
    }
    const { page } = await remote.client.read({ op: 'manage', pageId: first });
    return connect(remote.api, page.id, remote.accountId);
  }
  if (!remote.target) throw new Error('Run create or connect PAGE_ID first.');
  const { pageId } = remote.target;
  if (command === 'publish' || command === 'withdraw' || command === 'cancel-schedule') {
    return release(remote, pageId, first, command === 'cancel-schedule' ? 'cancelSchedule' : command, {
      ...(values.at && { at: values.at }),
      unlisted: !!values.unlisted,
      replaceSchedule: !!values['replace-schedule'],
    });
  }
  const { page } = await remote.client.read({ op: 'manage', pageId });
  switch (command) {
    case 'status':
      return status(remote, page);
    case 'settings':
    case 'appearance':
      return configure(remote, page, config, command === 'settings' ? 'settings' : 'theme', values.apply);
    case 'fields':
      return fields(remote, page, !!values.add);
    case 'pull':
      return pull(remote, page, first, !!values.backup);
    case 'push':
      for (const slug of first ? [first] : slugs()) await push(remote, page, slug);
      return;
    default:
      throw new Error(usage);
  }
}

if (import.meta.main) {
  try {
    await main(Bun.argv.slice(2));
  } catch (error) {
    const message =
      error instanceof BlogClientError
        ? `Kernel ${error.status}: ${error.code}`
        : error instanceof Error
          ? error.message
          : 'Blog command failed.';
    console.error(message);
    process.exitCode = 1;
  }
}
