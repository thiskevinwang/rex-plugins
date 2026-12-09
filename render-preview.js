import { createHtmlRenderer, escapeHtml } from '@pierre/words/html';
import { enableZoom } from 'pele';
import { renderDiagram } from './state-palette.js';

export function createPreviewRenderer(preview) {
  const markdown = createHtmlRenderer({
    controls: false,
    lineNumbers: false,
    urlTransform: (url, key) => key === 'src' ? null : url,
    plugins: {
      renderers: [{
        language: 'mermaid',
        render: ({ code }) => `<pre class="diagram-source">${escapeHtml(code)}</pre>`,
      }],
    },
  });
  const diagrams = new Map();
  let diagramId = 0;

  function clear() {
    for (const zoom of diagrams.values()) zoom.destroy();
    diagrams.clear();
    preview.classList.remove('standalone-diagram');
    preview.replaceChildren();
  }

  function show(format, text) {
    clear();
    if (format === 'markdown' || /^(?:`{3,}|~{3,})[ \t]*mermaid(?=\s|$)/.test(text.trimStart())) {
      preview.innerHTML = markdown.render(text, false).html;
    } else {
      const source = document.createElement('pre');
      source.className = 'diagram-source';
      source.textContent = text;
      preview.append(source);
    }

    const sources = preview.querySelectorAll('.diagram-source');
    const standalone = format === 'mermaid' && sources.length === 1 && preview.childElementCount === 1;
    for (const source of sources) {
      const figure = document.createElement('figure');
      figure.className = 'diagram';
      const viewport = document.createElement('div');
      viewport.className = 'diagram-viewport';

      try {
        viewport.innerHTML = renderDiagram(source.textContent, {
          idPrefix: `diagram-${++diagramId}`,
          images: false,
        }).svg;
      } catch {
        const caption = document.createElement('figcaption');
        caption.textContent = 'This Mermaid diagram could not be rendered.';
        source.replaceWith(figure);
        figure.append(caption, source);
        continue;
      }

      figure.append(viewport);
      source.replaceWith(figure);
      if (standalone) preview.classList.add('standalone-diagram');
      diagrams.set(viewport, enableZoom(viewport, { always: true }));
    }
    return format === 'markdown' || diagrams.size > 0;
  }

  function zoom(direction, target) {
    const viewports = [...diagrams.keys()];
    const viewport = target.closest('.diagram-viewport') ??
      viewports.find((element) => element.matches(':hover')) ??
      viewports.find((element) => {
        const { top, bottom } = element.getBoundingClientRect();
        return bottom > 0 && top < window.innerHeight;
      });
    const controls = diagrams.get(viewport);
    if (!controls) return false;
    controls.zoomBy(1.25 ** direction);
    return true;
  }

  return { show, clear, zoom };
}
