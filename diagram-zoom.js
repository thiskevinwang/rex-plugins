const minimumZoom = 0.5;
const maximumZoom = 4;
const zoomStep = 0.25;
const controls = document.getElementById('diagram-controls');
const zoomHandlers = new WeakMap();

export function addDiagramControls(figure, svg) {
  figure.replaceChildren(controls.content.cloneNode(true));
  const viewport = figure.querySelector('.diagram-viewport');
  const output = figure.querySelector('output');
  const zoomIn = figure.querySelector('[data-zoom=in]');
  const zoomOut = figure.querySelector('[data-zoom=out]');
  const width = svg.viewBox.baseVal.width;
  if (width > 0) viewport.style.setProperty('--diagram-width', `${width}px`);
  viewport.append(svg);

  let zoom = 1;
  function setZoom(next, origin) {
    if (!Number.isFinite(next)) return;
    const bounded = Math.max(minimumZoom, Math.min(maximumZoom, next));
    if (bounded === zoom) return;

    const bounds = viewport.getBoundingClientRect();
    const x = origin?.clientX ?? bounds.left + viewport.clientWidth / 2;
    const y = origin?.clientY ?? bounds.top + viewport.clientHeight / 2;
    const before = svg.getBoundingClientRect();

    zoom = bounded;
    viewport.style.setProperty('--diagram-zoom', zoom);
    output.value = `${Math.round(zoom * 100)}%`;
    zoomOut.disabled = zoom === minimumZoom;
    zoomIn.disabled = zoom === maximumZoom;

    if (before.width && before.height) {
      const after = svg.getBoundingClientRect();
      viewport.scrollLeft += after.left + (x - before.left) * after.width / before.width - x;
      viewport.scrollTop += after.top + (y - before.top) * after.height / before.height - y;
    }
  }

  const step = (direction) => setZoom(zoom + direction * zoomStep);
  zoomIn.addEventListener('click', () => step(1));
  zoomOut.addEventListener('click', () => step(-1));
  zoomHandlers.set(viewport, step);

  let gesture;
  viewport.addEventListener('gesturestart', (event) => {
    event.preventDefault();
    gesture = { zoom, clientX: event.clientX, clientY: event.clientY };
  });
  viewport.addEventListener('gesturechange', (event) => {
    if (!gesture) return;
    event.preventDefault();
    setZoom(gesture.zoom * event.scale, gesture);
  });
  viewport.addEventListener('gestureend', () => { gesture = undefined; });

  viewport.addEventListener('wheel', (event) => {
    if (!event.ctrlKey || gesture) return;
    event.preventDefault();
    const unit = event.deltaMode === 0 ? 1 : event.deltaMode === 1 ? 16 : viewport.clientHeight;
    setZoom(zoom * Math.exp(-event.deltaY * unit * 0.01), event);
  }, { passive: false });
}

export function zoomDiagram(preview, direction, target) {
  const focused = target.closest('.diagram')?.querySelector('.diagram-viewport');
  const hovered = preview.querySelector('.diagram:hover .diagram-viewport');
  const visible = [...preview.querySelectorAll('.diagram-viewport')].find((viewport) => {
    const { top, bottom } = viewport.getBoundingClientRect();
    return bottom > 0 && top < window.innerHeight;
  });
  const step = zoomHandlers.get(focused ?? hovered ?? visible);
  if (!step) return false;
  step(direction);
  return true;
}
