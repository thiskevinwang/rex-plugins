import { createPreviewRenderer } from './render-preview.js';

const sourceElement = document.getElementById('source');
const source = JSON.parse(sourceElement.textContent);
sourceElement.remove();

const file = document.getElementById('file');
const filename = document.getElementById('filename');
const preview = document.getElementById('preview');
const renderer = createPreviewRenderer(preview);
const formatName = source.format === 'mermaid' ? 'Mermaid' : 'Markdown';
const historyError = document.getElementById('history-error');
let historyWrite = Promise.resolve();

function rememberPreview(name, text) {
  historyWrite = historyWrite.then(async () => {
    const response = await fetch('previous', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, text }),
    });
    historyError.hidden = response.ok;
  }).catch(() => { historyError.hidden = false; });
}

function showMessage(message) {
  renderer.clear();
  const detail = document.createElement('p');
  detail.className = 'message';
  detail.setAttribute('role', 'status');
  detail.textContent = message;
  preview.replaceChildren(detail);
}

function showSource({ name, text, previous }) {
  filename.textContent = name ?? formatName;
  document.title = name ? `${name} · ${formatName}` : formatName;
  if (text === undefined) {
    showMessage(previous ? `No previous ${formatName} preview yet.` : `Choose a ${formatName} file to preview.`);
  } else if (!text.trim()) {
    showMessage(name === 'Clipboard' ? 'The clipboard contains no text.' : 'This file is empty.');
  } else {
    const rendered = renderer.show(source.format, text);
    if (rendered && !previous) rememberPreview(name, text);
  }
}

let fileSelection = 0;
file.addEventListener('change', async () => {
  const [selected] = file.files;
  if (!selected) return;
  file.value = '';
  const selection = ++fileSelection;
  try {
    const text = await selected.text();
    if (selection === fileSelection) showSource({ name: selected.name, text });
  } catch {
    if (selection === fileSelection) showMessage(`Could not preview ${selected.name}.`);
  }
});

const shortcutHelp = document.getElementById('shortcut-help');
const closeError = document.getElementById('close-error');
document.getElementById('show-shortcuts').addEventListener('click', () => shortcutHelp.showModal());

let closing = false;
async function closePreview() {
  if (closing) return;
  closing = true;
  closeError.hidden = true;
  try {
    await historyWrite;
    const response = await fetch('close', { method: 'POST' });
    if (!response.ok) throw new Error('Close request failed');
  } catch {
    closing = false;
    if (shortcutHelp.open) shortcutHelp.close();
    closeError.hidden = false;
  }
}

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (!(target instanceof Element) || target.isContentEditable || target.matches('input:not([type=file]), textarea, select')) return;

  if (event.key === '?') {
    event.preventDefault();
    if (event.repeat) return;
    if (shortcutHelp.open) shortcutHelp.close();
    else shortcutHelp.showModal();
    return;
  }
  if (event.key === 'q') {
    event.preventDefault();
    if (!event.repeat) closePreview();
    return;
  }
  if (shortcutHelp.open) return;

  const zoomIn = event.key === '+' || event.key === '=';
  if ((zoomIn || event.key === '-') && renderer.zoom(zoomIn ? 1 : -1, target)) {
    event.preventDefault();
  }
});

document.addEventListener('wheel', (event) => {
  if (event.defaultPrevented || !event.metaKey || event.deltaY === 0 || shortcutHelp.open) return;
  if (event.target instanceof Element && renderer.zoom(-Math.sign(event.deltaY), event.target)) {
    event.preventDefault();
  }
}, { passive: false });

try {
  showSource(source);
} catch {
  showMessage('This preview could not be rendered.');
}
