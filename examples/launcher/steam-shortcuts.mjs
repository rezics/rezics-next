import { createInterface } from 'node:readline/promises';

/** @param {import('@rezics/library/host').LauncherHost} host */
export default async function addSteamShortcut({ core }) {
  const {
    REZICS_INSTANCE_ID: instanceId,
    REZICS_STEAM_CONFIG: configDirectory,
    REZICS_STEAM_TITLE: title,
  } = process.env;
  if (!instanceId || !configDirectory) throw new Error('Set REZICS_INSTANCE_ID and REZICS_STEAM_CONFIG.');
  const request = { instanceId, configDirectory, hostExecutable: process.execPath, ...(title && { title }) };
  const preview = await core.steamShortcuts.preview(request);
  console.log(JSON.stringify(preview, null, 2));
  if (!process.stdin.isTTY || !process.stdout.isTTY) return;

  const input = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await input.question(
      'Exit Steam completely. Type ADD to confirm Steam is closed and write the shortcut. ',
    );
    if (answer !== 'ADD') return;
    await core.steamShortcuts.apply(request, { revision: preview.revision, confirmWrite: true, steamStopped: true });
    console.log('Shortcut saved. For Minecraft, keep REZICS Library open and signed in when playing from Steam.');
  } finally {
    input.close();
  }
}
