import DOMPurify from 'dompurify';
import { Marked } from 'marked';
import mermaid from 'mermaid';
import { addDiagramControls, zoomDiagram } from './diagram-zoom.js';

const sourceElement = document.getElementById('source');
const source = JSON.parse(sourceElement.textContent);
sourceElement.remove();

const file = document.getElementById('file');
const filename = document.getElementById('filename');
const preview = document.getElementById('preview');
const formatName = source.format === 'mermaid' ? 'Mermaid' : 'Markdown';
const diagramLanguage = (language) => language?.trim().split(/\s+/, 1)[0].toLowerCase() === 'mermaid';

const markdown = new Marked({ gfm: true });
markdown.use({ renderer: {
  code(token) {
    if (!diagramLanguage(token.lang)) return false;
    const element = document.createElement('pre');
    element.dataset.mermaidSource = '';
    element.textContent = token.text;
    return element.outerHTML;
  },
} });

mermaid.initialize({
  startOnLoad: false,
  look: 'handDrawn',
  theme: 'base',
  themeVariables: {
    background: '#fffdf8',
    primaryColor: '#ede9fc',
    primaryTextColor: '#252335',
    primaryBorderColor: '#7769ab',
    lineColor: '#655b83',
    fontFamily: 'ui-rounded, system-ui, sans-serif',
  },
  htmlLabels: false,
  securityLevel: 'strict',
});

function diagramSource(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith('```') && !trimmed.startsWith('~~~')) return text;

  const tokens = markdown.lexer(trimmed);
  const [token] = tokens;
  if (tokens.length === 1 && token.type === 'code' && diagramLanguage(token.lang)) {
    return token.text;
  }
  return text;
}

let diagramId = 0;
async function renderDiagram(element) {
  const text = element.textContent;
  const figure = document.createElement('figure');
  figure.className = 'diagram';
  element.replaceWith(figure);

  const scratch = document.createElement('div');
  scratch.className = 'diagram-scratch';
  scratch.setAttribute('aria-hidden', 'true');
  document.body.append(scratch);
  try {
    const { svg } = await mermaid.render(`mermaid-${++diagramId}`, text, scratch);
    figure.innerHTML = DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true } });
    const drawing = figure.querySelector('svg');
    if (drawing) addDiagramControls(figure, drawing);
  } catch {
    const caption = document.createElement('figcaption');
    caption.textContent = 'This Mermaid diagram could not be rendered.';
    element.removeAttribute('data-mermaid-source');
    figure.replaceChildren(caption, element);
  } finally {
    scratch.remove();
  }
}

function showMessage(message) {
  const detail = document.createElement('p');
  detail.className = 'message';
  detail.setAttribute('role', 'status');
  detail.textContent = message;
  preview.replaceChildren(detail);
}

async function showSource({ name, text }) {
  filename.textContent = name ?? formatName;
  document.title = name ? `${name} · ${formatName}` : formatName;
  if (text === undefined) {
    showMessage(`Choose a ${formatName} file to preview.`);
    return;
  }
  if (!text.trim()) {
    showMessage(name === 'Clipboard' ? 'The clipboard contains no text.' : 'This file is empty.');
    return;
  }

  if (source.format === 'mermaid') {
    const element = document.createElement('pre');
    element.textContent = diagramSource(text);
    preview.replaceChildren(element);
    await renderDiagram(element);
    return;
  }

  const html = markdown.parse(text);
  preview.innerHTML = DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
  for (const element of preview.querySelectorAll('pre[data-mermaid-source]')) {
    if (!preview.contains(element)) break;
    await renderDiagram(element);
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
    if (selection === fileSelection) {
      await showSource({ name: selected.name, text });
    }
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

  const zoomIn = event.key === '+' || (event.key === '=' && event.shiftKey);
  if ((zoomIn || event.key === '-') && zoomDiagram(preview, zoomIn ? 1 : -1, target)) {
    event.preventDefault();
  }
});

showSource(source).catch(() => showMessage('This preview could not be rendered.'));
