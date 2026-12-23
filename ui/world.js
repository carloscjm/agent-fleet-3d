// Small top-down map engine: a low-resolution canvas scaled by whole device pixels, a camera
// that pans and zooms, HTML labels pinned to the map and one dialogue box.
import { grassTile, dirtTile, sprite, BIOMES } from './pixel.js';

export const T = 16; // tile size, in map pixels
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
export const tileKey = (x, y) => `${x},${y}`;
export function hashText(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}
function noise(x, y, seed) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * paint(view): draws the scene on top of the ground; view = { g, t, x, y, w, h }, already moved to map pixels.
 * pick(x, y): what is under a map pixel. onLayout(): the size or zoom changed.
 */
export function createWorld(host, { paint, pick, onLayout, onClick, onHover }) {
  const canvas = el('canvas', 'pixels');
  const g = canvas.getContext('2d');
  const layer = el('div', 'labels');
  const talk = el('div', 'dialogue');
  talk.hidden = true;
  host.append(canvas, layer, talk);

  const cam = { x: 0, y: 0, tx: 0, ty: 0 };
  let map = { path: new Set(), todo: new Set(), clear: new Set(), biome: 0, seed: 1, w: 0, h: 0 };
  let zoom = 2; // device pixels per map pixel
  let dpr = 1;
  let rightInset = 0;
  let topInset = 0;
  let visible = true;
  let labels = [];
  let talkTop = 0;
  const scale = () => zoom / dpr; // CSS pixels per map pixel

  /** Part of the stage that no panel covers, in CSS pixels. */
  function area() {
    const { clientWidth: w, clientHeight: h } = host;
    const wide = w > 700 && rightInset > 0;
    const top = wide ? Math.max(126, topInset + 10) : 136;
    const bottom = !wide ? h * 0.4 + 24 : talk.offsetTop ? h - talk.offsetTop + 12 : 180;
    return { x: 0, y: top, w: Math.max(160, w - (wide ? rightInset : 0)), h: Math.max(120, h - top - bottom) };
  }
  function resize() {
    dpr = devicePixelRatio || 1;
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    canvas.width = Math.ceil((w * dpr) / zoom) + 1;
    canvas.height = Math.ceil((h * dpr) / zoom) + 1;
    canvas.style.width = `${canvas.width * scale()}px`;
    canvas.style.height = `${canvas.height * scale()}px`;
  }
  function setZoom(z) {
    zoom = Math.max(1, Math.min(Math.round(6 * dpr), Math.round(z)));
    resize();
  }
  /** Center a map point in the free area; a map that fits is centered whole. */
  function lookAt(x, y, now = calm) {
    const a = area();
    const s = scale();
    const vw = a.w / s;
    const vh = a.h / s;
    const cx = map.w <= vw ? map.w / 2 : Math.max(vw / 2, Math.min(map.w - vw / 2, x));
    const cy = map.h <= vh ? map.h / 2 : Math.max(vh / 2, Math.min(map.h - vh / 2, y));
    cam.tx = cx - (a.x + a.w / 2) / s;
    cam.ty = cy - (a.y + a.h / 2) / s;
    if (now) (cam.x = cam.tx), (cam.y = cam.ty);
  }
  function pan(dx, dy) {
    const m = 120;
    const a = area();
    const s = scale();
    cam.tx = Math.max(-m - a.w / s, Math.min(map.w + m, cam.tx + dx));
    cam.ty = Math.max(-m - a.h / s, Math.min(map.h + m, cam.ty + dy));
    (cam.x = cam.tx), (cam.y = cam.ty);
  }

  // ---------------------------------------------------------------- labels and dialogue
  function setLabels(list) {
    for (const l of labels) l.el.remove();
    labels = list;
    for (const l of list) layer.append(l.el);
    placeLabels(); // right away: the next frame would show them in the corner first
  }
  function placeLabels() {
    const x = Math.round(cam.x);
    const y = Math.round(cam.y);
    const s = scale();
    for (const l of labels) {
      const lx = (l.x - x) * s;
      const ly = (l.y - y) * s;
      const out = l.hidden || lx < -200 || ly < -120 || lx > host.clientWidth + 200 || ly > host.clientHeight + 120;
      l.el.style.display = out ? 'none' : '';
      if (!out) l.el.style.transform = `translate(${Math.round(lx)}px, ${Math.round(ly)}px) translate(-50%, ${l.above ? '-100%' : '0'})`;
    }
  }
  function say(title, text, meta, tone = '', extra = null) {
    talk.hidden = !title;
    talk.className = `dialogue ${tone}`;
    talk.replaceChildren();
    for (const [cls, v] of [['n', title], ['t', text], ['m', meta]]) if (v) talk.append(el('div', cls, v));
    if (extra) talk.append(extra);
    // a taller box leaves less room for the map
    if (talk.offsetTop !== talkTop) (talkTop = talk.offsetTop), visible && host.clientWidth && onLayout?.('size');
  }

  // ---------------------------------------------------------------- ground
  const night = () => {
    const forced = document.documentElement.dataset.theme;
    return forced ? forced === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  };
  let dark = night();
  const retheme = () => (dark = night());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', retheme);
  new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  function ground(x0, y0) {
    const { path, todo, clear, biome, seed } = map;
    const road = [];
    const isPath = (x, y) => path.has(tileKey(x, y));
    for (let ty = Math.floor(y0 / T); ty * T < y0 + canvas.height; ty++) {
      for (let tx = Math.floor(x0 / T); tx * T < x0 + canvas.width; tx++) {
        const px = tx * T - x0;
        const py = ty * T - y0;
        const n = noise(tx, ty, seed);
        if (isPath(tx, ty)) {
          const sides = (isPath(tx, ty - 1) ? 0 : 1) | (isPath(tx + 1, ty) ? 0 : 2) | (isPath(tx, ty + 1) ? 0 : 4) | (isPath(tx - 1, ty) ? 0 : 8);
          g.drawImage(grassTile(biome, 0), px, py);
          const gray = !!todo?.has(tileKey(tx, ty));
          const tile = dirtTile(biome, sides, n > 0.5 ? 1 : 0, gray && (dark ? 'night' : 'day'));
          road.push([tile, px, py]);
          continue;
        }
        g.drawImage(grassTile(biome, n > 0.94 ? 3 : n > 0.8 ? 1 : n > 0.6 ? 2 : 0), px, py);
        if (clear.has(tileKey(tx, ty))) continue;
        const grove = noise(tx >> 2, ty >> 2, seed + 7) > 0.55;
        const m = noise(tx, ty, seed + 13);
        if (m < (grove ? 0.6 : 0.07)) g.drawImage(sprite(BIOMES[biome].deco[Math.floor(noise(tx, ty, seed + 29) * 4)]), px, py);
      }
    }
    if (dark) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = '#7c88bc';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.globalCompositeOperation = 'source-over';
    }
    // the road keeps its own colors at night: bright where the work has been, gray ahead
    for (const [tile, px, py] of road) g.drawImage(tile, px, py);
  }

  // ---------------------------------------------------------------- pointer
  const at = (e) => {
    const r = host.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return { x, y, mx: Math.round(cam.x) + x / scale(), my: Math.round(cam.y) + y / scale() };
  };
  let down = null;
  let hover = null;
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (down) {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true;
      if (down.moved) {
        pan((down.lx - e.clientX) / scale(), (down.ly - e.clientY) / scale());
        (down.lx = e.clientX), (down.ly = e.clientY);
        onHover?.(null);
      }
      return;
    }
    const p = at(e);
    hover = pick(p.mx, p.my);
    canvas.style.cursor = hover ? 'pointer' : 'grab';
    onHover?.(hover, p);
  });
  canvas.addEventListener('pointerup', (e) => {
    const click = down && !down.moved;
    down = null;
    if (!click) return;
    const p = at(e);
    onClick?.(pick(p.mx, p.my));
  });
  canvas.addEventListener('pointercancel', () => (down = null));
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    onHover?.(null);
  });
  let wheel = 0;
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (!e.ctrlKey) return pan(e.deltaX / scale(), e.deltaY / scale());
      wheel += e.deltaY;
      if (Math.abs(wheel) < 40) return;
      const before = zoom;
      setZoom(zoom - Math.sign(wheel));
      wheel = 0;
      if (zoom !== before) onLayout?.('zoom');
    },
    { passive: false }
  );

  // ---------------------------------------------------------------- loop (30 frames a second is plenty here)
  let last = 0;
  let time = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    if (document.hidden || !visible || now - last < 32) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!calm) time += dt;
    const k = 1 - Math.exp(-dt * 7);
    cam.x += (cam.tx - cam.x) * k;
    cam.y += (cam.ty - cam.y) * k;
    const x = Math.round(cam.x);
    const y = Math.round(cam.y);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false; // resizing the canvas turns it back on
    ground(x, y);
    g.setTransform(1, 0, 0, 1, -x, -y);
    paint({ g, t: time, dt, x, y, w: canvas.width, h: canvas.height, hover });
    placeLabels();
  }
  requestAnimationFrame(loop);

  function layout() {
    resize();
    if (host.clientWidth && host.clientHeight) onLayout?.('size');
  }
  new ResizeObserver(layout).observe(host);

  return {
    area, scale, setZoom, lookAt, setLabels, say,
    ratio: () => devicePixelRatio || 1,
    setMap: (m) => (map = m),
    setInset(px, top = 0) {
      if (px === rightInset && top === topInset) return;
      rightInset = px;
      topInset = top;
      talk.style.right = `${px + 24}px`;
      layout();
    },
    setVisible(v) {
      visible = v;
      host.hidden = !v;
      if (v) layout();
    },
  };
}
