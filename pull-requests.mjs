import { emitKeypressEvents } from 'node:readline';
import { stripVTControlCharacters } from 'node:util';
import {
  deletePreset, filters, listPresets, listPullRequests, normalizeSearch, openPullRequest,
  savePreset, viewPullRequest,
} from './pr-searches.mjs';

const { stdin, stdout } = process;
if (!stdin.isTTY || !stdout.isTTY) {
  console.error('Open Pull Requests in an interactive terminal.');
  process.exit(1);
}

const help = [
  '↑ / ↓ or j / k   Move selection or scroll details',
  'PgUp / PgDn     Move a page',
  'Enter           View PR details or run the selected preset',
  'o               Open the selected PR on GitHub',
  '/ or e          Edit search filters',
  'r               Refresh results',
  'p               Browse saved presets',
  's               Save the current search as a preset',
  'd               Delete the selected preset after confirmation',
  'Esc             Go back or cancel',
  '?               Toggle this help',
  'q or Ctrl+C     Close the pane',
  '',
  'In the filter form, Tab / Shift+Tab or ↑ / ↓ moves between fields.',
  'Enter runs the search. Ctrl+U clears the active field.',
];

let search = normalizeSearch({ repo: process.argv[2] });
let presetName = '';
let presetChanged = false;
let prs = [];
let presets = [];
let prIndex = 0;
let presetIndex = 0;
let details;
let offset = 0;
let screen = 'results';
let screenBeforeHelp = screen;
let editor;
let paste;
let message = '';
let operation;
const wasRaw = stdin.isRaw;
const muted = (line) => `\x1b[2m${line}\x1b[0m`;
const strong = (line) => `\x1b[1m${line}\x1b[0m`;
const selected = (line) => `\x1b[7m${line}\x1b[0m`;
const clean = (line) => stripVTControlCharacters(String(line ?? '')).replace(/[\x00-\x1f\x7f-\x9f]/g, ' ');
const clamp = (index, length) => Math.max(0, Math.min(index, length - 1));

function width() { return Math.max(1, stdout.columns - 1); }
function pageSize() { return Math.max(1, stdout.rows - 5); }

function clipped(value, max = width()) {
  const letters = Array.from(clean(value));
  return letters.length > max ? `${letters.slice(0, Math.max(0, max - 1)).join('')}…` : letters.join('');
}

function wrap(value) {
  const lines = String(value ?? '').split(/\r?\n/);
  return lines.flatMap((line) => {
    const chars = Array.from(clean(line));
    const chunks = [];
    while (chars.length > width()) {
      const space = chars.slice(0, width() + 1).lastIndexOf(' ');
      const end = space > 0 ? space : width();
      chunks.push(chars.splice(0, end).join(''));
      if (chars[0] === ' ') chars.shift();
    }
    return [...chunks, chars.join('')];
  });
}

function searchSummary(query, compact = false) {
  const active = filters.filter(({ id }) => query[id] && id !== 'repo' && id !== 'state');
  const scope = [query.repo || (compact ? 'current repo' : 'Current repository'), query.state];
  return [...scope, ...active.map(({ id, label }) => `${label}: ${query[id]}`)].join('  ·  ');
}

function viewport(items, index, text) {
  const first = Math.max(0, index - pageSize() + 1);
  return items.slice(first, first + pageSize()).map((item, row) => {
    const current = first + row === index;
    const line = clipped(`${current ? '›' : ' '} ${text(item)}`);
    return current ? selected(line) : line;
  });
}

function prSummary(pr) {
  const status = pr.isDraft ? 'DRAFT' : pr.state === 'OPEN' ? '' : pr.state;
  return [`#${pr.number}`, pr.author?.login, status, pr.title].filter(Boolean).join('  ');
}

function editorRows() {
  const first = Math.max(0, editor.field - pageSize() + 1);
  return editor.fields.slice(first, first + pageSize()).map(({ id, label }, row) => {
    const prefix = `${label.padEnd(15)} `;
    if (row + first !== editor.field) return clipped(prefix + (editor.values[id] || '(empty)'));
    const max = Math.max(1, width() - prefix.length);
    const chars = Array.from(editor.values[id]);
    const start = Math.max(0, editor.cursor - max + 1);
    return `${strong(prefix)}${clean(chars.slice(start, editor.cursor).join(''))}` +
      `${selected(clean(chars[editor.cursor] ?? ' '))}` +
      clean(chars.slice(editor.cursor + 1, start + max).join(''));
  });
}

