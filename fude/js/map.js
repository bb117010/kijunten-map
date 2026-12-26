/* 地図の画面。canvasに描いて、指・マウスで動かす。
   座標は「現場の中心からのm」（x=東, y=北）。s = 1mが何pxか */
const PAL = {
  light: {
    paper: '#fbfaf5',
    ink: '#1d2733',
    halo: 'rgba(255,255,255,.94)',
    bldg: '#ece5d6',
    bldgL: '#bdae89',
    shed: '#f5eedb',
    road: '#8b939c',
    water: '#5a9bdc',
    rail: '#9a3d3d',
    lot: '#33414f',
    out: '#a9b3bd',
    tL: '#e8590c',
    tF: 'rgba(255,179,92,.55)',
    tT: '#9a3200',
    aL: '#2b6cb0',
    aF: 'rgba(156,197,238,.42)',
    aT: '#173f73',
    rF: '#e3e6ea',
    wF: '#c9e4f8',
    kp: '#0a3d91',
    soft: '#5c6875',
    raster: 0.9,
    grid: '#c2255c',
    rdN: '#b3261e',
    rdP: '#8a5a00',
    rdC: '#3f4a56'
  },
  dark: {
    paper: '#131b23',
    ink: '#e9eef3',
    halo: 'rgba(15,22,29,.92)',
    bldg: '#29323b',
    bldgL: '#57564c',
    shed: '#222a32',
    road: '#6d7a87',
    water: '#4a8fd0',
    rail: '#b86a6a',
    lot: '#aebac6',
    out: '#4b5864',
    tL: '#ff8a3d',
    tF: 'rgba(255,138,61,.30)',
    tT: '#ffc49b',
    aL: '#74b4f2',
    aF: 'rgba(86,146,212,.30)',
    aT: '#cfe6ff',
    rF: '#212b35',
    wF: '#1a3447',
    kp: '#9ec5ff',
    soft: '#93a1ae',
    raster: 0.28,
    grid: '#ff8fb8',
    rdN: '#ff9a8f',
    rdP: '#f0c65a',
    rdC: '#c5d0da'
  }
};
const TACHI_C = { '': '#c3cad1', req: '#f0b429', set: '#4f9be8', done: '#34a865', na: '#9aa3ac' };
const CHI_C = {
  宅地: '#f0a36b',
  田: '#9ccf7f',
  畑: '#d8bf62',
  山林: '#5fa76a',
  原野: '#b7c46a',
  雑種地: '#b79bd6',
  公衆用道路: '#b9c0c8',
  用悪水路: '#7fc0ea',
  水道用地: '#7fc0ea',
  ため池: '#5fa9dd',
  墓地: '#ab9a93',
  境内地: '#e08a8a',
  学校用地: '#e9c3d9',
  鉄道用地: '#8d99a6',
  公園: '#8fd3b0'
};
const QUAL = ['#4e79a7', '#f28e2b', '#59a14f', '#b07aa1', '#e15759', '#76b7b2', '#edc948', '#ff9da7', '#9c755f', '#86bcb6', '#d37295', '#499894'];
const OCOL = {
  k: 0,
  red: '#d6293e',
  green: '#1f9d55',
  blue: '#2f6fd0',
  yellow: '#b58900',
  magenta: '#c02fb0',
  cyan: '#0b93a8',
  pink: '#e2459a',
  brown: '#93703f',
  orange: '#d9730d',
  gray: '#7a858f'
};
const FONT = '"BIZ UDPGothic","Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif';

