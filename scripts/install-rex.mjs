import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  accessSync, chmodSync, constants, lstatSync, mkdirSync, readFileSync,
  realpathSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const preview = {
  id: 'preview',
  file: fileURLToPath(new URL('../preview.lua', import.meta.url)),
  launcher: fileURLToPath(new URL('../launch.mjs', import.meta.url)),
  actions: ['markdown', 'mermaid'].flatMap((format) =>
    ['clipboard', 'file', 'previous'].map((input) => `preview_${format}_${input}`)),
};
const pullRequests = {
  id: 'pull-requests',
  file: fileURLToPath(new URL('../pull-requests.lua', import.meta.url)),
  launcher: fileURLToPath(new URL('../pull-requests.mjs', import.meta.url)),
  actions: ['pull_requests'],
};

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

function hasActions(plugin, config, actions = []) {
  return plugin.actions.every((name) => actions.some((action) => action.name === name &&
    action.source && resolve(dirname(config), action.source.replace(/:\d+$/, '')) === plugin.file));
}

function luaString(value) {
  const escaped = value.replace(/["\\\x00-\x1f]/g, (character) => (
    character === '"' || character === '\\'
      ? `\\${character}`
      : `\\${String(character.charCodeAt(0)).padStart(3, '0')}`
  ));
  return `"${escaped}"`;
}

function register(plugin, path, contents, actions) {
  const command = [process.execPath, plugin.launcher].map(luaString).join(', ');
  const leaf = plugin.leaf ? `, leaf = ${luaString(plugin.leaf)}` : '';
  const marker = ` -- rex-plugins ${plugin.id}`;
  const registration = `dofile(${luaString(plugin.file)}).setup({ command = { ${command} }${leaf} })${marker}`;
  const managed = new RegExp(`^dofile\\([^\\r\\n]*${marker}(?=\\r?$)`, 'm');

  if (managed.test(contents)) return contents.replace(managed, () => registration);
  if (hasActions(plugin, path, actions)) return contents;
  if (actions?.some(({ name }) => plugin.actions.includes(name))) {
    throw new Error(`The ${plugin.id} actions already exist in ${path}.`);
  }

  const newline = contents.includes('\r\n') ? '\r\n' : '\n';
  const separator = contents ? newline.repeat(contents.endsWith('\n') ? 1 : 2) : '';
  return contents + separator + registration + newline;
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

function installConfig(path, before, contents, plugins) {
  const directory = dirname(path);
  mkdirSync(directory, { recursive: true });
  const staged = stageConfig(directory, contents, before.mode);
  let replacement = staged;
  try {
    const checked = checkConfig(staged);
    requireValid(checked);
    for (const plugin of plugins) {
      if (!hasActions(plugin, staged, checked.actions)) {
        throw new Error(`Rex did not load the ${plugin.id} actions.`);
      }
    }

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

function main(argument) {
  const plugins = [pullRequests];
  if (argument !== '--pull-requests-only') {
    if (!argument) throw new Error('Leaf must be on PATH.');
    const leaf = resolve(argument);
    accessSync(leaf, constants.X_OK);
    plugins.unshift({ ...preview, leaf });
  }

  const result = checkConfig();
  const path = resolve(result.path);
  const before = readConfig(path);
  const contents = plugins.reduce(
    (config, plugin) => register(plugin, path, config, result.actions),
    before.contents,
  );
  if (contents !== before.contents) installConfig(path, before, contents, plugins);
  else requireValid(result);

  execFileSync('rex', ['config', 'reload'], { stdio: 'inherit' });
  const { actions } = JSON.parse(execFileSync('rex', ['actions', '--json'], { encoding: 'utf8' }));
  for (const plugin of plugins) {
    if (!hasActions(plugin, path, actions)) {
      throw new Error(`Rex did not load the ${plugin.id} actions from ${path}.`);
    }
  }
  console.log(`Rex actions installed in ${path}`);
}

try {
  main(process.argv[2]);
} catch (error) {
  console.error(`Rex plugin installation failed. ${error.message}`);
  process.exitCode = 1;
}