function draw() {
  const pr = prs[prIndex];
  let title = 'Pull Requests';
  let subtitle = searchSummary(search);
  let rows = [];
  let keys = '↑↓ Select   Enter Details   / Filters   p Presets   ? Help   q Close';
  let status = message;
  if (editor) {
    title = editor.kind === 'filters' ? 'Search filters' : 'Save preset';
    subtitle = editor.fields[editor.field].hint;
    rows = editorRows();
    keys = editor.kind === 'filters' ? 'Tab Next field   Enter Search   Esc Cancel' : 'Enter Save   Esc Cancel';
  } else if (screen === 'presets') {
    title = 'Saved presets';
    subtitle = `${presets.length} saved`;
    rows = viewport(presets, presetIndex, ({ name, search: query }) => `${name}  ·  ${searchSummary(query, true)}`);
    if (!rows.length) rows.push('Press s to save the current search.');
    keys = '↑↓ Select   Enter Run   s Save current   d Delete   Esc Back';
  } else if (screen === 'delete') {
    title = 'Delete preset';
    subtitle = `Delete ${presets[presetIndex].name}?`;
    keys = 'y Delete   Esc Cancel';
  } else if (screen === 'help') {
    title = 'Keyboard shortcuts';
    subtitle = 'Pull Requests';
    rows = help.slice(offset, offset + pageSize()).map((line) => clipped(line));
    keys = '↑↓ Scroll   Esc Back';
  } else if (screen === 'details' && pr) {
    title = `#${pr.number}  ${pr.title}`;
    subtitle = `${pr.author?.login ?? 'unknown'}  ·  ${pr.url}`;
    if (details) {
      const body = details.body.replace(/<!--[\s\S]*?-->/g, '').trim();
      const lines = wrap([
        `${details.headRefName} → ${details.baseRefName}  ·  ${details.changedFiles} files  ·  +${details.additions} −${details.deletions}`,
        `Labels: ${details.labels.map(({ name }) => name).join(', ') || 'none'}`,
        '', body || 'No description.',
      ].join('\n'));
      offset = Math.min(offset, Math.max(0, lines.length - pageSize()));
      rows = lines.slice(offset, offset + pageSize());
    }
    keys = '↑↓ Scroll   o Open on GitHub   Esc Back   ? Help';
  } else {
    if (presetName) title += `  ·  ${presetName}${presetChanged ? ' (edited)' : ''}`;
    rows = viewport(prs, prIndex, prSummary);
    if (!status && pr) {
      const review = { APPROVED: 'Approved', CHANGES_REQUESTED: 'Changes requested', REVIEW_REQUIRED: 'Review required' };
      status = [`${prIndex + 1} of ${prs.length} results`, review[pr.reviewDecision]].filter(Boolean).join('  ·  ');
    }
    if (!status) status = 'No matching pull requests.';
  }

  const top = [strong(clipped(title)), muted(clipped(subtitle)), ''];
  const bottom = [clipped(status), muted(clipped(keys))];
  const lines = [...top, ...rows, ...Array(Math.max(0, pageSize() - rows.length)).fill(''), ...bottom];
  stdout.write(`\x1b[H\x1b[2J${lines.slice(-stdout.rows).join('\r\n')}`);
}

async function run(pending, action) {
  operation = new AbortController();
  message = pending;
  draw();
  try {
    await action(operation.signal);
    if (message === pending) message = '';
  } catch (error) {
    message = error.message;
  } finally {
    operation = undefined;
    draw();
  }
}

function searchFor(query, { refresh = false } = {}) {
  const previousUrl = refresh && prs[prIndex]?.url;
  search = query;
  screen = 'results';
  if (!refresh) {
    prs = [];
    prIndex = 0;
  }
  return run('Loading pull requests…', async (signal) => {
    prs = await listPullRequests(search, signal);
    prIndex = Math.max(0, prs.findIndex(({ url }) => url === previousUrl));
  });
}

function showPresets() {
  return run('Loading presets…', async () => {
    presets = await listPresets();
    presetIndex = clamp(presetIndex, presets.length);
    screen = 'presets';
  });
}

function edit(kind, fields, values) {
  message = '';
  editor = { kind, fields, values, field: 0, cursor: Array.from(values[fields[0].id]).length };
}

function insertText(text) {
  const id = editor.fields[editor.field].id;
  const chars = Array.from(editor.values[id]);
  const inserted = Array.from(clean(text));
  editor.values[id] = [...chars.slice(0, editor.cursor), ...inserted, ...chars.slice(editor.cursor)].join('');
  editor.cursor += inserted.length;
}

