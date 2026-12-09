import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  accessSync, chmodSync, constants, lstatSync, mkdirSync, readFileSync,
  realpathSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const plugin = fileURLToPath(new URL('../preview.lua', import.meta.url));
const launcher = fileURLToPath(new URL('../launch.mjs', import.meta.url));
const marker = ' -- rex-plugins preview';
const previewActions = ['markdown', 'mermaid'].flatMap((format) =>
  ['clipboard', 'file', 'previous'].map((input) => `preview_${format}_${input}`));

function checkConfig(path) {
  const args = ['config', 'check', '--json'];
  if (path) args.push(path);
  const result = spawnSync('rex', args, { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (!result.stdout) throw new Error(result.stderr.trim() || 'Rex did not report a config path.');
  return { ...JSON.parse(result.stdout), valid: result.status === 0 };
}

function requireValid(config) {
  if (config.valid) return;
  throw new Error(config.diagnostics?.map(({ message }) => message).join('\n') || 'Invalid Rex config.');
}

function hasPreviewActions(config, actions) {
  return previewActions.every((name) => actions.some((action) => action.name === name &&
    action.source && resolve(dirname(config), action.source.replace(/:\d+$/, '')) === plugin));
}

function luaString(value) {
  const escaped = value.replace(/["\\\x00-\x1f]/g, (character) => (
    character === '"' || character === '\\'
      ? `\\${character}`
      : `\\${String(character.charCodeAt(0)).padStart(3, '0')}`
  ));
  return `"${escaped}"`;
}

function readConfig(path) {
  if (!lstatSync(path, { throwIfNoEntry: false })) return { target: path, contents: '', mode: 0o600 };
  const target = realpathSync(path);
  return { target, contents: readFileSync(target, 'utf8'), mode: statSync(target).mode & 0o777 };
}

function stageConfig(directory, contents, mode) {
  const path = join(directory, `.rex-plugins-${randomUUID()}.lua`);
  writeFileSync(path, contents, { flag: 'wx', mode });
  return path;
}

function installConfig(path, before, contents) {
  const directory = dirname(path);
  mkdirSync(directory, { recursive: true });
  const staged = stageConfig(directory, contents, before.mode);
  let replacement = staged;
  try {
    const checked = checkConfig(staged);
    requireValid(checked);
    if (!hasPreviewActions(staged, checked.actions)) throw new Error('Rex did not load the preview actions.');

    if (dirname(before.target) !== directory) {
      replacement = stageConfig(dirname(before.target), contents, before.mode);
    }
    chmodSync(replacement, before.mode);
    const current = readConfig(path);
    if (current.target !== before.target || current.contents !== before.contents) {
      throw new Error('Rex config changed during installation. Run the task again.');
    }
    renameSync(replacement, before.target);
  } finally {
    rmSync(staged, { force: true });
    if (replacement !== staged) rmSync(replacement, { force: true });
  }
}

function main(leafPath) {
  if (!leafPath) throw new Error('Leaf must be on PATH.');
  const leaf = resolve(leafPath);
  accessSync(leaf, constants.X_OK);

  const result = checkConfig();
  const path = resolve(result.path);
  const before = readConfig(path);
  const registration = `dofile(${luaString(plugin)}).setup({ command = { ${luaString(process.execPath)}, ${luaString(launcher)} }, leaf = ${luaString(leaf)} })${marker}`;
  const managed = /^dofile\([^\r\n]* -- rex-plugins preview$/m;
  const alreadyManaged = managed.test(before.contents);

  if (!alreadyManaged) requireValid(result);
  if (alreadyManaged) {
    const contents = before.contents.replace(managed, () => registration);
    if (contents !== before.contents) installConfig(path, before, contents);
    else requireValid(result);
  } else if (!hasPreviewActions(path, result.actions ?? [])) {
    if (result.actions?.some(({ name }) => previewActions.includes(name))) {
      throw new Error(`Preview actions already exist in ${path}.`);
    }
    const newline = before.contents.includes('\r\n') ? '\r\n' : '\n';
    const separator = before.contents ? newline.repeat(before.contents.endsWith('\n') ? 1 : 2) : '';
    installConfig(path, before, before.contents + separator + registration + newline);
  }

  execFileSync('rex', ['config', 'reload'], { stdio: 'inherit' });
  const { actions } = JSON.parse(execFileSync('rex', ['actions', '--json'], { encoding: 'utf8' }));
  if (!hasPreviewActions(path, actions)) {
    throw new Error(`Rex did not load the preview actions from ${path}.`);
  }
  console.log(`Rex preview actions installed in ${path}`);
}

try {
  main(process.argv[2]);
} catch (error) {
  console.error(`Rex preview installation failed. ${error.message}`);
  process.exitCode = 1;
}
