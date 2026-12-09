import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const limit = 30;
const fields = 'number,title,url,author,state,isDraft,reviewDecision,headRefName,createdAt';
const presetDirectory = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'),
  'rex', 'pull-requests', 'presets');

export const filters = [
  { id: 'repo', label: 'Repository', hint: 'OWNER/REPO (blank uses the current checkout)' },
  { id: 'authors', label: 'Authors', hint: '@me or comma-separated logins. Matches any author.' },
  { id: 'app', label: 'GitHub App', hint: 'Example: dependabot' },
  { id: 'head', label: 'Head branch', hint: 'Example: fix-typo' },
  { id: 'labels', label: 'Labels', hint: 'Comma-separated. Matches every label.' },
  { id: 'search', label: 'GitHub search', hint: 'Example: status:success review:required or a commit SHA' },
  { id: 'state', label: 'State', hint: 'open, closed, merged, or all', default: 'open' },
];

export function normalizeSearch(values) {
  const search = {};
  for (const { id, default: fallback = '' } of filters) {
    const value = values[id];
    if (value !== undefined && typeof value !== 'string') throw new Error(`Invalid ${id} filter.`);
    search[id] = value?.trim() || fallback;
  }
  if (!['open', 'closed', 'merged', 'all'].includes(search.state)) {
    throw new Error('State must be open, closed, merged, or all.');
  }
  if (search.authors && search.app) throw new Error('Use either Authors or GitHub App.');
  return search;
}

async function gh(args, signal) {
  try {
    const { stdout } = await exec('gh', args, {
      signal, timeout: 30_000, maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_PAGER: 'cat' },
    });
    return stdout;
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('Install GitHub CLI (gh) and add it to PATH.');
    if (error.killed) throw new Error('GitHub CLI timed out. Press r to retry.');
    throw new Error(error.stderr?.trim() || error.message);
  }
}

export async function listPullRequests(search, signal) {
  const args = ['pr', 'list', '--json', fields, '--limit', String(limit), '--state', search.state];
  for (const [id, flag] of [['repo', '--repo'], ['app', '--app'], ['head', '--head'], ['labels', '--label']]) {
    if (search[id]) args.push(`${flag}=${search[id]}`);
  }
  if (search.search) {
    const tokens = search.search.matchAll(/"(?:\\.|[^"\\])*"|(?:^|[\s(])(OR)(?=[\s)]|$)/g);
    const hasOr = Array.from(tokens).some((match) => match[1]);
    const query = hasOr ? `(${search.search})` : search.search;
    args.push(`--search=${query}`);
  }

  const authors = [...new Set(search.authors.split(',').map((login) => login.trim().toLowerCase()).filter(Boolean))];
  if (authors.length === 0) return JSON.parse(await gh(args, signal));

  const results = new Map();
  for (let start = 0; start < authors.length; start += 4) {
    const batch = await Promise.all(authors.slice(start, start + 4).map(async (login) =>
      JSON.parse(await gh([...args, `--author=${login}`], signal))));
    for (const pr of batch.flat()) results.set(pr.url, pr);
  }
  const prs = [...results.values()];
  if (authors.length === 1) return prs;
  return prs.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.number - a.number).slice(0, limit);
}

export async function viewPullRequest(url, signal) {
  return JSON.parse(await gh(['pr', 'view', url, '--json', 'body,baseRefName,headRefName,changedFiles,additions,deletions,labels'], signal));
}

export function openPullRequest(url, signal) {
  return gh(['pr', 'view', url, '--web'], signal);
}

function presetPath(name) {
  return join(presetDirectory, `${createHash('sha256').update(name).digest('hex')}.json`);
}

export async function listPresets() {
  const items = await readdir(presetDirectory).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const presets = await Promise.all(items.filter((file) => file.endsWith('.json')).map(async (file) => {
    try {
      const { name, search } = JSON.parse(await readFile(join(presetDirectory, file), 'utf8'));
      if (typeof name !== 'string' || !name.trim()) throw new Error('Invalid preset name.');
      return { name, search: normalizeSearch(search) };
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }));
  return presets.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}

export async function savePreset(name, search) {
  await mkdir(presetDirectory, { recursive: true, mode: 0o700 });
  const temp = join(presetDirectory, `.${randomUUID()}.tmp`);
  try {
    await writeFile(temp, `${JSON.stringify({ name, search }, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    await rename(temp, presetPath(name));
  } finally {
    await rm(temp, { force: true });
  }
}

export function deletePreset(name) {
  return rm(presetPath(name), { force: true });
}