class MapView {
  constructor(cv, cb) {
    Object.assign(this, {
      cv,
      c: cv.getContext('2d'),
      cb,
      v: { x: 0, y: 0, s: 3 },
      w: 0,
      h: 0,
      dpr: 1,
      inset: { t: 0, r: 0, b: 0, l: 0 },
      base: 'map',
      cmp: null,
      show: { num: true, names: false, kp: true, line: true, around: true, road: true, grid: false, north: false },
      sel: null,
      mode: 'kind',
      data: null,
      over: [],
      tool: null,
      ms: [],
      al: null,
      img: new Map(),
      tw: new Map(),
      site: null,
      ptr: new Map(),
      live: false
    });
    this.bind();
    new ResizeObserver(() => this.resize()).observe(cv);
    this.resize();
  }
  /** 地図として描くもの（写真ではない）。線や文字の色を、地図用にする */
  static flat(id) {
    return id === 'map' || id === 'none' || id === 'osm';
  }
  /** OpenStreetMapは明るい絵なので、暗い画面でも、線と文字は明るい地図用の色にする */
  get P() {
    if (this.base === 'osm' || this.cmp?.layer === 'osm') return PAL.light;
    const t = document.documentElement.dataset.theme;
    return PAL[t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme:dark)').matches) ? 'dark' : 'light'];
  }
  resize() {
    const r = this.cv.getBoundingClientRect();
    if (!r.width) return;
    this.dpr = Math.min(3, devicePixelRatio || 1);
    this.w = r.width;
    this.h = r.height;
    this.cv.width = Math.round(r.width * this.dpr);
    this.cv.height = Math.round(r.height * this.dpr);
    if (this.pendFit) {
      const f = this.pendFit;
      this.pendFit = null;
      f();
    }
    this.redraw();
  }
  redraw() {
    if (!this.raf)
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.draw();
      });
  }
  toPx(p) {
    const { x, y, s } = this.v;
    return [(p[0] - x) * s + this.w / 2, this.h / 2 - (p[1] - y) * s];
  }
  toM(q) {
    const { x, y, s } = this.v;
    return [(q[0] - this.w / 2) / s + x, (this.h / 2 - q[1]) / s + y];
  }

  /* ---------- 現場・表示範囲 ---------- */
  setSite(s) {
    this.site = s;
    this.sel = null;
    this.ms = [];
    this.al = null;
    this.tool = null;
    this.sim = null;
    this.split = null;
    this.bp = null;
    this.lp = null;
    this.lpv = -1;
  }
  /** [x0,y0,x1,y1] が見えるように合わせる（パネルで隠れる所を避ける） */
  fit(b, pad = 24, max = 14) {
    if (!this.w) {
      this.pendFit = () => this.fit(b, pad, max);
      return;
    }
    const i = this.inset,
      w = Math.max(60, this.w - i.l - i.r - pad * 2),
      h = Math.max(60, this.h - i.t - i.b - pad * 2);
    const s = Math.min(max, w / Math.max(1, b[2] - b[0]), h / Math.max(1, b[3] - b[1])),
      cx = (b[0] + b[2]) / 2,
      cy = (b[1] + b[3]) / 2;
    this.v = { s, x: cx - (i.l - i.r) / 2 / s, y: cy + (i.t - i.b) / 2 / s };
    this.redraw();
  }
  zoom(k, q) {
    q ||= [this.inset.l + (this.w - this.inset.l - this.inset.r) / 2, this.inset.t + (this.h - this.inset.t - this.inset.b) / 2];
    const m = this.toM(q),
      s = Math.max(0.12, Math.min(160, this.v.s * k));
    this.v.s = s;
    this.v.x = m[0] - (q[0] - this.w / 2) / s;
    this.v.y = m[1] - (this.h / 2 - q[1]) / s;
    this.redraw();
    this.cb.view?.();
  }

  /* ---------- 指・マウス ---------- */
  bind() {
    const cv = this.cv,
      at = e => {
        const r = cv.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };
    let last = 0,
      lastQ = null;
    cv.addEventListener('pointerdown', e => {
      if (e.button > 1) return;
      const q = at(e);
      cv.setPointerCapture(e.pointerId);
      this.ptr.set(e.pointerId, { q, q0: q, t: performance.now(), mv: 0 });
      if (this.ptr.size === 1)
        this.grab = this.cmp && Math.abs(q[0] - this.cmp.x * this.w) < 24 ? 'cmp' : this.tool === 'align' && this.al?.drag ? 'al' : 'pan';
      else {
        this.grab = 'pinch';
        this.multi = true;
      }
    });
    cv.addEventListener('pointermove', e => {
      const p = this.ptr.get(e.pointerId),
        q = at(e);
      if (!p) {
        if (e.pointerType === 'mouse') this.cb.hover?.(q);
        return;
      }
      const d = [q[0] - p.q[0], q[1] - p.q[1]];
      p.mv = Math.max(p.mv, G.dist(q, p.q0));
      if (this.ptr.size >= 2) {
        const [a, b] = [...this.ptr.values()],
          o = a === p ? b : a,
          d0 = G.dist(p.q, o.q),
          d1 = G.dist(q, o.q),
          m0 = [(p.q[0] + o.q[0]) / 2, (p.q[1] + o.q[1]) / 2],
          m1 = [(q[0] + o.q[0]) / 2, (q[1] + o.q[1]) / 2];
        this.v.x -= (m1[0] - m0[0]) / this.v.s;
        this.v.y += (m1[1] - m0[1]) / this.v.s;
        if (d0 > 8) this.zoom(d1 / d0, m1);
      } else if (p.mv > (e.pointerType === 'mouse' ? 3 : 7) || p.go) {
        const dx = p.go ? d[0] : q[0] - p.q0[0],
          dy = p.go ? d[1] : q[1] - p.q0[1];
        p.go = true;
        if (this.grab === 'cmp') this.cmp.x = Math.max(0.04, Math.min(0.96, q[0] / this.w));
        else if (this.grab === 'al') this.cb.alMove?.(dx / this.v.s, -dy / this.v.s);
        else {
          this.v.x -= dx / this.v.s;
          this.v.y += dy / this.v.s;
          this.cb.view?.('pan');
        }
      } else if (this.ptr.size === 1) {
        return;
      }
      p.q = q;
      this.redraw();
    });
    const up = e => {
      const p = this.ptr.get(e.pointerId);
      if (!p) return;
      this.ptr.delete(e.pointerId);
      if (this.ptr.size) {
        for (const o of this.ptr.values()) {
          o.go = true;
        }
        return;
      }
      const m = this.multi;
      this.multi = false;
      if (e.type === 'pointercancel' || m || p.go || performance.now() - p.t > 700) return;
      const now = performance.now(),
        q = at(e);
      if (!this.tool && now - last < 320 && lastQ && G.dist(q, lastQ) < 28) {
        last = 0;
        this.zoom(2, q);
        return;
      }
      last = now;
      lastQ = q;
      this.tap(q);
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        this.zoom(Math.exp(-Math.max(-80, Math.min(80, e.deltaY * (e.deltaMode ? 30 : 1))) * (e.ctrlKey ? 0.012 : 0.0032)), at(e));
      },
      { passive: false }
    );
    cv.addEventListener('keydown', e => {
      const k = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[e.key];
      if (k) {
        e.preventDefault();
        this.v.x += k[0] / this.v.s;
        this.v.y -= k[1] / this.v.s;
        this.redraw();
      } else if (e.key === '+' || e.key === ';') this.zoom(1.4);
      else if (e.key === '-') this.zoom(1 / 1.4);
    });
  }
  tap(q) {
    if (this.tool === 'road') return this.cb.roadTap?.(this.toM(q));
    if (this.tool === 'measure') this.cb.measure?.(this.snap(q) || { p: this.toM(q) });
    else if (this.tool === 'align') this.cb.alTap?.(q);
    else if (this.gps && this.cb.goal?.(this.snap(q, 14))) {
      /* 目標の点を選んだ */
    } else this.cb.pick?.(this.hit(this.toM(q)));
    this.redraw();
  }
  hit(m) {
    let b = null;
    for (const l of this.site.list) {
      if (!this.show.around && !this.near.has(l.i)) continue;
      const e = l.bb;
      if (m[0] < e[0] || m[0] > e[2] || m[1] < e[1] || m[1] > e[3] || !G.inPoly(m, l.ring, l.holes)) continue;
      if (!b || (b.k !== 'lot' && l.k === 'lot') || ((b.k === 'lot') === (l.k === 'lot') && l.area < b.area)) b = l;
    }
    return b;
  }
  /** 近くの筆界点に吸いつく */
  snap(q, r = 15, ok = null) {
    let b = null,
      d = r;
    const m = this.toM(q),
      R0 = r / this.v.s;
    for (const l of this.site.list) {
      if (ok && !ok(l)) continue;
      const e = l.bb;
      if (m[0] < e[0] - R0 || m[0] > e[2] + R0 || m[1] < e[1] - R0 || m[1] > e[3] + R0) continue;
      l.ring.forEach((p, i) => {
        const t = G.dist(this.toPx(p), q);
        if (t < d) {
          d = t;
          b = { p, l, i };
        }
      });
    }
    if (!ok)
      for (const k of this.site.kpl) {
        const t = G.dist(this.toPx([k.x, k.y]), q);
        if (t < d) {
          d = t;
          b = { p: [k.x, k.y], k };
        }
      }
    return b;
  }
  get near() {
    const s = this.site;
    if (this._n?.v !== s.near.length + '|' + s.adj.length + s.target + s.id) {
      this._n = { v: s.near.length + '|' + s.adj.length + s.target + s.id, s: new Set([s.target, ...s.adj, ...s.near]) };
    }
    return this._n.s;
  }

  /* ---------- 描く ---------- */
  world(c) {
    const { x, y, s } = this.v,
      d = this.dpr;
    c.setTransform(d * s, 0, 0, -d * s, d * (this.w / 2 - x * s), d * (this.h / 2 + y * s));
  }
  px(c) {
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }
  image(src) {
    let i = this.img.get(src);
    if (this.live && i) {
      this.img.delete(src);
      if (i.ng && Date.now() - i.at > 60000) i = null;
      else this.img.set(src, i);
    }
    if (!i) {
      i = new Image();
      i.done = new Promise(r => {
        i.onload = () => {
          i.ok = true;
          this.redraw();
          r(i);
        };
        i.onerror = () => {
          i.ng = true;
          i.at = Date.now();
          if (this.live) this.redraw();
          r(null);
        };
      });
      if (/^https?:/.test(src)) {
        i.crossOrigin = 'anonymous';
        i.src = src;
      } else
        fetch(src)
          .then(r => (r.ok ? r.blob() : Promise.reject()))
          .then(b => {
            i.src = URL.createObjectURL(b);
          })
          .catch(() => {
            i.src = src;
          });
      this.img.set(src, i);
      if (this.live && this.img.size > (matchMedia('(pointer:coarse)').matches ? 240 : 500)) {
        const k = this.img.keys().next().value;
        this.img.delete(k);
      }
    }
    return i;
  }
  raster(c, L, a = 1) {
    const i = this.image(L.src);
    if (!i.ok) return false;
    const m = L.m,
      [ox, oy] = this.site.c;
    this.world(c);
    c.save();
    c.globalAlpha = a;
    c.imageSmoothingQuality = 'high';
    c.transform(m[0], m[1], m[2], m[3], m[4] - ox, m[5] - oy);
    c.drawImage(i, 0, 0);
    c.restore();
    return true;
  }
  tiles(c, id) {
    // 地理院タイル（自分のサーバーに置いた版だけで使う）
    const s = this.site;
    if (!s.geo || !s.zone) return;
    const T = { map: ['std', 'png', 18], photo: ['seamlessphoto', 'jpg', 18], y70: ['gazo1', 'jpg', 17], y60: ['ort_old10', 'png', 17] }[id];
    if (!T) return;
    const ll = Site.ll(s, [this.v.x, this.v.y]),
      mpp = 156543.034 * Math.cos((ll[0] * Math.PI) / 180),
      z = Math.max(5, Math.min(T[2], Math.round(Math.log2(mpp * this.v.s * Math.min(2, this.dpr) * 0.8)))),
      n = 2 ** z;
    const t = (la, lo) => [((lo + 180) / 360) * n, ((1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2) * n],
      C = [
        [0, 0],
        [this.w, 0],
        [0, this.h],
        [this.w, this.h]
      ].map(q => t(...Site.ll(s, this.toM(q)))),
      b = G.bbox(C);
    if ((b[2] - b[0]) * (b[3] - b[1]) > 220) return;
    const loc = (x, y) => {
      const la = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI,
        [X, Y] = G.ll2xy(la, (x / n) * 360 - 180, s.zone);
      return [Y - s.c[0], X - s.c[1]];
    };
    for (let x = Math.floor(b[0]); x <= b[2]; x++)
      for (let y = Math.floor(b[1]); y <= b[3]; y++) {
        const i = this.image(`https://cyberjapandata.gsi.go.jp/xyz/${T[0]}/${z}/${x}/${y}.${T[1]}`);
        if (!i.ok) continue;
        const o = loc(x, y),
          u = loc(x + 1, y),
          v = loc(x, y + 1);
        this.world(c);
        c.save();
        c.imageSmoothingQuality = 'high';
        c.transform((u[0] - o[0]) / 256, (u[1] - o[1]) / 256, (v[0] - o[0]) / 256, (v[1] - o[1]) / 256, o[0], o[1]);
        c.drawImage(i, 0, 0, 256.6, 256.6);
        c.restore();
      }
  }
  basePaths() {
    const b = this.site.base;
    if (this.bp || !b) return this.bp;
    const [ox, oy] = this.site.c,
      mk = (L, close) => {
        const p = new Path2D();
        for (const e of L)
          for (const r of Array.isArray(e[0]) ? e : [e]) {
            p.moveTo(r[0] - ox, r[1] - oy);
            for (let i = 2; i < r.length; i += 2) p.lineTo(r[i] - ox, r[i + 1] - oy);
            if (close) p.closePath();
          }
        return p;
      };
    let x = [Infinity, Infinity, -Infinity, -Infinity];
    for (const e of b.road)
      for (let i = 0; i < e.length; i += 2)
        x = [Math.min(x[0], e[i] - ox), Math.min(x[1], e[i + 1] - oy), Math.max(x[2], e[i] - ox), Math.max(x[3], e[i + 1] - oy)];
    return (this.bp = { bldg: mk(b.bldg, 1), shed: mk(b.shed, 1), road: mk(b.road), water: mk(b.water), rail: mk(b.rail || []), box: x });
  }
  drawBase(c, id) {
    const P = this.P,
      s = this.site;
    if (id === 'none') return;
    if (this.live) {
      if (P === PAL.dark && id === 'map') c.globalAlpha = 0.4;
      this.tiles(c, id);
      c.globalAlpha = 1;
      return;
    }
    if (id === 'osm') {
      for (const L of [s.img?.osm17, s.img?.osm]) if (L) this.raster(c, L);
      return;
    }
    if (id !== 'map') {
      if (s.img?.[id]) {
        if (s.img.z17) this.raster(c, s.img.z17, P.raster * 0.35);
        this.raster(c, s.img[id]);
      }
      return;
    }
    const B = this.basePaths();
    if (s.img?.z17) this.raster(c, s.img.z17, P.raster);
    if (!B) return;
    if (this.v.s < 0.9 && s.img?.z17) return;
    this.world(c);
    const k = 1 / this.v.s,
      f = Math.min(1.5, Math.max(0.8, this.v.s / 4)),
      b = B.box;
    c.fillStyle = P.paper;
    c.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
    this.vec = true;
  }
  drawVec(c) {
    const B = this.basePaths(),
      P = this.P;
    if (!B || !this.show.line) return;
    this.world(c);
    const k = 1 / this.v.s,
      f = Math.min(1.5, Math.max(0.8, this.v.s / 4));
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.fillStyle = P.shed;
    c.strokeStyle = P.bldgL;
    c.lineWidth = 0.7 * k * f;
    c.fill(B.shed);
    c.setLineDash([3 * k, 2 * k]);
    c.stroke(B.shed);
    c.setLineDash([]);
    c.fillStyle = P.bldg;
    c.fill(B.bldg, 'evenodd');
    c.stroke(B.bldg);
    c.strokeStyle = P.water;
    c.lineWidth = 1.3 * k * f;
    c.stroke(B.water);
    c.strokeStyle = P.road;
    c.lineWidth = 1.5 * k * f;
    c.stroke(B.road);
    c.strokeStyle = P.rail;
    c.lineWidth = 2.4 * k * f;
    c.stroke(B.rail);
  }
  lotPath(l) {
    if (!l.path) {
      const p = new Path2D();
      for (const r of [l.ring, ...l.holes]) {
        r.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])));
        p.closePath();
      }
      l.path = p;
    }
    return l.path;
  }
  groupPaths() {
    const s = this.site,
      key = s.ver + '|' + (this._n?.v || '') + this.near.size;
    if (this.lp && this.lpv === key) return this.lp;
    const o = { near: new Path2D(), out: new Path2D(), road: new Path2D(), water: new Path2D(), outR: new Path2D(), outW: new Path2D() };
    for (const l of s.list) {
      const p = this.lotPath(l),
        n = this.near.has(l.i);
      if (l.k !== 'lot') o[l.k === 'road' ? (n ? 'road' : 'outR') : n ? 'water' : 'outW'].addPath(p);
      if (Site.role(s, l) === 'o') o[n ? 'near' : 'out'].addPath(p);
    }
    this.lpv = key;
    return (this.lp = o);
  }
  /** 筆の塗り色（塗り分けの種類ごと） */
  fillOf(l) {
    const r = Site.role(this.site, l),
      P = this.P,
      d = this.data?.(l.i) || {};
    if (this.mode === 'kind') return r === 't' ? P.tF : r === 'a' ? P.aF : null;
    if (this.mode === 'tachi') return r === 't' ? P.tF : r === 'a' ? TACHI_C[d.tachi || ''] + (d.tachi ? 'b0' : '80') : null;
    if (this.mode === 'chimoku') return d.chimoku ? (CHI_C[d.chimoku] || '#e3a7c4') + 'b8' : null;
    if (this.mode === 'owner') {
      if (!d.owner) return null;
      let h = 7;
      for (const ch of d.owner.replace(/\s/g, '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
      return QUAL[h % QUAL.length] + 'a8';
    }
    return null;
  }
  text(c, s, x, y, f, col, halo, bold, rot = 0, hw = 3) {
    c.save();
    c.translate(x, y);
    if (rot) c.rotate(rot);
    c.font = `${bold ? 700 : 400} ${f}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    if (halo) {
      c.strokeStyle = halo;
      c.lineWidth = hw;
      c.strokeText(s, 0, 0);
    }
    c.fillStyle = col;
    c.fillText(s, 0, 0);
    c.restore();
  }
  tw10(s, b) {
    const k = (b ? 'b' : '') + s;
    let w = this.tw.get(k);
    if (w === undefined) {
      this.c.save();
      this.c.font = `${b ? 700 : 400} 20px ${FONT}`;
      w = this.c.measureText(s).width / 20;
      this.c.restore();
      this.tw.set(k, w);
    }
    return w;
  }

  draw() {
    const c = this.c,
      s = this.site,
      P = this.P,
      { w, h } = this;
    if (!w) return;
    this.px(c);
    c.globalAlpha = 1;
    c.setLineDash([]);
    c.fillStyle = P.paper;
    c.fillRect(0, 0, w, h);
    if (!s) return;
    const k = 1 / this.v.s,
      S = this.v.s,
      ph = !MapView.flat(this.base),
      ph2 = this.cmp && !MapView.flat(this.cmp.layer),
      cut = this.cmp ? this.cmp.x * w : 0;
    const inBase = (id, clip) => {
      c.save();
      if (clip) {
        this.px(c);
        c.beginPath();
        c.rect(clip[0], 0, clip[1] - clip[0], h);
        c.clip();
        c.fillStyle = P.paper;
        c.fillRect(clip[0], 0, clip[1] - clip[0], h);
      }
      this.vec = false;
      this.drawBase(c, id);
      if (MapView.flat(id)) {
        if (id !== 'osm') this.fills(c, false);
        if (this.vec) this.drawVec(c);
        this.fills(c, true);
      } else this.fills(c, true, true);
      c.restore();
    };
    this.obox = [];
    if (this.cmp) {
      inBase(this.cmp.layer, [0, cut]);
      inBase(this.base, [cut, w]);
    } else inBase(this.base);
    if (this.hz) HZ.draw(this, c);
    for (const o of this.over) if (o.on !== false) this.drawOver(c, o);
    this.lines(c, ph, ph2, cut);
    const isPh = x => (this.cmp && x < cut ? ph2 : ph);
    if (this.show.grid) this.drawGrid(c, isPh);
    if (this.sim) Sim.draw(this, c);
    if (this.split) Split.draw(this, c);
    if (this.show.north) this.obox.push(this.northBox());
    this.labels(c, ph, ph2, cut);
    if (this.show.north) this.drawNorth(c);
    if (this.show.grid) this.gridText(c, isPh);
    if (this.cmp) this.drawCmp(c, cut);
    if (this.tool === 'measure') this.drawMeasure(c);
    if (this.tool === 'align') this.drawAlign(c);
    if (this.gps) this.drawGps(c);
    this.drawScale(c, ph || ph2);
  }
  fills(c, main, photo) {
    const P = this.P,
      g = this.groupPaths(),
      s = this.site;
    this.world(c);
    if (!main) {
      c.globalAlpha = this.site.base ? 0.85 : 0.7;
      c.fillStyle = P.rF;
      c.fill(g.road, 'evenodd');
      c.fillStyle = P.wF;
      c.fill(g.water, 'evenodd');
      if (this.show.around) {
        c.globalAlpha *= 0.7;
        c.fillStyle = P.rF;
        c.fill(g.outR, 'evenodd');
        c.fillStyle = P.wF;
        c.fill(g.outW, 'evenodd');
      }
      c.globalAlpha = 1;
      return;
    }
    const L = this.mode === 'kind' || this.mode === 'tachi' ? [s.by.get(s.target), ...s.adj.map(i => s.by.get(i))] : s.list;
    if (photo && this.mode === 'kind') return;
    for (const l of L) {
      if (!l) continue;
      const f = this.fillOf(l);
      if (f) {
        c.fillStyle = f;
        c.fill(this.lotPath(l), 'evenodd');
      }
    }
  }
  lines(c, ph, ph2, cut) {
    const P = this.P,
      g = this.groupPaths(),
      s = this.site,
      S = this.v.s,
      k = 1 / S;
    c.lineJoin = 'round';
    const go = photo => {
      this.world(c);
      const st = (p, col, w, a = 1) => {
          c.globalAlpha = a;
          c.strokeStyle = col;
          c.lineWidth = w * k;
          c.stroke(p);
          c.globalAlpha = 1;
        },
        thin = Math.min(1, Math.max(0.45, S / 5));
      if (photo) {
        if (this.show.around) st(g.out, '#fff', 0.7, 0.38);
        st(g.near, '#0c1822', 2, 0.5 * thin);
        st(g.near, '#fff', 1, 0.55 + 0.45 * thin);
        for (const i of s.adj) {
          const l = s.by.get(i);
          if (l) {
            st(this.lotPath(l), '#0c1822', 3.4, 0.6);
          }
        }
        for (const i of s.adj) {
          const l = s.by.get(i);
          if (l) st(this.lotPath(l), '#7fd6ff', 1.9);
        }
        const t = this.lotPath(s.by.get(s.target));
        st(t, '#3a1500', 5.2);
        st(t, '#ff8a1f', 3.2);
      } else {
        if (this.show.around) st(g.out, P.out, 0.9, thin);
        st(g.near, P.lot, 1.05, 0.55 + 0.45 * thin);
        for (const i of s.adj) {
          const l = s.by.get(i);
          if (l) st(this.lotPath(l), P.aL, 1.8);
        }
        st(this.lotPath(s.by.get(s.target)), P.tL, 3);
      }
      const x = this.sel && s.by.get(this.sel);
      if (x) {
        st(this.lotPath(x), photo ? '#000' : P.paper, 6.5, 0.85);
        st(this.lotPath(x), x.i === s.target ? (photo ? '#ff8a1f' : P.tL) : photo ? '#ffe14d' : P.ink, 3.2);
      }
    };
    if (this.cmp) {
      c.save();
      this.px(c);
      c.beginPath();
      c.rect(0, 0, cut, this.h);
      c.clip();
      go(ph2);
      c.restore();
      c.save();
      this.px(c);
      c.beginPath();
      c.rect(cut, 0, this.w - cut, this.h);
      c.clip();
      go(ph);
      c.restore();
    } else go(ph);
  }
  labels(c, ph, ph2, cut) {
    const s = this.site,
      P = this.P,
      S = this.v.s,
      box = [...(this.obox || [])],
      { w, h } = this,
      tr = [this.toM([0, h]), this.toM([w, 0])];
    this.px(c);
    const isPh = x => (this.cmp && x < cut ? ph2 : ph);
    const free = r => !box.some(b => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1]),
      rb = (x, y, a, b, t) => {
        const q = Math.abs(Math.cos(t)),
          z = Math.abs(Math.sin(t)),
          u = (a * q + b * z) / 2,
          v = (a * z + b * q) / 2;
        return [x - u, y - v, x + u, y + v];
      };
    const dots = [],
      names = [];
    // 点（基準点・筆界点）
    if (this.show.kp)
      for (const q of s.kpl) {
        const p = this.toPx([q.x, q.y]);
        if (p[0] < -20 || p[0] > w + 20 || p[1] < -20 || p[1] > h + 20 || S < 0.8) continue;
        const f = isPh(p[0]);
        c.beginPath();
        const r = S > 2 ? 6 : 4;
        c.moveTo(p[0], p[1] - r);
        c.lineTo(p[0] + r * 0.9, p[1] + r * 0.6);
        c.lineTo(p[0] - r * 0.9, p[1] + r * 0.6);
        c.closePath();
        c.fillStyle = f ? '#ffe14d' : P.paper;
        c.strokeStyle = f ? '#0a2a5e' : P.kp;
        c.lineWidth = 1.6;
        c.fill();
        c.stroke();
        box.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r]);
        names.push([q.n, p, f]);
      }
    this.box = box;
    // 道路の路線名（道路の向きに合わせて。当たり判定は、文字にそって小さい四角を並べる）
    if (this.show.road && S > 1.1)
      for (const r of s.rd || []) {
        const t = Site.roadText(r, S < 2.6);
        if (!t) continue;
        const p = this.toPx(r.q),
          F = Math.min(13.5, Math.max(11, 9.5 + S * 0.5)),
          W2 = this.tw10(t, true) * F,
          an = (-r.ra * Math.PI) / 180,
          n = Math.max(1, Math.ceil(W2 / (F * 1.5)));
        if (p[0] < -W2 || p[0] > w + W2 || p[1] < -W2 || p[1] > h + W2) continue;
        let B = null,
          x = 0,
          y = 0;
        for (const d of [0, 14, -14, 28, -28, 44, -44, 62, -62, 82, -82]) {
          x = p[0] + Math.cos(an) * d;
          y = p[1] + Math.sin(an) * d;
          B = Array.from({ length: n }, (_, i) => {
            const u = ((i + 0.5) / n - 0.5) * W2;
            return rb(x + Math.cos(an) * u, y + Math.sin(an) * u, W2 / n, F * 1.1, an);
          });
          if (B.every(free)) break;
          B = null;
        }
        if (!B) continue;
        const f = isPh(x);
        box.push(...B);
        this.text(
          c,
          t,
          x,
          y,
          F,
          f ? '#fff' : r.k === '国道' ? P.rdN : r.k === '県道' ? P.rdP : P.rdC,
          f ? 'rgba(8,16,24,.88)' : P.halo,
          true,
          an,
          f ? 3.6 : 3.4
        );
      }
    // 申請地の、付け直した点名（K1、K2…）。筆の外側に大きめに。地番より先に場所を取る。外に置けないときは内側
    const x0 = s.pn && S > 3.4 && s.by.get(s.target);
    if (x0) {
      const Q = x0.ring.map(p => this.toPx(p)),
        n = Q.length,
        dot = Q.map(a => [a[0] - 4.5, a[1] - 4.5, a[0] + 4.5, a[1] + 4.5]),
        lead = [],
        cross = (a, b, u, v) => {
          const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
          return o(a, b, u) * o(a, b, v) < 0 && o(u, v, a) * o(u, v, b) < 0;
        },
        cut2 = (a, b, r) =>
          (a[0] > r[0] && a[0] < r[2] && a[1] > r[1] && a[1] < r[3]) ||
          (b[0] > r[0] && b[0] < r[2] && b[1] > r[1] && b[1] < r[3]) ||
          [
            [
              [r[0], r[1]],
              [r[2], r[1]]
            ],
            [
              [r[2], r[1]],
              [r[2], r[3]]
            ],
            [
              [r[2], r[3]],
              [r[0], r[3]]
            ],
            [
              [r[0], r[3]],
              [r[0], r[1]]
            ]
          ].some(e => cross(a, b, e[0], e[1])),
        mine = [],
        own = Site.label(x0),
        oq = this.toPx(own.p),
        oF = Math.min(19, Math.max(14, 11 + S)),
        ob = this.show.num && !this.sim?.L && !this.split ? rb(oq[0], oq[1], this.tw10(G.short(x0.n), true) * oF + 4, oF * 1.15, 0) : null,
        onNo = r => ob && r[0] < ob[2] && r[2] > ob[0] && r[1] < ob[3] && r[3] > ob[1],
        spots = this.show.num
          ? s.adj
              .map(i => s.by.get(i))
              .filter(Boolean)
              .map(l => this.toPx(Site.label(l).p))
          : [];
      Q.forEach((a, i) => {
        const to = q => {
            const d = [q[0] - a[0], q[1] - a[1]],
              L = Math.hypot(...d) || 1;
            return [d[0] / L, d[1] / L];
          },
          e = to(Q[(i - 1 + n) % n]),
          g = to(Q[(i + 1) % n]),
          F = Math.min(14.5, 10 + S * 0.5),
          t = x0.p[i] || '',
          ww = this.tw10(t, true) * F;
        let d = [-(e[0] + g[0]), -(e[1] + g[1])];
        if (Math.hypot(...d) < 0.15) d = [-g[1], g[0]];
        const L = Math.hypot(...d);
        d = [d[0] / L, d[1] / L];
        if (G.inside(this.toM([a[0] + d[0] * 5, a[1] + d[1] * 5]), x0.ring)) d = [-d[0], -d[1]];
        for (const kind of [1, 0])
          for (const [r, turn] of [
            [5, [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]],
            [14, [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]],
            [23, [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6]],
            [34, [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.6, -1.6]],
            [46, [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.6, -1.6]],
            [5, [Math.PI, 2.6, -2.6]]
          ])
            for (const dg of turn) {
              const c0 = Math.cos(dg),
                s0 = Math.sin(dg),
                w = [d[0] * c0 - d[1] * s0, d[0] * s0 + d[1] * c0],
                X = a[0] + w[0] * (r + ww / 2 + 1),
                Y = a[1] + w[1] * (r + F / 2),
                R0 = rb(X, Y, ww, F, 0);
              if (
                !free(R0) ||
                onNo(R0) ||
                (kind && spots.some(q => q[0] > R0[0] - 3 && q[0] < R0[2] + 3 && q[1] > R0[1] - 3 && q[1] < R0[3] + 3)) ||
                dot.some((q, j) => j !== i && R0[0] < q[2] && R0[2] > q[0] && R0[1] < q[3] && R0[3] > q[1]) ||
                lead.some(l => cut2(l[0], l[1], R0))
              )
                continue;
              if (r > 5) {
                const u = [Math.max(R0[0], Math.min(R0[2], a[0])), Math.max(R0[1], Math.min(R0[3], a[1]))],
                  v = [a[0] + w[0] * 4, a[1] + w[1] * 4];
                if (
                  mine.some(q => cut2(v, u, q)) ||
                  dot.some((q, j) => j !== i && G.dist(Q[j], a) > 11 && cut2(v, u, q)) ||
                  lead.some(l => cross(v, u, l[0], l[1]))
                )
                  continue;
                lead.push([v, u]);
                c.beginPath();
                c.moveTo(...v);
                c.lineTo(...u);
                c.strokeStyle = isPh(X) ? '#fff' : P.aT;
                c.lineWidth = 1;
                c.stroke();
              }
              box.push(R0);
              mine.push(R0);
              this.text(c, t, X, Y, F, isPh(X) ? '#fff' : P.aT, isPh(X) ? 'rgba(8,16,24,.88)' : P.halo, true, 0, 3.4);
              return;
            }
      });
    }
    // 地番
    const L = s.list.filter(
        l => l.bb[2] > tr[0][0] && l.bb[0] < tr[1][0] && l.bb[3] > tr[0][1] && l.bb[1] < tr[1][1] && (this.show.around || this.near.has(l.i))
      ),
      rank = l => (l.i === this.sel ? 0 : l.i === s.target ? 1 : s.adj.includes(l.i) ? 2 : this.near.has(l.i) ? 3 : 4);
    L.sort((a, b) => rank(a) - rank(b) || b.area - a.area);
    if (this.show.num)
      for (const l of L) {
        if ((this.sim?.L || this.split?.L.length) && l.i === s.target) continue; // 試算の割り方を重ねているときは、申請地の番号は出さない
        const r = rank(l),
          big = r <= 1,
          t = G.short(l.n),
          bw = this.tw10(t, big),
          A = Site.label(l),
          sizes = big
            ? [Math.min(19, Math.max(14, 11 + S)), 13]
            : r === 2
              ? [Math.min(15, Math.max(12.5, 10 + S * 0.7)), 12]
              : r === 3
                ? [Math.min(14, Math.max(11, 9 + S * 0.6)), 11]
                : [11.5];
        if (S < 1.6 && r > 2) continue;
        if (l.ang === undefined) {
          let m = 0;
          l.ang = 0;
          l.ring.forEach((p, i) => {
            const q = l.ring[(i + 1) % l.ring.length],
              d = G.dist(p, q);
            if (d > m) {
              m = d;
              l.ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
            }
          });
          if (l.ang > Math.PI / 2) l.ang -= Math.PI;
          if (l.ang <= -Math.PI / 2) l.ang += Math.PI;
        }
        const q = this.toPx(A.p);
        let ok = null;
        for (const f of sizes) {
          for (const an of [0, l.ang]) {
            const a = (bw * f) / S / 2,
              b = (f * 0.52) / S,
              co = Math.cos(an),
              si = Math.sin(an);
            if (
              [
                [-a, -b],
                [a, -b],
                [a, b],
                [-a, b],
                [0, b],
                [0, -b]
              ].every(([x, y]) => G.inPoly([A.p[0] + x * co - y * si, A.p[1] + x * si + y * co], l.ring, l.holes))
            ) {
              const R0 = rb(q[0], q[1], bw * f, f * 1.1, -an);
              if (free(R0)) {
                ok = { f, an, R0 };
                break;
              }
            }
          }
          if (ok) break;
        }
        if (!ok && r <= 2 && S > (r === 2 ? 1.3 : 0)) {
          // 入りきらない細い筆は、外に出して線でつなぐ
          const f = sizes[sizes.length - 1],
            ww = bw * f,
            T = s.by.get(s.target).ring,
            own = rb(q[0], q[1], ww, f * 1.1, 0);
          if (r <= 1 && l.i === s.target) ok = { f, an: 0, R0: own };
          else
            for (let d = 20; d < 120 && !ok; d += 10)
              for (let k = 0; k < 16; k++) {
                const t = (k * Math.PI) / 8,
                  dx = Math.cos(t) * (d + ww * 0.32),
                  dy = -Math.sin(t) * d,
                  R0 = rb(q[0] + dx, q[1] + dy, ww + 4, f * 1.25, 0);
                if (!free(R0) || R0[0] < 4 || R0[2] > w - 4 || R0[1] < 4 || R0[3] > h - 4) continue;
                if (
                  l.i !== s.target &&
                  [
                    [R0[0], R0[1]],
                    [R0[2], R0[1]],
                    [R0[2], R0[3]],
                    [R0[0], R0[3]],
                    [q[0] + dx, q[1] + dy]
                  ].some(e => G.inside(this.toM(e), T))
                )
                  continue;
                ok = { f, an: 0, R0, dx, dy, lead: true };
                break;
              }
        }
        if (!ok) continue;
        const f = isPh(q[0]),
          x = q[0] + (ok.dx || 0),
          y = q[1] + (ok.dy || 0);
        if (!(ok.R0[2] < 0 || ok.R0[0] > w || ok.R0[3] < 0 || ok.R0[1] > h)) {
          box.push(ok.R0);
          if (ok.lead) {
            const e = [Math.max(ok.R0[0], Math.min(ok.R0[2], q[0])), Math.max(ok.R0[1], Math.min(ok.R0[3], q[1]))];
            for (const [cl, lw] of [
              [f ? 'rgba(8,16,24,.8)' : P.halo, 3.6],
              [f ? '#fff' : P.ink, 1.2]
            ]) {
              c.beginPath();
              c.moveTo(q[0], q[1]);
              c.lineTo(e[0], e[1]);
              c.strokeStyle = cl;
              c.lineWidth = lw;
              c.stroke();
            }
            c.beginPath();
            c.arc(q[0], q[1], 2.2, 0, 7);
            c.fillStyle = f ? '#fff' : P.ink;
            c.fill();
          }
          this.text(
            c,
            t,
            x,
            y,
            ok.f,
            f
              ? r <= 1 && l.i === s.target
                ? '#ffd2a8'
                : r === 4
                  ? '#dfe6ec'
                  : '#fff'
              : l.i === s.target
                ? P.tT
                : r <= 2 && s.adj.includes(l.i)
                  ? P.aT
                  : r === 4
                    ? P.soft
                    : P.ink,
            f ? 'rgba(8,16,24,.85)' : P.halo,
            big,
            -ok.an,
            f ? 3.4 : 3
          );
        }
      }
    // 選んだ筆の辺長と点
    const x = s.by.get(this.sel || s.target);
    if (x && S > 2.2 && !(this.split?.L.length && x.i === s.target)) {
      const N = x.ring.length,
        col = f => (f ? '#fff' : P.ink);
      x.ring.forEach((p, i) => {
        const a = this.toPx(p);
        c.beginPath();
        c.arc(a[0], a[1], S > 5 ? 3.6 : 2.6, 0, 7);
        c.fillStyle = isPh(a[0]) ? '#fff' : P.paper;
        c.fill();
        c.strokeStyle = isPh(a[0]) ? '#111' : P.ink;
        c.lineWidth = 1.4;
        c.stroke();
      });
      if (this.sel || S > 4)
        x.ring.forEach((p, i) => {
          const j = (i + 1) % N,
            a = this.toPx(p),
            b = this.toPx(x.ring[j]),
            L2 = G.dist(a, b),
            t = G.dist(x.raw[i], x.raw[j]).toFixed(2),
            f = 12,
            ww = this.tw10(t) * f;
          if (L2 < ww + 8) return;
          let an = Math.atan2(b[1] - a[1], b[0] - a[0]);
          if (an > Math.PI / 2) an -= Math.PI;
          if (an <= -Math.PI / 2) an += Math.PI;
          const mx = (a[0] + b[0]) / 2,
            my = (a[1] + b[1]) / 2;
          let nx = -(b[1] - a[1]) / L2,
            ny = (b[0] - a[0]) / L2;
          if (G.inside(this.toM([mx + nx * 4, my + ny * 4]), x.ring)) {
            nx = -nx;
            ny = -ny;
          }
          for (const sg of [1, -1]) {
            const X = mx + nx * 10 * sg,
              Y = my + ny * 10 * sg,
              R0 = rb(X, Y, ww, f, an);
            if (free(R0)) {
              box.push(R0);
              this.text(c, t, X, Y, f, col(isPh(X)), isPh(X) ? 'rgba(8,16,24,.85)' : P.halo, false, an, 3);
              break;
            }
          }
        });
    }
    if (this.show.names && S > 7) {
      const done = new Set();
      if (x0)
        for (const p of x0.ring) {
          const a = this.toPx(p);
          done.add(Math.round(a[0]) + ',' + Math.round(a[1]));
        }
      for (const l of L)
        if (this.near.has(l.i))
          l.ring.forEach((p, i) => {
            const n = l.p[i],
              a = this.toPx(p);
            if (!n || a[0] < 0 || a[0] > w || a[1] < 0 || a[1] > h) return;
            const key = Math.round(a[0]) + ',' + Math.round(a[1]);
            if (done.has(key)) return;
            done.add(key);
            const ww = this.tw10(n) * 10.5;
            for (const [dx, dy] of [
              [0, -9],
              [0, 10],
              [ww / 2 + 6, 0],
              [-ww / 2 - 6, 0]
            ]) {
              const R0 = rb(a[0] + dx, a[1] + dy, ww, 10.5, 0);
              if (free(R0)) {
                box.push(R0);
                const f = isPh(a[0]);
                c.beginPath();
                c.arc(a[0], a[1], 1.8, 0, 7);
                c.fillStyle = f ? '#fff' : P.ink;
                c.fill();
                this.text(c, n, a[0] + dx, a[1] + dy, 10.5, f ? '#fff' : P.soft, f ? 'rgba(8,16,24,.8)' : P.halo, false, 0, 2.6);
                break;
              }
            }
          });
    }
    if (S > 2.2)
      for (const [n, p, f] of names) {
        const ww = this.tw10(n) * 11;
        for (const [dx, dy] of [
          [0, 14],
          [0, -14],
          [ww / 2 + 9, 0],
          [-ww / 2 - 9, 0]
        ]) {
          const R0 = rb(p[0] + dx, p[1] + dy, ww, 11, 0);
          if (free(R0)) {
            box.push(R0);
            this.text(c, n, p[0] + dx, p[1] + dy, 11, f ? '#ffe97a' : P.kp, f ? 'rgba(8,16,24,.85)' : P.halo, false, 0, 3);
            break;
          }
        }
      }
  }
  /** トンボ（座標の十字）。画面で90px以上あくように、間隔を切りのいい数にする。値は、公共座標の図面なら公共座標、場所を決めていない図面なら元の座標 */
  grid() {
    const s = this.site,
      S = this.v.s,
      st = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find(q => q * S >= 90) || 5000,
      a = this.toM([0, this.h]),
      b = this.toM([this.w, 0]),
      r = i => {
        const o = s.c[i],
          L = [];
        for (let v = Math.ceil((a[i] + o) / st) * st; v <= b[i] + o; v += st) L.push(v);
        return L;
      };
    return [r(0), r(1)];
  }
  drawGrid(c, isPh) {
    const [E, N] = this.grid(),
      s = this.site;
    this.px(c);
    c.lineCap = 'butt';
    for (const e of E)
      for (const n of N) {
        const [x, y] = this.toPx([e - s.c[0], n - s.c[1]]),
          f = isPh(x);
        c.beginPath();
        c.moveTo(x - 8, y);
        c.lineTo(x + 8, y);
        c.moveTo(x, y - 8);
        c.lineTo(x, y + 8);
        c.lineWidth = 3.6;
        c.strokeStyle = f ? 'rgba(8,16,24,.55)' : this.P.halo;
        c.stroke();
        c.lineWidth = 1.5;
        c.strokeStyle = f ? '#ffa8cb' : this.P.grid;
        c.stroke();
      }
  }
  gridText(c, isPh) {
    const [E, N] = this.grid(),
      s = this.site,
      i = this.inset,
      y1 = this.h - i.b - 48,
      y0 = (i.t ? i.t + 8 : 66) + (this.cmp ? 52 : 0),
      put = (t, x, y, an) => {
        const w = (this.tw10(t) * 11.5) / 2 + 3,
          r = an ? [x - 7, y - w, x + 7, y + w] : [x - w, y - 7, x + w, y + 7];
        if (r[0] < 0 || r[2] > this.w || this.box.some(b => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1])) return;
        this.box.push(r);
        const f = isPh(x);
        this.text(c, t, x, y, 11.5, f ? '#ffc4dc' : this.P.grid, f ? 'rgba(8,16,24,.85)' : this.P.halo, false, an, 3.4);
      };
    this.px(c);
    for (const n of N) {
      const y = this.toPx([0, n - s.c[1]])[1];
      if (y > y0 + 30 && y < y1 - 26) put(`X=${n}`, i.l + 11, y, -Math.PI / 2);
    }
    for (const e of E) {
      const x = this.toPx([e - s.c[0], 0])[0];
      if (x > i.l + 30) put(`Y=${e}`, x, y1, 0);
    }
  }
  /** 方位。形は「出力」で選んだもの（なしにしていても、ここでは出す） */
  northBox() {
    const x = this.inset.l + 27,
      y = this.h - this.inset.b - (this.show.grid ? 72 : 54);
    return [x - 20, y - 67, x + 20, y + 6];
  }
  drawNorth(c) {
    const id = Pdf.NORTH[Pdf.fig.north] ? Pdf.fig.north : 'duo',
      d = this.dpr,
      k = 2,
      b = this.northBox(),
      x = b[0] + 20,
      y = b[1] + 67;
    this.px(c);
    c.fillStyle = 'rgba(255,255,255,.86)';
    c.beginPath();
    c.roundRect(x - 19, y - 33 * k, 38, 35.5 * k, 7);
    c.fill();
    const pp = (this.np ||= new Pdf.CanvasPainter());
    pp.c = c;
    c.save();
    c.setTransform(d * k, 0, 0, d * k, d * x, d * y);
    Pdf.north(pp, 0, 0, 1, id);
    c.restore();
  }
  drawCmp(c, x) {
    this.px(c);
    const h = this.h,
      y = this.inset.t + (h - this.inset.t - this.inset.b) * 0.5;
    c.fillStyle = 'rgba(0,0,0,.35)';
    c.fillRect(x - 2.5, 0, 5, h);
    c.fillStyle = '#fff';
    c.fillRect(x - 1.5, 0, 3, h);
    c.beginPath();
    c.arc(x, y, 21, 0, 7);
    c.fillStyle = '#fff';
    c.shadowColor = 'rgba(0,0,0,.4)';
    c.shadowBlur = 8;
    c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = '#1d2733';
    c.lineWidth = 2.4;
    c.lineCap = c.lineJoin = 'round';
    for (const d of [-1, 1]) {
      c.beginPath();
      c.moveTo(x + d * 6, y - 6);
      c.lineTo(x + d * 12, y);
      c.lineTo(x + d * 6, y + 6);
      c.stroke();
    }
  }
  drawScale(c, ph) {
    this.px(c);
    const s = this.v.s,
      W0 = Math.min(150, this.w * 0.3);
    let m = 1;
    for (const q of [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]) if (q * s <= W0) m = q;
    const L = m * s,
      x = this.inset.l + 14,
      y = this.h - this.inset.b - 16,
      P = this.P;
    c.fillStyle = ph ? 'rgba(10,18,26,.62)' : P.halo;
    c.beginPath();
    c.roundRect(x - 7, y - 20, L + 14, 28, 6);
    c.fill();
    c.strokeStyle = ph ? '#fff' : P.ink;
    c.lineWidth = 2;
    c.lineCap = 'butt';
    c.beginPath();
    c.moveTo(x, y - 4);
    c.lineTo(x, y + 1);
    c.lineTo(x + L, y + 1);
    c.lineTo(x + L, y - 4);
    c.stroke();
    this.text(c, m < 1 ? m * 100 + 'cm' : m + 'm', x + L / 2, y - 9, 12, ph ? '#fff' : P.ink);
  }
  /* ---------- 距離測り ---------- */
  drawMeasure(c) {
    const L = this.ms;
    this.px(c);
    if (!L.length) return;
    const q = L.map(m => this.toPx(m.p));
    if (L.length > 2) {
      c.beginPath();
      q.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
      c.closePath();
      c.fillStyle = 'rgba(214,51,108,.13)';
      c.fill();
    }
    for (const [col, w] of [
      ['#fff', 5],
      ['#c2255c', 2.6]
    ]) {
      c.beginPath();
      q.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
      c.strokeStyle = col;
      c.lineWidth = w;
      c.lineJoin = 'round';
      c.stroke();
    }
    q.forEach((p, i) => {
      c.beginPath();
      c.arc(p[0], p[1], 5, 0, 7);
      c.fillStyle = L[i].l || L[i].k ? '#c2255c' : '#fff';
      c.fill();
      c.lineWidth = 2.4;
      c.strokeStyle = L[i].l || L[i].k ? '#fff' : '#c2255c';
      c.stroke();
      if (i) {
        const o = q[i - 1];
        this.text(
          c,
          this.cb.mlen(L[i - 1], L[i]).toFixed(2) + 'm',
          (p[0] + o[0]) / 2,
          (p[1] + o[1]) / 2 - 11,
          13,
          '#a61e4d',
          'rgba(255,255,255,.96)',
          true,
          0,
          4
        );
      }
    });
  }
  /* ---------- 重ねるデータ ---------- */
  prepOver(o) {
    if (o.pp) return o.pp;
    if (o.kind === 'img') return null;
    const x = R.extent(o.d),
      c0 = [(x[0] + x[2]) / 2, (x[1] + x[3]) / 2],
      g = o.d.groups.map(q => {
        const p = new Path2D();
        for (const l of q.p) l.forEach((e, i) => (i ? p.lineTo(e[0] - c0[0], e[1] - c0[1]) : p.moveTo(e[0] - c0[0], e[1] - c0[1])));
        return { p, c: q.c, d: q.d, l: q.l };
      });
    return (o.pp = { c0, g });
  }
  oCol(o, c) {
    if (o.col && o.col !== 'src') return o.col;
    return c?.[0] === '#' ? c : OCOL[c] || (this.base === 'map' || this.base === 'none' ? this.P.ink : '#1d2733');
  }
  drawOver(c, o) {
    const s = this.site,
      [ox, oy] = s.c,
      S = this.v.s,
      d = this.dpr,
      T = o.T;
    c.save();
    c.globalAlpha = o.op ?? 0.9;
    if (o.kind === 'img') {
      if (o.im) {
        this.world(c);
        c.transform(T[0], T[1], T[2], T[3], T[4] - ox, T[5] - oy);
        c.imageSmoothingQuality = 'high';
        c.drawImage(o.im, 0, 0);
      }
      c.restore();
      return;
    }
    const p = this.prepOver(o),
      sc = G.scaleOf(T),
      M = G.ap(T, p.c0),
      hid = new Set(o.hide || []);
    this.world(c);
    c.transform(T[0], T[1], T[2], T[3], M[0] - ox, M[1] - oy);
    c.lineJoin = 'round';
    const k = 1 / (S * sc);
    const ph = this.base !== 'map' && this.base !== 'none',
      lw = o.kind === 'sima' ? 2 : 1.35;
    if (ph)
      for (const g of p.g) {
        if (hid.has(g.l)) continue;
        c.strokeStyle = 'rgba(255,255,255,.78)';
        c.lineWidth = (lw + 2.4) * k;
        c.stroke(g.p);
      } // 写真の上でも見えるように白でふちどる
    for (const g of p.g) {
      if (hid.has(g.l)) continue;
      c.strokeStyle = this.oCol(o, g.c);
      c.lineWidth = (ph ? lw + 0.3 : lw) * k;
      c.setLineDash(g.d ? [6 * k, 4 * k] : []);
      c.stroke(g.p);
    }
    c.setLineDash([]);
    this.px(c);
    const AL = {
      1: ['left', 'bottom'],
      2: ['center', 'bottom'],
      3: ['right', 'bottom'],
      4: ['left', 'middle'],
      5: ['center', 'middle'],
      6: ['right', 'middle'],
      7: ['left', 'top'],
      8: ['center', 'top'],
      9: ['right', 'top']
    };
    if (o.txt !== false)
      for (const t of o.d.texts) {
        if (o.kind === 'sima') continue;
        if (hid.has(t.l)) continue;
        const hp = t.h * sc * S;
        if (hp < 6.5) continue;
        const e = G.ap(T, [t.x, t.y]),
          q = this.toPx([e[0] - ox, e[1] - oy]);
        if (q[0] < -200 || q[0] > this.w + 200 || q[1] < -200 || q[1] > this.h + 200) continue;
        const ux = T[0] * t.u[0] + T[2] * t.u[1],
          uy = T[1] * t.u[0] + T[3] * t.u[1];
        c.save();
        c.translate(q[0], q[1]);
        c.rotate(-Math.atan2(uy, ux));
        c.font = `400 ${Math.min(80, hp)}px ${FONT}`;
        [c.textAlign, c.textBaseline] = AL[t.b] || AL[1];
        c.fillStyle = this.oCol(o, t.c);
        const W1 = t.w * sc * S,
          W0 = c.measureText(t.t).width;
        if (W1 > 4 && W0 > 0) c.scale(Math.min(2, Math.max(0.3, W1 / W0)), 1);
        if (t.v === 2) {
          [...t.t].forEach((ch, i) => c.fillText(ch, 0, i * hp));
        } else c.fillText(t.t, 0, 0);
        c.restore();
      }
    const nb = [];
    for (const m of o.d.marks) {
      if (hid.has(m.l)) continue;
      const e = G.ap(T, [m.x, m.y]),
        q = this.toPx([e[0] - ox, e[1] - oy]);
      if (q[0] < -20 || q[0] > this.w + 20 || q[1] < -20 || q[1] > this.h + 20) continue;
      c.strokeStyle = c.fillStyle = this.oCol(o, m.c);
      c.lineWidth = 1.6;
      c.beginPath();
      if (o.kind === 'csv' || o.kind === 'gml') {
        c.moveTo(q[0], q[1] - 7);
        c.lineTo(q[0] + 6, q[1] + 4);
        c.lineTo(q[0] - 6, q[1] + 4);
        c.closePath();
        c.fill();
        if (o.kind === 'csv') this.obox.push([q[0] - 6, q[1] - 7, q[0] + 6, q[1] + 4]);
      } else {
        c.arc(q[0], q[1], 2.6, 0, 7);
        c.stroke();
      }
      if (o.txt === false || !m.n || S < (o.kind === 'csv' ? 1.2 : 9)) continue;
      const ww = this.tw10(m.n) * 5.75 + 2,
        bx = [q[0] - ww, q[1] - 19, q[0] + ww, q[1] - 7];
      if (nb.some(b => bx[0] < b[2] && bx[2] > b[0] && bx[1] < b[3] && bx[3] > b[1])) continue;
      nb.push(bx);
      if (o.kind === 'csv') this.obox.push(bx);
      this.text(c, m.n, q[0], q[1] - 13, 11.5, this.oCol(o, m.c), 'rgba(255,255,255,.92)', false, 0, 3);
    }
    c.restore();
  }
  overSnap(o, q, r = 16) {
    let b = null,
      d = r;
    if (o.kind === 'img') return null;
    const [ox, oy] = this.site.c,
      t = p => {
        const e = G.ap(o.T, p),
          z = G.dist(this.toPx([e[0] - ox, e[1] - oy]), q);
        if (z < d) {
          d = z;
          b = p;
        }
      };
    for (const g of o.d.groups) for (const l of g.p) for (const p of l) t(p);
    for (const m of o.d.marks) t([m.x, m.y]);
    return b;
  }
  drawAlign(c) {
    const A = this.al;
    if (!A) return;
    this.px(c);
    const [ox, oy] = this.site.c,
      loc = p => {
        const e = A.M ? G.ap(A.M, p) : p;
        return this.toPx([e[0] - ox, e[1] - oy]);
      },
      mk = (q, n, col, fill) => {
        c.beginPath();
        c.arc(q[0], q[1], 11, 0, 7);
        c.fillStyle = fill;
        c.fill();
        c.strokeStyle = col;
        c.lineWidth = 2.6;
        c.stroke();
        this.text(c, String(n), q[0], q[1] + 0.5, 12, col, null, true);
      };
    A.pairs.forEach(([a, b], i) => {
      const p = loc(G.ap(A.T, a)),
        q = loc(b);
      c.beginPath();
      c.moveTo(...p);
      c.lineTo(...q);
      c.strokeStyle = '#c2255c';
      c.lineWidth = 2;
      c.stroke();
      mk(q, i + 1, '#0b7a4b', '#fff');
      if (G.dist(p, q) > 8) {
        c.beginPath();
        c.arc(p[0], p[1], 5, 0, 7);
        c.fillStyle = '#c2255c';
        c.fill();
      }
    });
    if (A.pend) {
      const p = loc(G.ap(A.T, A.pend));
      mk(p, A.pairs.length + 1, '#c2255c', '#fff');
      c.beginPath();
      c.arc(p[0], p[1], 17, 0, 7);
      c.strokeStyle = '#c2255c';
      c.setLineDash([4, 4]);
      c.stroke();
      c.setLineDash([]);
    }
  }
  drawGps(c) {
    this.px(c);
    const g = this.gps,
      q = this.toPx(g.p),
      r = g.acc * this.v.s;
    c.beginPath();
    c.arc(q[0], q[1], r, 0, 7);
    c.fillStyle = 'rgba(37,117,252,.16)';
    c.fill();
    c.beginPath();
    c.arc(q[0], q[1], 8, 0, 7);
    c.fillStyle = '#2575fc';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#fff';
    c.stroke();
  }
}