function editKey(text, key) {
  const id = editor.fields[editor.field].id;
  const chars = Array.from(editor.values[id]);
  const cursor = editor.cursor;
  if (key.name === 'escape') {
    editor = undefined;
    message = '';
  } else if (key.name === 'return' || key.name === 'enter') {
    if (editor.kind === 'filters') {
      try {
        const query = normalizeSearch(editor.values);
        editor = undefined;
        if (presetName) presetChanged = true;
        return searchFor(query);
      } catch (error) {
        message = error.message;
      }
    } else {
      const name = editor.values.name.trim();
      if (!name) {
        message = 'Enter a preset name.';
        return;
      }
      return run('Saving preset…', async () => {
        await savePreset(name, search);
        editor = undefined;
        presetName = name;
        presetChanged = false;
        if (screen === 'presets') presets = await listPresets();
        message = `Saved ${name}.`;
      });
    }
  } else if (['up', 'down', 'tab'].includes(key.name)) {
    const step = key.name === 'up' || key.shift ? -1 : 1;
    editor.field = (editor.field + step + editor.fields.length) % editor.fields.length;
    editor.cursor = Array.from(editor.values[editor.fields[editor.field].id]).length;
  } else if (key.name === 'left' || key.name === 'right') {
    editor.cursor = clamp(cursor + (key.name === 'left' ? -1 : 1), chars.length + 1);
  } else if (key.name === 'home' || key.name === 'end') {
    editor.cursor = key.name === 'home' ? 0 : chars.length;
  } else if (key.name === 'backspace' && cursor > 0) {
    chars.splice(cursor - 1, 1);
    editor.values[id] = chars.join('');
    editor.cursor--;
  } else if (key.name === 'delete') {
    chars.splice(cursor, 1);
    editor.values[id] = chars.join('');
  } else if (key.ctrl && key.name === 'u') {
    editor.values[id] = '';
    editor.cursor = 0;
  } else if (text && !key.ctrl && !key.meta && !/[\x00-\x1f\x7f-\x9f]/.test(text)) {
    insertText(text);
  }
}

function handleKey(text, key) {
  if (key.ctrl && key.name === 'c') stop();
  if (key.name === 'paste-start') {
    paste = '';
    return;
  }
  if (paste !== undefined) {
    if (key.name === 'paste-end') {
      if (editor && !operation) insertText(paste);
      paste = undefined;
      draw();
    } else if (text) {
      paste += text;
    }
    return;
  }
  if (text === 'q' && !editor) stop();
  if (operation) return;
  if (editor) {
    editKey(text, key);
    draw();
    return;
  }

  if (screen === 'delete') {
    if (text === 'y') {
      const { name } = presets[presetIndex];
      screen = 'presets';
      return run('Deleting preset…', async () => {
        await deletePreset(name);
        presets = await listPresets();
        presetIndex = clamp(presetIndex, presets.length);
        if (presetName === name) presetName = '';
        message = `Deleted ${name}.`;
      });
    }
    if (key.name === 'escape' || text === 'n') screen = 'presets';
  } else if (screen === 'help' && (text === '?' || key.name === 'escape')) {
    screen = screenBeforeHelp;
    offset = 0;
  } else if (text === '?') {
    screenBeforeHelp = screen;
    screen = 'help';
    offset = 0;
  } else if (key.name === 'escape') {
    screen = 'results';
    message = '';
  } else if (key.name === 'up' || key.name === 'down' || key.name === 'pageup' || key.name === 'pagedown' || text === 'j' || text === 'k') {
    const step = { up: -1, down: 1, pageup: -pageSize(), pagedown: pageSize() }[key.name] ?? (text === 'k' ? -1 : 1);
    if (screen === 'results') prIndex = clamp(prIndex + step, prs.length);
    if (screen === 'presets') presetIndex = clamp(presetIndex + step, presets.length);
    if (screen === 'details') offset = Math.max(0, offset + step);
    if (screen === 'help') offset = clamp(offset + step, help.length - pageSize() + 1);
  } else if (screen === 'results' || screen === 'presets') {
    if (text === 's') edit('name', [{ id: 'name', label: 'Name', hint: 'An existing name updates that preset.' }], { name: presetName });
    if (screen === 'results') {
      if (text === '/' || text === 'e') edit('filters', filters, { ...search });
      if (text === 'r') return searchFor(search, { refresh: true });
      if (text === 'p') return showPresets();
    } else if (text === 'd' && presets[presetIndex]) {
      screen = 'delete';
      message = '';
    }
    if (key.name === 'return' || key.name === 'enter') {
      const pr = prs[prIndex];
      const preset = presets[presetIndex];
      if (screen === 'presets' && preset) {
        presetName = preset.name;
        presetChanged = false;
        return searchFor(preset.search);
      }
      if (screen === 'results' && pr) {
        screen = 'details';
        details = undefined;
        offset = 0;
        return run('Loading PR details…', async (signal) => { details = await viewPullRequest(pr.url, signal); });
      }
    }
  }
  if (text === 'o' && (screen === 'results' || screen === 'details') && prs[prIndex]) {
    return run('Opening on GitHub…', async (signal) => {
      await openPullRequest(prs[prIndex].url, signal);
      message = `Opened #${prs[prIndex].number} on GitHub.`;
    });
  }
  draw();
}

function stop() {
  operation?.abort();
  process.exit(0);
}

process.on('exit', () => {
  stdin.setRawMode(wasRaw);
  stdout.write('\x1b[0m\x1b[?2004l\x1b[?7h\x1b[?25h\x1b[?1049l');
});
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('SIGHUP', stop);
stdout.on('resize', draw);
stdout.write('\x1b[?1049h\x1b[?25l\x1b[?7l\x1b[?2004h');
emitKeypressEvents(stdin, { escapeCodeTimeout: 50 });
stdin.setRawMode(true);
stdin.on('keypress', handleKey);
stdin.resume();
await searchFor(search);
