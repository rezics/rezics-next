import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from './fixture.mjs';

const keyTitle = 'Synthetic service key';
const title = 'Synthetic service certificate';
const click = (scope, name) => scope.getByRole('button', { name, exact: true }).click();
const field = (scope, name) => scope.getByLabel(name, { exact: true });
const heading = (scope, name) => scope.getByRole('heading', { name, exact: true });

// Both leaves use a disposable key. The mixed-bundle rejection uses this fixture key offline.
function issue(workspace) {
  const openssl = (...args) => execFileSync('openssl', args, { cwd: workspace, stdio: ['ignore', 'pipe', 'pipe'] });
  const request = ['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-sha256'];
  openssl(
    ...request,
    '-x509',
    '-days',
    '365',
    '-subj',
    '/CN=Synthetic issuer',
    '-keyout',
    'issuer.key',
    '-out',
    'issuer.pem',
  );
  openssl(...request, '-subj', '/CN=service.example.invalid', '-keyout', 'leaf.key', '-out', 'leaf.csr');
  const sign = (serial, days) =>
    new X509Certificate(
      openssl(
        'x509',
        '-req',
        '-sha256',
        '-in',
        'leaf.csr',
        '-CA',
        'issuer.pem',
        '-CAkey',
        'issuer.key',
        '-set_serial',
        serial,
        '-days',
        days,
      ),
    );
  return {
    original: sign('101', '7'),
    renewal: sign('102', '90'),
    issuer: new X509Certificate(readFileSync(join(workspace, 'issuer.pem'))),
  };
}

function publicKeyFingerprint(cert) {
  const digest = createHash('sha256')
    .update(cert.publicKey.export({ format: 'der', type: 'spki' }))
    .digest('hex');
  return digest.toUpperCase().match(/../g).join(':');
}

async function inspectVersion(scope, cert, now, issuer) {
  const chain = scope.getByRole('region', { name: 'Certificate chain' });
  const rows = chain.getByRole('listitem');
  const leaf = rows.first();
  await leaf.getByText('service.example.invalid', { exact: true }).waitFor();
  assert.equal(await rows.count(), issuer ? 2 : 1);
  assert.equal(await leaf.locator('time').getAttribute('datetime'), new Date(cert.validTo).toISOString());
  const days = Math.ceil((Date.parse(cert.validTo) - now) / 86400000);
  assert.ok(
    (await leaf.innerText()).includes(now > Date.parse(cert.validTo) ? 'Expired' : 'Expires in ' + days + ' days'),
  );
  await leaf.getByText('Certificate details', { exact: true }).click();
  await leaf.getByText(cert.fingerprint256, { exact: true }).waitFor();
  await leaf.getByText(publicKeyFingerprint(cert), { exact: true }).waitFor();
  await leaf
    .getByText(issuer ? 'Signature matches the next public key' : 'Issuer certificate omitted', { exact: true })
    .waitFor();
  if (issuer) {
    await rows.nth(1).getByText('Certificate details', { exact: true }).click();
    await rows.nth(1).getByText(issuer.fingerprint256, { exact: true }).waitFor();
  }
  await heading(scope, 'Private key references').locator('..').getByText(keyTitle, { exact: true }).waitFor();
  return leaf;
}

await fixture(async ({ browser, workspace, url }) => {
  const { original, renewal, issuer } = issue(workspace);
  const now = Date.parse(original.validTo) + 3600000;
  const page = await browser.newPage({ timezoneId: 'UTC', locale: 'en-US' });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.name));
  await page.clock.setFixedTime(new Date(now));
  await page.goto(url);
  await page.evaluate(async () => {
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(() => reject(Error('Offline installation did not finish.')), 10000)),
    ]);
  });
  await page.context().setOffline(true);
  const dialog = page.getByRole('dialog');
  const pass = randomBytes(24).toString('hex');
  await field(page, 'New master password').fill(pass);
  await field(page, 'Repeat master password').fill(pass);
  await click(page, 'Create a local profile');
  await click(page, 'I saved the code');
  await click(page.locator('main'), 'Create vault');
  await field(dialog, 'Vault name').fill('Local certificates');
  await click(dialog, 'Create vault');
  await click(page, 'I saved the code');

  async function create(kind, name) {
    await click(page, 'New item');
    await field(dialog, 'Title').fill(name);
    await dialog
      .locator('select')
      .filter({ has: page.locator('option[value="certificate"]') })
      .selectOption(kind);
  }
  async function save(name) {
    await click(dialog, 'Save');
    await dialog.waitFor({ state: 'hidden' });
    await heading(page, name).waitFor();
  }

  await create('key', keyTitle);
  await field(dialog, 'Secret').fill('Synthetic reference ' + publicKeyFingerprint(original));
  await save(keyTitle);

  await create('certificate', title);
  const upload = field(dialog, 'Import certificate or chain');
  await upload.setInputFiles({
    name: 'mixed.pem',
    mimeType: 'application/x-pem-file',
    buffer: Buffer.concat([Buffer.from(original.toString() + '\n'), readFileSync(join(workspace, 'leaf.key'))]),
  });
  await dialog.getByRole('alert').filter({ hasText: 'Keep private keys in a separate Key item' }).waitFor();
  assert.equal(await field(dialog, 'Certificate PEM').inputValue(), '');
  await upload.setInputFiles({ name: 'original.der', mimeType: 'application/pkix-cert', buffer: original.raw });
  await dialog.getByText('service.example.invalid', { exact: true }).waitFor();
  await dialog.getByText(/^Private key references · 0$/).click();
  await dialog.locator('details[open] label').filter({ hasText: keyTitle }).getByRole('checkbox').click();
  await save(title);
  await inspectVersion(page, original, now);
  console.info('Passed · mixed bundle rejected, DER import, linked key, expired certificate and SHA-256 fingerprints');

  await click(page, 'Edit');
  await field(dialog, 'Replace certificate or chain').setInputFiles({
    name: 'renewal.pem',
    mimeType: 'application/x-pem-file',
    buffer: Buffer.from(renewal.toString() + '\n' + issuer.toString()),
  });
  await dialog.getByText('Synthetic issuer', { exact: true }).waitFor();
  await save(title);
  await inspectVersion(page, renewal, now, issuer);
  await click(page, 'Lock');
  await page.reload();
  await field(page, 'Master password').fill(pass);
  await click(page, 'Unlock');
  await click(page, 'History');

  // Select by item, then choose the older of the two local commits even if the timestamps coincide.
  const filter = page.locator('select').filter({ has: page.locator('option', { hasText: title }) });
  const id = await filter.locator('option', { hasText: title }).getAttribute('value');
  await filter.selectOption(id);
  const commits = page.locator('select').filter({ has: page.locator('option', { hasText: /^Local ·/ }) });
  assert.equal(await commits.locator('option').count(), 2);
  await commits.selectOption({ index: 1 });
  const past = heading(page, 'At this commit').locator('..');
  const current = heading(page, 'Now').locator('..');
  const archived = await inspectVersion(past, original, now);
  await inspectVersion(current, renewal, now, issuer);
  const download = page.waitForEvent('download');
  await click(archived, 'Save DER');
  assert.deepEqual(readFileSync(await (await download).path()), original.raw);
  assert.deepEqual(errors, []);
  console.info(
    'Passed · renewed PEM chain, issuer signature, retained reference and original DER after offline reopen',
  );
});
