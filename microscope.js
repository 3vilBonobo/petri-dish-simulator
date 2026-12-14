export function createMicroscope(canvas, changed, place) {
  const camera = { x: 0, y: 0, zoom: 1, maxZoom: 12 };
  const pointers = new Map();
  let dragged = false;

  function screen(x, y) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width, rect.height);
    return [(2 * (x - rect.left) - rect.width) / scale, (rect.height - 2 * (y - rect.top)) / scale];
  }

  function clampCenter() {
    const limit = 0.92 * (1 - 1 / camera.zoom);
    const ratio = limit / Math.max(limit, Math.hypot(camera.x, camera.y), 0.0001);
    camera.x *= ratio;
    camera.y *= ratio;
  }

  function magnify(factor, from = [0, 0], to = from) {
    const previous = camera.zoom;
    camera.zoom = Math.max(1, Math.min(camera.maxZoom, previous * factor));
    camera.x += from[0] / previous - to[0] / camera.zoom;
    camera.y += from[1] / previous - to[1] / camera.zoom;
    clampCenter();
    changed();
  }

  function apply(point = [0, 0]) {
    place(camera.x + point[0] / camera.zoom, camera.y + point[1] / camera.zoom);
  }

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    magnify(Math.exp(-event.deltaY * unit * 0.0016), screen(event.clientX, event.clientY));
  }, { passive: false });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointers.size >= 2) return;
    if (!pointers.size) dragged = false;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
    if (pointers.size === 2) dragged = true;
  });

  canvas.addEventListener('pointermove', (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const next = { x: event.clientX, y: event.clientY };
    if (!dragged && Math.hypot(next.x - previous.x, next.y - previous.y) < 5) return;
    dragged = true;
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      const before = Math.hypot(previous.x - other.x, previous.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      const from = screen((previous.x + other.x) / 2, (previous.y + other.y) / 2);
      const to = screen((next.x + other.x) / 2, (next.y + other.y) / 2);
      magnify(after / Math.max(1, before), from, to);
    } else {
      magnify(1, screen(previous.x, previous.y), screen(next.x, next.y));
    }
    pointers.set(event.pointerId, next);
  });

  canvas.addEventListener('pointerup', (event) => {
    if (!pointers.delete(event.pointerId) || dragged) return;
    apply(screen(event.clientX, event.clientY));
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (event) => pointers.delete(event.pointerId));
  }

  function fit() {
    Object.assign(camera, { x: 0, y: 0, zoom: 1 });
    changed();
  }

  canvas.addEventListener('keydown', (event) => {
    const pans = { ArrowLeft: [-0.20, 0], ArrowRight: [0.20, 0], ArrowUp: [0, 0.20], ArrowDown: [0, -0.20] };
    if (Object.hasOwn(pans, event.key)) magnify(1, pans[event.key], [0, 0]);
    else if (event.key === '+' || event.key === '=') magnify(1.35);
    else if (event.key === '-') magnify(1 / 1.35);
    else if (event.key === '0') fit();
    else if (event.key === 'Enter' || event.key === ' ') apply();
    else return;
    event.preventDefault();
  });

  return { camera, magnify, fit };
}
