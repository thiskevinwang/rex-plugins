import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const stateDirectory = join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'),
  'rex', 'preview');

export function isPreviewSnapshot(snapshot) {
  return typeof snapshot?.name === 'string' && typeof snapshot.text === 'string' && !!snapshot.text.trim();
}

export async function readPreviousPreview(format) {
  try {
    const json = await readFile(join(stateDirectory, `${format}.json`), 'utf8');
    const snapshot = JSON.parse(json);
    if (isPreviewSnapshot(snapshot)) return { name: snapshot.name, text: snapshot.text };
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  }
}

export async function savePreviousPreview(format, { name, text }) {
  await mkdir(stateDirectory, { recursive: true, mode: 0o700 });
  const pending = join(stateDirectory, `${format}-${randomBytes(16).toString('hex')}.tmp`);
  try {
    await writeFile(pending, JSON.stringify({ name, text }), { flag: 'wx', mode: 0o600 });
    await rename(pending, join(stateDirectory, `${format}.json`));
  } finally {
    await rm(pending, { force: true });
  }
}
