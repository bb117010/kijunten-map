/* 公開版（GitHub Pagesなど、自分のサーバーに置いた版）だけの機能
   1. 地理院タイル（写真・昔の写真・淡色地図）と、OpenStreetMapをどこでも表示
   2. 国土地理院の最適化ベクトルタイルから、建物・道路の線をくっきり表示（PDFにも）
   3. 住所検索と、道路の形からの自動位置合わせ
   4. 今いる場所  5. オフライン  6. はじめの画面 */
map.live = true;
Pdf.live = true;
const GSI = 'https://cyberjapandata.gsi.go.jp/xyz/',
  PMT = GSI + 'optimal_bvmap-v1/optimal_bvmap-v1.pmtiles';
const TILE = {
  map: ['pale', 'png', 18],
  z17: ['std', 'png', 17],
  photo: ['seamlessphoto', 'jpg', 18],
  y87: ['gazo4', 'jpg', 17],
  y84: ['gazo3', 'jpg', 17],
  y79: ['gazo2', 'jpg', 17],
  y70: ['gazo1', 'jpg', 17],
  y60: ['ort_old10', 'png', 17],
  y45: ['ort_USA10', 'png', 17],
  osm: ['', 'png', 19],
  osm17: ['', 'png', 18]
};
/** OpenStreetMapのタイル。きまり（https://operations.osmfoundation.org/policies/tiles/）： 出典を地図の上に出す・見ている所だけ読み込む・まとめて取っておかない。住所が変わったら、ここを直す */
const OSM = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const turl = (t, z, x, y) => (t[0] ? `${GSI}${t[0]}/${z}/${x}/${y}.${t[1]}` : OSM(z, x, y));
/** タイル(0〜1) → 現場の座標（中心からのm）。ずれを直した昔の写真（s.sh）なら、その分も動かす */
const tmat = (s, id, z, x, y) => {
  const m = MC.T(s.zone, z, x, y),
    q = [m[0], m[1], m[2], m[3], m[4] - s.c[0], m[5] - s.c[1]],
    T = s.sh?.[id];
  return T ? G.mul(T, q) : q;
};
const tcover = (s, id, b, z) => {
  const T = s.sh?.[id];
  if (T) {
    const I = G.inv(T);
    b = G.bbox(
      [
        [b[0], b[1]],
        [b[2], b[1]],
        [b[2], b[3]],
        [b[0], b[3]]
      ].map(p => G.ap(I, p))
    );
  }
  return MC.cover(s, b, z);
};
/* ---- 緯度経度 ⇄ タイルの番号 ---- */
const MC = {
  xy: (la, lo, z) => {
    const n = 2 ** z;
    return [((lo + 180) / 360) * n, ((1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2) * n];
  },
  ll: (x, y, z) => {
    const n = 2 ** z;
    return [(Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI, (x / n) * 360 - 180];
  },
  aff: new Map(),
  /** タイル(0〜1) → 平面直角の[E,N]の行列 */
  T(zone, z, x, y) {
    const k = `${zone}/${z}/${x}/${y}`;
    let a = this.aff.get(k);
    if (!a) {
      const p = (i, j) => {
          const [X, Y] = G.ll2xy(...this.ll(x + i, y + j, z), zone);
          return [Y, X];
        },
        o = p(0, 0),
        u = p(1, 0),
        v = p(0, 1),
        w = p(1, 1),
        m = q => (o[q] + u[q] + v[q] + w[q]) / 4;
      const ux = (u[0] - o[0] + w[0] - v[0]) / 2,
        uy = (u[1] - o[1] + w[1] - v[1]) / 2,
        vx = (v[0] - o[0] + w[0] - u[0]) / 2,
        vy = (v[1] - o[1] + w[1] - u[1]) / 2;
      a = [ux, uy, vx, vy, m(0) - (ux + vx) / 2, m(1) - (uy + vy) / 2];
      if (this.aff.size > 6000) this.aff.clear();
      this.aff.set(k, a);
    }
    return a;
  },
  /** 現場の四角（中心からのm）にかかるタイル */
  cover(s, b, z) {
    const C = [
        [b[0], b[1]],
        [b[2], b[1]],
        [b[0], b[3]],
        [b[2], b[3]]
      ].map(p => this.xy(...Site.ll(s, p), z)),
      q = G.bbox(C),
      out = [];
    for (let x = Math.floor(q[0]); x <= q[2]; x++) for (let y = Math.floor(q[1]); y <= q[3]; y++) out.push([x, y]);
    return out;
  },
  mpp: la => 156543.034 * Math.cos((la * Math.PI) / 180)
};

/* ================= 1. 地理院タイル・OpenStreetMap ================= */
MapView.prototype.tiles = function (c, id) {
  const s = this.site,
    t = TILE[id];
  if (!t || !s?.geo || !s.zone) return;
  const S = this.v.s,
    a = this.toM([0, this.h]),
    b = this.toM([this.w, 0]),
    la = Site.ll(s, [this.v.x, this.v.y])[0];
  const osm = !t[0],
    box = [a[0], a[1], b[0], b[1]];
  let z = Math.max(5, Math.min(t[2], Math.round(Math.log2(MC.mpp(la) * S * (osm ? Math.min(1.35, this.dpr) : Math.min(2, this.dpr)) * 0.85)))),
    L = tcover(s, id, box, z);
  while (L.length > (osm ? 70 : 160) && z > 5) L = tcover(s, id, box, --z);
  let shown = 0,
    ng = 0;
  this.world(c);
  c.imageSmoothingQuality = 'high';
  const put = (i, x, y, sx, sy, w) => {
    const m = tmat(s, id, z, x, y),
      e = 0.35 / 256;
    c.save();
    c.transform(...m);
    c.drawImage(i, sx, sy, w, w, 0, 0, 1 + e, 1 + e);
    c.restore();
  };
  for (const [x, y] of L) {
    const i = this.image(turl(t, z, x, y));
    if (i.ok) {
      put(i, x, y, 0, 0, 256);
      shown++;
      continue;
    }
    let done = false;
    for (let k = 1; k <= 4 && z - k >= 5; k++) {
      const u = turl(t, z - k, x >> k, y >> k),
        p = i.ng && k <= 2 ? this.image(u) : this.img.get(u);
      if (p?.ok) {
        const w = 256 >> k;
        put(p, x, y, (x & (2 ** k - 1)) * w, (y & (2 ** k - 1)) * w, w);
        shown++;
        done = true;
        break;
      }
      if (!p || !p.ng) {
        if (i.ng && k <= 2) break;
      }
    }
    if (!done && i.ng) ng++;
  }
  if (!shown && ng === L.length && L.length)
    this.none = navigator.onLine
      ? id === 'map' || id === 'photo' || osm
        ? '地図を読み込めない。少し待つと、もう一度読み込む'
        : 'ここには、この年代の写真がない'
      : '電波がないので表示できない。前に開いた所か、端末に入れた所なら出る';
};
/* 写真がない・電波がないときの案内 */
const noPic = h('p', { id: 'nopic', role: 'status', hidden: true });
$('#stage').append(noPic);
document.body.classList.add('live');
{
  const dw = MapView.prototype.draw;
  MapView.prototype.draw = function () {
    this.none = '';
    dw.call(this);
    if (this === map && noPic.textContent !== this.none) {
      noPic.textContent = this.none;
      noPic.hidden = !this.none;
    }
  };
}

/* ================= 2. ベクトル地図 ================= */
const VT = { on: true, fails: 0, m: new Map(), Z: 16 };
{
  const KIND = ['shed', 'bldg', 'dash', 'wall', 'water', 'road', 'rail'],
    F17 = a => a.vt_flag17 === undefined || a.vt_flag17 === 1 || a.vt_flag17 === 2;
  /** どの層を、どの線として描くか（公式スタイルの拡大時の条件にそろえた） */
  const RULE = {
    BldA: a => (a.vt_code === 3111 || a.vt_code === 3112 ? 'shed' : 'bldg'),
    StrctArea: () => 'shed',
    RdEdg: () => 'road',
    RdCompt: a => (a.vt_code === 2401 ? 'dash' : 'road'),
    RdCL: a => (a.vt_flag17 === 1 || a.vt_flag17 === 2 ? 'dash' : null),
    RailTrCL: () => 'rail',
    RailCL: a => (a.vt_flag17 === 1 || a.vt_flag17 === 2 ? 'rail' : null),
    WL: () => 'water',
    Cstline: () => 'water',
    WStrL: a => (F17(a) ? (a.vt_code === 5521 ? 'water' : 'wall') : null),
    StrctLine: () => 'wall',
    Anno: a => (a.vt_text && F17(a) ? 'text' : null)
  };
  /** Mapbox Vector Tile を読む → 種類ごとの線（0〜4096の座標） */
  VT.decode = b => {
    const out = { bldg: [], shed: [], road: [], dash: [], water: [], wall: [], rail: [], text: [], cl: [] },
      td = new TextDecoder(),
      dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let p = 0;
    const vi = () => {
        let r = 0,
          s = 1,
          x;
        do {
          x = b[p++];
          r += (x & 127) * s;
          s *= 128;
        } while (x & 128);
        return r;
      },
      each = (end, fn) => {
        while (p < end) {
          const t = vi(),
            n = t >>> 3,
            w = t & 7;
          if (w === 2) {
            const l = vi(),
              e = p + l;
            fn(n, e);
            p = e;
          } else if (w === 0) fn(n, vi());
          else if (w === 1) {
            fn(n, dv.getFloat64(p, true));
            p += 8;
          } else if (w === 5) {
            fn(n, dv.getFloat32(p, true));
            p += 4;
          } else throw new Error('地図の形式が読めない');
        }
      };
    each(b.length, (n, end) => {
      if (n !== 3) return;
      const p0 = p;
      let name = '',
        ext = 4096;
      const keys = [],
        vals = [],
        feats = [];
      each(end, (k, v) => {
        if (k === 1) name = td.decode(b.subarray(p, v));
        else if (k === 5) ext = v;
      });
      if (!RULE[name]) return;
      p = p0;
      each(end, (k, e) => {
        if (k === 2) feats.push([p, e]);
        else if (k === 3) keys.push(td.decode(b.subarray(p, e)));
        else if (k === 4) {
          let v = null;
          each(e, (q, x) => {
            v = q === 1 ? td.decode(b.subarray(p, x)) : q === 6 ? (x % 2 ? -(x + 1) / 2 : x / 2) : q === 7 ? !!x : x;
          });
          vals.push(v);
        }
      });
      const f = 4096 / ext;
      for (const [a, e] of feats) {
        p = a;
        const at = {};
        let type = 0,
          g0 = 0,
          g1 = 0;
        each(e, (k, v) => {
          if (k === 2) {
            while (p < v) {
              const i = vi(),
                j = vi();
              at[keys[i]] = vals[j];
            }
          } else if (k === 3) type = v;
          else if (k === 4) {
            g0 = p;
            g1 = v;
          }
        });
        const kind = RULE[name](at),
          cl = name === 'RdCL' && at.vt_rdctg;
        if ((!kind && !cl) || !g1) continue;
        p = g0;
        let x = 0,
          y = 0,
          cur = null;
        const rs = [];
        while (p < g1) {
          const h = vi(),
            c = h & 7,
            n2 = h >>> 3;
          if (c === 7) continue;
          for (let i = 0; i < n2; i++) {
            const dx = vi(),
              dy = vi();
            x += dx % 2 ? -(dx + 1) / 2 : dx / 2;
            y += dy % 2 ? -(dy + 1) / 2 : dy / 2;
            if (c === 1) rs.push((cur = []));
            cur.push([x * f, y * f]);
          }
        }
        if (cl) for (const r of rs) if (r.length > 1) out.cl.push({ p: r, g: at.vt_rdctg, w: at.vt_rnkwidth });
        if (!kind) continue;
        if (kind === 'text') {
          if (rs[0]) out.text.push({ t: String(at.vt_text), p: rs[0][0], c: at.vt_code });
        } else if (type === 3) {
          let e = null,
            sg = 0;
          for (const r of rs) {
            let a = 0;
            for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
            if (!a) continue;
            if (!e || Math.sign(a) === sg) {
              sg ||= Math.sign(a);
              out[kind].push((e = [r]));
            } else e.push(r);
          }
        } else for (const r of rs) if (r.length > 1) out[kind].push(type === 2 && (kind === 'bldg' || kind === 'shed') ? [r] : r);
      }
    });
    return out;
  };
  VT.tile = (x, y) => {
    const k = x + '/' + y;
    let t = VT.m.get(k);
    if (t?.st === 'ng' && Date.now() - t.at > 20000) t = null;
    if (!t) {
      t = { x, y, st: 'wait' };
      VT.m.set(k, t);
      t.done = load(t);
    }
    return t;
  };
  const load = async t => {
    const key = `vt/${t.x}/${t.y}`;
    let c = null,
      b = null;
    try {
      c = await Store.kv.get(key);
    } catch {
      /* 保存が使えなくても読み込みはできる */
    }
    if (c && Date.now() - c.t < 45 * 864e5) b = c.b;
    else
      try {
        const r = await (VT.pm ||= new pmtiles.PMTiles(PMT)).getZxy(VT.Z, t.x, t.y);
        b = r ? new Uint8Array(r.data) : new Uint8Array(0);
        VT.fails = 0;
        Store.kv.set(key, { t: Date.now(), b }).catch(() => {});
      } catch (e) {
        b = c?.b || null;
        if (!b) {
          t.st = 'ng';
          t.at = Date.now();
          VT.err = String(e?.message || e);
          if (++VT.fails >= 4 && navigator.onLine) {
            VT.on = false;
            setTimeout(() => {
              VT.on = true;
              VT.fails = 0;
              map.redraw();
            }, 60000);
          }
          map.redraw();
          return t;
        }
      }
    try {
      t.L = VT.decode(b);
      t.st = 'ok';
    } catch (e) {
      t.st = 'ng';
      t.at = Date.now() + 1e9;
      VT.err = e.message;
    }
    if (A.site?.geo) VT.bldg(A.site);
    map.redraw();
    return t;
  };
  VT.cover = (s, b) => MC.cover(s, b, VT.Z).map(([x, y]) => VT.tile(x, y));
  /** 中心から R(m) の範囲の地図がそろうまで待つ */
  VT.need = async (s, R, at = [0, 0]) => {
    const L = VT.cover(s, [at[0] - R, at[1] - R, at[0] + R, at[1] + R]);
    await Promise.race([Promise.all(L.map(t => t.done)), new Promise(r => setTimeout(r, 12000))]);
    return L;
  };
  const mat = (t, s) => {
    const m = MC.T(s.zone, VT.Z, t.x, t.y);
    return [m[0] / 4096, m[1] / 4096, m[2] / 4096, m[3] / 4096, m[4] - s.c[0], m[5] - s.c[1]];
  };
  /** タイルを8×8の区画に分けて、種類ごとの線にまとめる（見えている区画だけ描くため） */
  const cells = t => {
    if (t.g) return t.g;
    const g = new Map();
    for (const k of KIND) {
      const poly = k === 'bldg' || k === 'shed';
      for (const e of t.L[k]) {
        const R = poly ? e : [e],
          b = G.bbox(R[0]),
          i = Math.max(0, Math.min(7, (b[0] + b[2]) >> 10)) * 8 + Math.max(0, Math.min(7, (b[1] + b[3]) >> 10)),
          id = k + i;
        let q = g.get(id);
        if (!q) g.set(id, (q = { k, b: b.slice(), p: new Path2D() }));
        else {
          q.b[0] = Math.min(q.b[0], b[0]);
          q.b[1] = Math.min(q.b[1], b[1]);
          q.b[2] = Math.max(q.b[2], b[2]);
          q.b[3] = Math.max(q.b[3], b[3]);
        }
        for (const r of R) {
          r.forEach((p, n) => (n ? q.p.lineTo(p[0], p[1]) : q.p.moveTo(p[0], p[1])));
          if (poly) q.p.closePath();
        }
      }
    }
    return (t.g = [...g.values()]);
  };
  MapView.prototype.drawBase = function (c, id) {
    const dark = this.P === PAL.dark;
    this.vt = null;
    if (id === 'none') return;
    if (id !== 'map') return this.tiles(c, id);
    const s = this.site,
      use = VT.on && s.geo && this.v.s >= 0.9,
      L = use ? VT.cover(s, [...this.toM([0, this.h]), ...this.toM([this.w, 0])]) : [];
    if (!use || L.some(t => t.st !== 'ok')) {
      c.save();
      c.globalAlpha = dark ? 0.3 : 1;
      this.tiles(c, 'map');
      c.restore();
    }
    if (!use) return;
    const ok = L.filter(t => t.st === 'ok');
    for (const t of ok) {
      const m = mat(t, s);
      this.world(c);
      c.transform(...m);
      c.fillStyle = this.P.paper;
      c.fillRect(-1, -1, 4098, 4098);
    }
    this.vt = ok;
    this.vec = ok.length > 0;
  };
  /** 線と建物を、v の見え方で c に描く（w,h は画面の大きさ、d は画素の細かさ） */
  const paint = (c, tiles, s, P, v, w, h, d) => {
    const f = Math.min(1.5, Math.max(0.8, v.s / 4)),
      set = () => c.setTransform(d * v.s, 0, 0, -d * v.s, d * (w / 2 - v.x * v.s), d * (h / 2 + v.y * v.s)),
      box = [v.x - w / 2 / v.s, v.y - h / 2 / v.s, v.x + w / 2 / v.s, v.y + h / 2 / v.s];
    c.lineJoin = c.lineCap = 'round';
    for (const t of tiles) {
      const m = mat(t, s),
        I = G.inv(m),
        see = G.bbox(
          [
            [box[0], box[1]],
            [box[2], box[1]],
            [box[2], box[3]],
            [box[0], box[3]]
          ].map(p => G.ap(I, p))
        ),
        k = 1 / (v.s * Math.hypot(m[0], m[1])),
        L = cells(t).filter(q => q.b[2] >= see[0] - 20 && q.b[0] <= see[2] + 20 && q.b[3] >= see[1] - 20 && q.b[1] <= see[3] + 20),
        of = n => L.filter(q => q.k === n);
      set();
      c.save();
      c.transform(...m);
      c.beginPath();
      c.rect(-2, -2, 4100, 4100);
      c.clip();
      const st = (n, col, W, dash) => {
          c.strokeStyle = col;
          c.lineWidth = W * k * f;
          c.setLineDash(dash ? dash.map(x => x * k) : []);
          for (const q of of(n)) c.stroke(q.p);
        },
        fi = (n, col) => {
          c.fillStyle = col;
          for (const q of of(n)) c.fill(q.p);
        };
      fi('shed', P.shed);
      st('shed', P.bldgL, 0.7, [3, 2]);
      fi('bldg', P.bldg);
      st('bldg', P.bldgL, 0.8);
      st('wall', P.road, 0.8);
      st('dash', P.road, 1, [5, 4]);
      st('water', P.water, 1.4);
      st('road', P.road, 1.6);
      st('rail', P.rail, 2.4);
      c.restore();
    }
  };
  MapView.prototype.drawVec = function (c) {
    if (!this.show.line || !this.vt) return;
    const s = this.site,
      P = this.P,
      v = this.v,
      now = performance.now(),
      sig = [P === PAL.dark, s.c, s.zone, this.w, this.h, this.dpr, ...this.vt.map(t => t.x + '/' + t.y)].join();
    let K = this.pre;
    const l = this.lv;
    if (!l || l.x !== v.x || l.y !== v.y || l.s !== v.s) {
      this.lv = { ...v };
      this.vmove = now;
    }
    const ok = K && K.sig === sig,
      r = ok ? v.s / K.s : 0,
      inn = ok && Math.abs(v.x - K.x) * K.s <= K.W / 2 - this.w / 2 / r && Math.abs(v.y - K.y) * K.s <= K.H / 2 - this.h / 2 / r,
      same = ok && Math.abs(r - 1) < 1e-9 && inn,
      hold = !same && ok && r > 0.4 && r < 2.6 && now - this.vmove < 150 && (inn || K.cost > 24);
    if (!same && !hold) {
      const d = this.dpr,
        big = this.w * this.h * d * d * 1.7 < 14e6,
        W = Math.ceil(this.w * (big ? 1.36 : 1)),
        H = Math.ceil(this.h * (big ? 1.25 : 1));
      if (!K) K = this.pre = { cv: document.createElement('canvas') };
      if (K.cv.width !== Math.ceil(W * d) || K.cv.height !== Math.ceil(H * d)) {
        K.cv.width = Math.ceil(W * d);
        K.cv.height = Math.ceil(H * d);
      }
      const q = K.cv.getContext('2d');
      q.setTransform(1, 0, 0, 1, 0, 0);
      q.clearRect(0, 0, K.cv.width, K.cv.height);
      paint(q, this.vt, s, P, v, W, H, d);
      Object.assign(K, { sig, x: v.x, y: v.y, s: v.s, W, H, cost: performance.now() - now });
    }
    const z = v.s / K.s,
      d = this.dpr;
    let x = this.w / 2 + (K.x - v.x) * v.s - (K.W * z) / 2,
      y = this.h / 2 - (K.y - v.y) * v.s - (K.H * z) / 2;
    if (z === 1) {
      x = Math.round(x * d) / d;
      y = Math.round(y * d) / d;
    }
    this.px(c);
    c.drawImage(K.cv, x, y, (K.cv.width / d) * z, (K.cv.height / d) * z);
    if (hold) {
      clearTimeout(this.vtm);
      this.vtm = setTimeout(() => this.redraw(), 170);
    }
  };
  /* 地図の注記（学校名など）は、地番のじゃまにならない所だけ */
  const lb = MapView.prototype.labels;
  MapView.prototype.labels = function (c, ph, ph2, cut) {
    lb.call(this, c, ph, ph2, cut);
    if (!this.vt || ph || this.cmp || !this.show.line) return;
    this.px(c);
    const s = this.site;
    for (const t of this.vt) {
      const m = mat(t, s);
      for (const a of t.L.text) {
        if (a.p[0] < 0 || a.p[1] < 0 || a.p[0] >= 4096 || a.p[1] >= 4096 || a.t.length > 14) continue;
        const q = this.toPx(G.ap(m, a.p));
        if (q[0] < 0 || q[1] < 0 || q[0] > this.w || q[1] > this.h) continue;
        const w = (this.tw10(a.t) * 12) / 2 + 3,
          r = [q[0] - w, q[1] - 8, q[0] + w, q[1] + 8];
        if (this.box.some(b => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1])) continue;
        this.box.push(r);
        this.text(c, a.t, q[0], q[1], 12, this.P.soft, this.P.halo, false, 0, 3);
      }
    }
  };
  /** 地図の線・建物を、現場の座標（中心からのm）で取り出す */
  /** いちばん近い道路の中心線から、道路の種別を読む（国道・都道府県道・市区町村道等） */
  VT.center = (s, p) => {
    let b = null,
      m = 12;
    for (const t of VT.m.values()) {
      if (t.st !== 'ok') continue;
      const M = mat(t, s),
        i = G.ap(G.inv(M), p);
      if (i[0] < -200 || i[1] < -200 || i[0] > 4296 || i[1] > 4296) continue;
      for (const c of t.L.cl) {
        const q = c.p.map(e => G.ap(M, e));
        for (let k = 1; k < q.length; k++) {
          const [u, v] = [q[k - 1], q[k]],
            d = [v[0] - u[0], v[1] - u[1]],
            L = d[0] ** 2 + d[1] ** 2 || 1e-9,
            e = Math.max(0, Math.min(1, ((p[0] - u[0]) * d[0] + (p[1] - u[1]) * d[1]) / L)),
            z = Math.hypot(u[0] + d[0] * e - p[0], u[1] + d[1] * e - p[1]);
          if (z < m) {
            m = z;
            b = c;
          }
        }
      }
    }
    if (!b) return null;
    const l = s.city?.slice(-1);
    return {
      k:
        b.g === '国道'
          ? '国道'
          : b.g === '都道府県道'
            ? '県道'
            : b.g === '市区町村道等'
              ? /市.+区$|市$/.test(s.city)
                ? '市道'
                : l === '町'
                  ? '町道'
                  : l === '村'
                    ? '村道'
                    : ''
              : '',
      w: b.w
    };
  };
  VT.lines = (s, L, only) => {
    if (only) {
      const o = [];
      for (const t of L) {
        const m = mat(t, s);
        if (Math.abs(m[4]) > 2000 || Math.abs(m[5]) > 2000) continue;
        for (const r of t.L.road) o.push(r.map(p => G.ap(m, p)));
      }
      return o;
    }
    const lines = [],
      blds = [];
    for (const t of L) {
      if (t.st !== 'ok') continue;
      const m = mat(t, s),
        f = r => r.map(p => G.ap(m, p));
      for (const k of ['road', 'water', 'wall']) for (const r of t.L[k]) if (k !== 'wall') lines.push(f(r));
      for (const e of t.L.bldg) blds.push(f(e[0]));
    }
    return { lines, blds };
  };
  /** 地図の角（道路や建物）に吸いつく。位置合わせで使う */
  map.baseSnap = (q, r = 14) => {
    if (!map.vt) return null;
    const s = map.site,
      M = map.toM(q),
      R = r / map.v.s;
    let b = null,
      d = R;
    for (const t of map.vt) {
      const m = mat(t, s),
        i = G.ap(G.inv(m), M);
      if (i[0] < -90 || i[1] < -90 || i[0] > 4186 || i[1] > 4186) continue;
      const u = Math.hypot(m[0], m[1]),
        go = l => {
          for (const p of l) {
            const e = Math.hypot(p[0] - i[0], p[1] - i[1]) * u;
            if (e < d) {
              d = e;
              b = G.ap(m, p);
            }
          }
        };
      for (const k of ['road', 'water']) t.L[k].forEach(go);
      t.L.bldg.forEach(e => go(e[0]));
    }
    return b;
  };
  /** 筆ごとに、今の地図の建物がどれだけかかっているか（10cmごとの横線で、重なる長さを足す） */
  const spans = (R, y) => {
    const X = [];
    for (const r of R)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const a = r[j],
          b = r[i];
        if (a[1] > y !== b[1] > y) X.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
    return X.sort((a, b) => a - b);
  };
  const cut = (P, Q) => {
    const o = [];
    let i = 0,
      j = 0;
    while (i + 1 < P.length && j + 1 < Q.length) {
      const a = Math.max(P[i], Q[j]),
        b = Math.min(P[i + 1], Q[j + 1]);
      if (b > a) o.push(a, b);
      if (P[i + 1] < Q[j + 1]) i += 2;
      else j += 2;
    }
    return o;
  };
  VT.bldg = s => {
    const L = [...VT.m.values()].filter(t => t.st === 'ok'),
      key = s.ver + '|' + L.length;
    if (s.bkey === key || !s.geo) return;
    s.bkey = key;
    const B = [];
    for (const t of L) {
      const m = mat(t, s);
      if (Math.abs(m[4]) > 1500 || Math.abs(m[5]) > 1500) continue;
      const own = [
        [
          [0, 0],
          [4096, 0],
          [4096, 4096],
          [0, 4096]
        ].map(p => G.ap(m, p))
      ];
      for (const e of t.L.bldg) {
        const r = e.map(q => q.map(p => G.ap(m, p))),
          b = G.bbox(r[0]);
        if (b[0] < 160 && b[2] > -160 && b[1] < 160 && b[3] > -160) B.push({ r, b, own });
      }
    }
    if (!L.length) return;
    const near = new Set([s.target, ...s.adj, ...s.near]),
      h = 0.1;
    for (const l of s.list) {
      if (!near.has(l.i) || l.k !== 'lot') continue;
      if (VT.cover(s, l.bb).some(t => t.st !== 'ok')) continue;
      let n = 0;
      const me = [l.ring, ...(l.holes || [])];
      for (const o of B) {
        if (o.b[2] < l.bb[0] || o.b[0] > l.bb[2]) continue;
        const y1 = Math.min(o.b[3], l.bb[3]);
        for (let y = Math.max(o.b[1], l.bb[1]) + h / 2; y < y1; y += h) {
          const c = cut(cut(spans(me, y), spans(o.r, y)), spans(o.own, y));
          for (let i = 0; i < c.length; i += 2) n += c[i + 1] - c[i];
        }
      }
      l.b = Math.round(n * h);
    }
    if (A.tab === 'lot' && A.site === s) refresh();
  };
  /* PDFの背景 */
  Pdf.prep = async s => {
    if (s.geo && s.zone && VT.on) {
      const C = Site.tc(s);
      await VT.need(s, 170, C);
    }
  };
  Pdf.ready = s => {
    if (!VT.on || !s.geo) return false;
    const C = Site.tc(s);
    return VT.cover(s, [C[0] - 64, C[1] - 64, C[0] + 64, C[1] + 64]).every(t => t.st === 'ok');
  };
  Pdf.base = (pp, s, V) => {
    if (!s.geo || !VT.on) return false;
    const L = VT.cover(s, V.box);
    if (L.some(t => t.st !== 'ok')) return false;
    const k = Math.min(1, V.k / 2 + 0.25),
      hit = b => b[2] > V.box[0] && b[0] < V.box[2] && b[3] > V.box[1] && b[1] < V.box[3];
    for (const t of L) {
      const m = mat(t, s),
        f = r => r.map(p => G.ap(m, p));
      pp.clipPoly(
        [
          [0, 0],
          [4096, 0],
          [4096, 4096],
          [0, 4096]
        ].map(p => V.X(G.ap(m, p)))
      );
      const go = (kd, q, cl) => {
        for (const e of t.L[kd]) {
          const R0 = (cl ? e : [e]).map(f);
          if (hit(G.bbox(R0[0])))
            pp.path(
              R0.map(r => r.map(V.X)),
              q,
              cl
            );
        }
      };
      go('shed', { f: '#f5eedb', s: '#bdae89', w: 0.4 * k, d: [2, 1.4] }, true);
      go('bldg', { f: '#ece5d6', s: '#bdae89', w: 0.5 * k }, true);
      go('wall', { s: '#a5adb5', w: 0.6 * k }, false);
      go('dash', { s: '#8b939c', w: 0.8 * k, d: [3, 2] }, false);
      go('water', { s: '#5a9bdc', w: 0.9 * k }, false);
      go('road', { s: '#8b939c', w: 1.25 * k }, false);
      go('rail', { s: '#8b3a3a', w: 1.8 * k }, false);
      pp.unclip();
    }
    return true;
  };
}
/** 写真などを、紙の窓に合わせて並べる。1枚も無ければ null */
const liveOrtho = async (s, id, V, px) => {
  const t = TILE[id];
  if (!t || !s.geo) return null;
  const la = Site.ll(s, V.C)[0],
    ppm = px / (V.box[2] - V.box[0]);
  let z = Math.max(10, Math.min(t[2], Math.ceil(Math.log2(MC.mpp(la) * ppm) - 0.4)));
  const cv = document.createElement('canvas'),
    H2 = Math.round((px * V.h) / V.w);
  cv.width = px;
  cv.height = H2;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.fillStyle = '#fff';
  c.fillRect(0, 0, px, H2);
  c.imageSmoothingQuality = 'high';
  let got = 0;
  const wait = i => Promise.race([i.done, new Promise(r => setTimeout(() => r(null), 12000))]);
  await Promise.all(
    tcover(s, id, V.box, z).map(async ([x, y]) => {
      for (let k = 0; k <= 2; k++) {
        const i = map.image(turl(t, z - k, x >> k, y >> k));
        await wait(i);
        if (!i.ok) continue;
        const w = 256 >> k,
          m = tmat(s, id, z, x, y);
        c.setTransform(ppm * m[0], -ppm * m[1], ppm * m[2], -ppm * m[3], ppm * (m[4] - V.box[0]), ppm * (V.box[3] - m[5]));
        c.drawImage(i, (x & (2 ** k - 1)) * w, (y & (2 ** k - 1)) * w, w, w, 0, 0, 1.002, 1.002);
        got++;
        return;
      }
    })
  );
  if (!got) return null;
  if (!/^(z17|map|osm)/.test(id)) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    sharpen(c, px, H2);
  }
  return cv;
};

/* ================= 3. 場所を決める・自動で合わせる ================= */
const putSite = async (la, lo, zone) => {
  const s = A.site,
    [X, Y] = G.ll2xy(la, lo, zone),
    p = G.centroid(Site.target(s).en),
    r = v => Math.round(v * 1000) / 1000,
    t = A.tab;
  await saveSite({ T: [1, 0, 0, 1, Y - p[0], X - p[1]], geo: true, zone, c: [r(Y), r(X)], rough: true });
  await openSite(A.sid);
  A.tab = t;
  render();
  autoPlace();
};
const livePlace = first => {
  const s = A.site,
    z0 = s.zone || PREF[+String(s.code || '').slice(0, 2)] || 2,
    q = h('input', {
      id: 'pl',
      type: 'search',
      autocomplete: 'off',
      value: `${s.city}${s.town}`,
      onkeydown: e => {
        if (e.key === 'Enter') find();
      }
    }),
    zs = h(
      'select',
      { 'aria-label': '平面直角座標系' },
      G.ZONES.map((_, i) => (i ? h('option', { value: i, selected: i === z0 }, i + '系') : null))
    ),
    hits = h('div', { class: 'hits', hidden: true }),
    msg = h('p', { class: 'note', role: 'status' });
  const go = (la, lo) => {
      $('#dlg').close();
      putSite(la, lo, +zs.value);
    },
    find = async () => {
      const v = q.value.trim(),
        m = /(-?\d+\.\d+)[^\d-]+(-?\d+\.\d+)/.exec(G.z2h(v));
      if (m && +m[1] > 20 && +m[1] < 46 && +m[2] > 122 && +m[2] < 154) return go(+m[1], +m[2]);
      if (!v) return;
      msg.textContent = 'さがしている…';
      hits.hidden = true;
      try {
        const r = await fetch('https://msearch.gsi.go.jp/address-search/AddressSearch?q=' + encodeURIComponent(v)),
          L = (await r.json()).filter(e => e?.geometry?.coordinates?.length === 2).slice(0, 30);
        msg.textContent = L.length ? '近いものを選ぶ' : '見つからない。町名だけにするか、緯度・経度を入れて';
        hits.hidden = !L.length;
        hits.replaceChildren(
          ...L.map(e =>
            h('button', { onclick: () => go(e.geometry.coordinates[1], e.geometry.coordinates[0]) }, h('b', {}, String(e.properties?.title || '')))
          )
        );
      } catch {
        msg.textContent = '住所をさがせなかった。電波を確認するか、緯度・経度を入れて';
      }
    };
  dlg('場所を決める', [
    h(
      'p',
      {},
      first
        ? '任意座標の図面なので、だいたいの場所を選ぶ。そのあと、道路の形から自動で地図に合わせる。'
        : 'だいたいの場所を選ぶと、道路の形から自動で地図に合わせる。'
    ),
    h('label', { class: 'f' }, '住所（目印の名前や、Googleマップの緯度・経度でもいい）', q),
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn go', onclick: find }, 'さがす'),
      h('label', { class: 'chk', style: 'font-size:14px;white-space:nowrap;margin-left:auto' }, '座標系', zs)
    ),
    msg,
    hits
  ]);
  find();
};
/** 道路の形から合わせる。候補を見せて、選んでもらう */
let apN = 0;
const autoPlace = async () => {
  const s = A.site,
    n = ++apN;
  if (!s?.geo || s.fit === 'exact') return;
  closeTool();
  const bar = h('i'),
    t = Site.target(s),
    T1 = s.T,
    B = $('#tool');
  map.tool = 'auto';
  B.hidden = false;
  if (phone.matches) $('#panel').classList.add('off');
  inset();
  const say = (...k) => B.replaceChildren(toolHead('地図の道路に合わせる'), ...k);
  say(h('p', { class: 'do' }, '道路の形をくらべている…'), h('div', { class: 'bar' }, bar));
  const stop = () => n !== apN || map.tool !== 'auto' || A.site !== s,
    base = map.base;
  map.base = 'map';
  bases();
  let r = null,
    used = 0;
  const at = G.ap(s.T, G.centroid(t.en)),
    loc = [at[0] - s.c[0], at[1] - s.c[1]],
    c = G.centroid(t.en),
    lots = s.list.filter(l => !Site.far(s, l)).map(l => ({ k: G.kind(l.n), n: l.n, en: l.en }));
  for (const R of [150, 330]) {
    const L = await VT.need(s, R + 90, loc);
    if (stop()) return;
    if (L.some(e => e.st !== 'ok')) {
      say(
        h('p', { class: 'do' }, '地図の線を読み込めなかった'),
        h('p', {}, '電波を確認してもう一度。手で合わせることもできる。'),
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn sm', onclick: autoPlace }, 'もう一度'),
          h('button', { class: 'btn sm go', onclick: () => align('lots') }, '手で合わせる')
        )
      );
      return;
    }
    const g = VT.lines(s, L),
      sh = p => [p[0] - loc[0], p[1] - loc[1]],
      M = Fit.raster(
        g.lines.map(l => l.map(sh)),
        g.blds.map(l => l.map(sh)),
        R + 80
      );
    used = R;
    r = await Fit.auto(M, lots, c, {
      R,
      R0: r ? 150 : 0,
      old: r?.all,
      tick: v => {
        bar.style.width = v * 100 + '%';
      }
    });
    if (stop()) return;
    if (r.trust === 2) break;
  }
  if (!r.list.length) {
    say(
      h('p', { class: 'do' }, '道路に面した辺が少なくて、自動では合わせられない'),
      h('div', { class: 'row' }, h('button', { class: 'btn sm go', onclick: () => align('lots') }, '手で合わせる'))
    );
    return;
  }
  let i = 0;
  const put = T => {
      s.T = T;
      Site.place(s);
      s.fit = 'estimated';
      map.lpv = -1;
      const C = Site.center(t),
        v = map.v.s;
      map.v.x = C[0];
      map.v.y = C[1] - (map.inset.b - map.inset.t) / 2 / v;
      map.redraw();
    },
    back = () => {
      s.T = T1;
      Site.place(s);
      map.lpv = -1;
      map.redraw();
    };
  const view = () => {
    put(Fit.matrix(r.list[i].q, c, at));
    s.bkey = null;
    VT.bldg(s);
    const good = r.trust === 2 && i === 0,
      k = r.list.length;
    say(
      h('p', { class: 'do', style: good ? 'color:var(--ok)' : 'color:var(--or)' }, good ? 'たぶん合っている' : `自信なし（候補 ${i + 1} / ${k}）`),
      h(
        'p',
        {},
        good
          ? '道路と筆の並びがよく一致した。写真に切りかえて、目でも確かめて。'
          : '合っているか、写真でも確かめて。ちがったら次の候補へ。古い公図は、合っていても数mずれる。'
      ),
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            class: 'btn sm',
            onclick: () => {
              map.base = map.base === 'photo' ? 'map' : 'photo';
              bases();
            }
          },
          '写真／地図'
        ),
        k > 1
          ? h(
              'button',
              {
                class: 'btn sm',
                onclick: () => {
                  i = (i + 1) % k;
                  view();
                }
              },
              '次の候補'
            )
          : '',
        h(
          'button',
          {
            class: 'btn sm',
            onclick: () => {
              const T = s.T;
              keep(T);
              align('lots');
            }
          },
          '手で直す'
        ),
        h(
          'button',
          {
            class: 'btn sm go',
            style: 'margin-left:auto',
            onclick: async () => {
              await keep(s.T);
              closeTool();
              bases();
              await openSite(A.sid);
              toast('この位置に決めた（推定）');
            }
          },
          'この位置で決定'
        )
      )
    );
  };
  const keep = T => {
    const C = G.ap(T, c),
      q = v => Math.round(v * 1000) / 1000;
    map.autoBack = null;
    s.rough = false;
    return saveSite({ T, geo: true, zone: s.zone, c: [q(C[0]), q(C[1])], rough: null });
  };
  map.autoBack = () => {
    back();
    map.autoBack = null;
  };
  home();
  map.v.s = Math.min(map.v.s, Math.max(2.4, Math.min(map.w - map.inset.l - map.inset.r, map.h - map.inset.t - map.inset.b) / 95));
  view();
};
/* ----- 昔の写真のずれを直す： 写真と筆の同じ場所を選ぶか、指で動かす。直した分は s.sh に「中心からのm」の行列で入れる ----- */
const oldNow = () => [map.cmp?.layer, map.base].find(k => OLD.some(o => o[0] === k)),
  oldName = k => OLD.find(o => o[0] === k)?.[1] || '昔';
const alignPic = id => {
  const s = A.site,
    c = s.c;
  align('pic', { id, name: `${oldName(id)}の写真`, T: G.mul([1, 0, 0, 1, c[0], c[1]], G.mul(s.sh?.[id] || G.I, [1, 0, 0, 1, -c[0], -c[1]])) });
};
{
  const O = PANEL.over;
  PANEL.over = s => {
    const L = O(s),
      id = s.geo && oldNow();
    if (!id) return L;
    const T = s.sh?.[id] || null,
      T0 = s.sh0?.[id] || null,
      moved = JSON.stringify(T) !== JSON.stringify(T0); // T0＝現場ファイルに、はじめから入っていた直し
    L.unshift(
      h('h3', {}, `${oldName(id)}の写真のずれ`),
      h(
        'p',
        { class: 'note' },
        T
          ? `約${G.dist(G.ap(T, [0, 0]), [0, 0]).toFixed(1)}m動かして、筆に合わせてある。`
          : '昔の写真は、場所によって10mくらいずれている。道路や田んぼの形を見て、筆に合わせて動かせる。'
      ),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn', disabled: !A.ready, onclick: () => alignPic(id) }, T ? '合わせ直す' : '写真を動かして合わせる'),
        moved
          ? h(
              'button',
              {
                class: 'btn',
                onclick: () => {
                  s.sh = { ...s.sh, [id]: T0 };
                  saveSite({ sh: s.sh });
                  map.redraw();
                  render();
                  toast('元の位置に戻した');
                }
              },
              '元の位置に戻す'
            )
          : null
      )
    );
    return L;
  };
}
{
  const ct = closeTool;
  closeTool = () => {
    if (map.tool === 'auto') {
      apN++;
      map.autoBack?.();
    }
    ct();
  };
}
{
  const O = PANEL.over;
  PANEL.over = s => {
    const L = O(s);
    if (s.fit !== 'exact' && s.geo) L.splice(L.length - 1, 0, h('button', { class: 'btn go', onclick: autoPlace }, '道路の形から自動で合わせる'));
    return L;
  };
}

/* ================= 街区基準点： 同じサイトに置いた「基準点マップ」で保存した点を重ねる =================
   基準点マップの保存（IndexedDB の KijuntenDB）を読むだけ。無いときに、からの保存場所を作ってしまわないよう、すぐ取りやめる */
const KJ = {
  url: 'https://bb117010.github.io/kijunten-map/',
  name: '街区基準点.csv',
  type: {
    S: '三角点',
    T: '多角点',
    H: '補助基準点',
    S_S: '三角点節点',
    T_S: '多角点節点',
    TH: '補助基準点',
    TT: '多角点',
    TKT: '多角点',
    TKS: '三角点',
    SIM: '測量点'
  }
};
KJ.open = () =>
  new Promise(ok => {
    try {
      const r = indexedDB.open('KijuntenDB');
      r.onupgradeneeded = () => r.transaction.abort();
      r.onsuccess = () => {
        if (r.result.objectStoreNames.contains('points')) ok(r.result);
        else {
          r.result.close();
          ok(null);
        }
      };
      r.onerror = e => {
        e.preventDefault();
        ok(null);
      };
    } catch {
      ok(null);
    }
  });
KJ.look = async () => {
  const d = await KJ.open(),
    old = KJ.has;
  KJ.has = !!d;
  d?.close();
  if (old !== KJ.has && A.site && A.tab === 'over') refresh();
};
KJ.near = async (s, say) => {
  const db = await KJ.open();
  if (!db) return null;
  const C = Site.tc(s),
    [la, lo] = Site.ll(s, C),
    dy = 1500 / 111000,
    dx = dy / Math.cos((la * Math.PI) / 180),
    L = [];
  let n = 0;
  try {
    await new Promise((ok, ng) => {
      const q = db.transaction('points').objectStore('points').openCursor();
      q.onsuccess = () => {
        const c = q.result;
        if (!c) return ok();
        for (const p of c.value.pts || []) {
          n++;
          if (!p.abandoned && Math.abs(p.lat - la) < dy && Math.abs(p.lng - lo) < dx) L.push(p);
        }
        say?.(`${G.fmt(n, 0)}点を確認中`);
        c.continue();
      };
      q.onerror = () => ng(q.error);
    });
  } finally {
    db.close();
  }
  const o = L.map(p => {
      const [X, Y] = p.sys === s.zone && isFinite(p.px) && isFinite(p.py) ? [+p.px, +p.py] : G.ll2xy(p.lat, p.lng, s.zone),
        q = [Y - s.c[0], X - s.c[1]];
      return { n: String(p.name || p.code || '点'), t: KJ.type[p.type] || '', X, Y, d: G.dist(q, C), dir: dir8(q[0] - C[0], q[1] - C[1]) };
    }).sort((a, b) => a.d - b.d),
    r = o.filter(p => p.d <= 300);
  return r.length >= 3 ? r : o.slice(0, 5);
};
const addKijun = b =>
  run(b, async say => {
    const s = A.site,
      L = await KJ.near(s, say);
    if (!L) throw new Error('基準点マップの保存が見つからない。基準点マップで点を読み込んで「保存」してから');
    if (!L.length) throw new Error('基準点マップに保存した点の中に、この現場から1.5km以内の点がない');
    map.over.filter(o => o.name === KJ.name).forEach(delOver);
    const q = v => `"${v.replace(/"/g, '""')}"`;
    await addOver([new File(['点名,X座標,Y座標,種別\n' + L.map(p => [q(p.n), p.X.toFixed(3), p.Y.toFixed(3), q(p.t)].join()).join('\n')], KJ.name)]);
    toast(`街区基準点を${L.length}点重ねた。いちばん近いのは ${L[0].n}（申請地の真ん中から${Math.round(L[0].d)}m・${L[0].dir}）`, 5500);
  });
KJ.look();
addEventListener('focus', KJ.look);
{
  const O = PANEL.over;
  PANEL.over = s => {
    const L = O(s),
      i = L.findIndex(e => e?.textContent === '地図に出すもの');
    L.splice(
      i < 0 ? 1 : i,
      0,
      h('h3', {}, '街区基準点'),
      KJ.has
        ? h('p', { class: 'note' }, '基準点マップで保存した点のうち、この現場のまわり300mの点を重ねる。')
        : h(
            'p',
            { class: 'note' },
            h('a', { href: KJ.url, target: '_blank', rel: 'noopener' }, '基準点マップ'),
            'で点を読み込んで保存しておくと（同じブラウザで）、ここから重ねられる。CSVやSIMAに書き出して、上の「ファイルを選ぶ」に入れてもいい。'
          ),
      KJ.has
        ? h('div', { class: 'row' }, h('button', { class: 'btn', disabled: !s.geo, onclick: e => addKijun(e.currentTarget) }, '街区基準点を重ねる'))
        : null
    );
    return L;
  };
}

/* ================= 4. 今いる場所 ================= */
const DIR8 = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'],
  dir8 = (dx, dy) => DIR8[Math.round((((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360) / 45) % 8];
let gpsId = null,
  gGoal = null;
const gpsBar = h('div', { id: 'gps', hidden: true, role: 'status' });
$('#stage').append(gpsBar);
const gpsGoal = n => {
  if (!n) return false;
  gGoal = { sid: A.sid, p: n.p, n: n.l ? n.l.p[n.i] || `点${n.i + 1}` : n.k.n };
  map.goal = n.p;
  gpsShow();
  map.redraw();
  return true;
};
const gpsShow = () => {
  const g = map.gps,
    s = A.site;
  gpsBar.hidden = !g || !s;
  if (!g || !s) return;
  const near = s.list.filter(l => map.near.has(l.i));
  let b = null,
    d = Infinity;
  for (const l of near)
    l.ring.forEach((p, i) => {
      const e = G.dist(p, g.p);
      if (e < d) {
        d = e;
        b = [l, i];
      }
    });
  const inn = near.filter(l => G.inPoly(g.p, l.ring, l.holes)).sort((a, c) => a.area - c.area)[0],
    goal = gGoal?.sid === A.sid ? gGoal : null,
    to = goal ? { n: goal.n, p: goal.p } : b && d < 200 ? { n: b[0].p[b[1]] || `${b[0].n}の点${b[1] + 1}`, p: b[0].ring[b[1]] } : null;
  if (!goal) map.goal = to?.p || null;
  gpsBar.replaceChildren(
    h('b', {}, inn ? `${inn.n} の中` : d > 2000 ? `現場まで ${(G.dist(g.p, Site.tc(s)) / 1000).toFixed(1)}km` : '筆の外'),
    h('span', {}, `誤差 ±${Math.round(g.acc)}m${s.fit === 'exact' ? '' : '＋図面の置き方のずれ'}`),
    to
      ? h('span', {}, `${goal ? '目標' : '近い点'} ${to.n} まで ${G.dist(to.p, g.p).toFixed(1)}m（${dir8(to.p[0] - g.p[0], to.p[1] - g.p[1])}）`)
      : '',
    goal
      ? h(
          'button',
          {
            onclick: () => {
              gGoal = null;
              gpsShow();
              map.redraw();
            }
          },
          '目標をやめる'
        )
      : ''
  );
};
map.near2 = null;
{
  const dg = MapView.prototype.drawGps;
  MapView.prototype.drawGps = function (c) {
    const g = this.gps,
      q = this.toPx(g.p);
    this.px(c);
    if (this.goal) {
      const e = this.toPx(this.goal);
      c.beginPath();
      c.moveTo(...q);
      c.lineTo(...e);
      c.setLineDash([7, 5]);
      c.strokeStyle = '#fff';
      c.lineWidth = 5;
      c.stroke();
      c.strokeStyle = '#2575fc';
      c.lineWidth = 2.4;
      c.stroke();
      c.setLineDash([]);
      c.beginPath();
      c.arc(e[0], e[1], 8, 0, 7);
      c.lineWidth = 3;
      c.strokeStyle = '#2575fc';
      c.stroke();
    }
    if (g.head != null) {
      const a = (g.head * Math.PI) / 180;
      c.save();
      c.translate(...q);
      c.rotate(a);
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 44, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
      c.closePath();
      c.fillStyle = 'rgba(37,117,252,.3)';
      c.fill();
      c.restore();
    }
    dg.call(this, c);
  };
}
const headOn = () => {
  const on = e => {
    let a = null;
    if (e.webkitCompassHeading != null) a = e.webkitCompassHeading;
    else if (e.absolute && e.alpha != null) a = 360 - e.alpha + (screen.orientation?.angle || 0);
    if (a == null || !map.gps) return;
    const n = (a + 360) % 360;
    if (map.gps.head != null && Math.abs(((n - map.gps.head + 540) % 360) - 180) < 3) return;
    map.gps.head = map.head = n;
    map.redraw();
  };
  if (headOn.on) return;
  headOn.on = true;
  const add = () => {
    addEventListener('deviceorientationabsolute', on);
    addEventListener('deviceorientation', on);
  };
  try {
    const P = window.DeviceOrientationEvent?.requestPermission;
    P
      ? DeviceOrientationEvent.requestPermission().then(
          r => {
            if (r === 'granted') add();
          },
          () => {}
        )
      : add();
  } catch {
    /* 向きは出さない */
  }
};
const gpsOff = () => {
  if (gpsId !== null) navigator.geolocation.clearWatch(gpsId);
  gpsId = null;
  map.gps = null;
  map.goal = null;
  gGoal = null;
  A.follow = false;
  $('#bGps').setAttribute('aria-pressed', 'false');
  gpsShow();
  map.redraw();
};
if (navigator.geolocation) {
  const b = $('#bGps'),
    put = p => {
      const s = A.site;
      if (!s?.geo) return;
      const [X, Y] = G.ll2xy(p.coords.latitude, p.coords.longitude, s.zone);
      map.gps = { p: [Y - s.c[0], X - s.c[1]], acc: p.coords.accuracy, head: map.head ?? null };
      if (A.follow) {
        const i = map.inset;
        map.v.x = map.gps.p[0];
        map.v.y = map.gps.p[1] - (i.b - i.t) / 2 / map.v.s;
      }
      gpsShow();
      map.redraw();
    };
  b.hidden = false;
  b.onclick = () => {
    if (gpsId !== null) {
      if (A.follow) return gpsOff();
      A.follow = true;
      if (map.gps) {
        const i = map.inset;
        map.v.x = map.gps.p[0];
        map.v.y = map.gps.p[1] - (i.b - i.t) / 2 / map.v.s;
        map.redraw();
      }
      return;
    }
    if (!A.site?.geo) return toast('先に「重ねる」で場所を決めて');
    headOn();
    A.follow = true;
    b.setAttribute('aria-pressed', 'true');
    toast('今いる場所をさがしている…');
    if (map.v.s < 3) map.v.s = 5;
    gpsId = navigator.geolocation.watchPosition(
      p => {
        A.last = p;
        put(p);
      },
      e => {
        if (e.code === 1) {
          toast('位置情報が許可されていない。ブラウザの設定で許可して', 4500);
          return gpsOff();
        }
        if (!A.last || Date.now() - A.last.timestamp > 60000) toast('場所が分からない。空が見える所で少し待って');
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 }
    );
  };
  map.onSite = () => {
    gGoal = null;
    map.goal = null;
    if (gpsId !== null && A.last) put(A.last);
  };
}
{
  const ss = map.setSite.bind(map);
  let asked = false;
  map.setSite = s => {
    ss(s);
    if (!asked) {
      asked = true;
      try {
        navigator.storage?.persist?.()?.catch(() => {});
      } catch {
        /* 頼めなくても動く */
      }
    }
    map.onSite?.();
    setTimeout(() => {
      if (A.site === s) VT.bldg(s);
    }, 30);
    setTimeout(() => {
      if (A.site === s) healArea(s);
    }, 4000);
  };
}

/* ================= 5. オフライン ================= */
const TC = 'fude-tiles-1';
const areaOf = s => {
  const C = Site.tc(s),
    U = [];
  for (const [id, R] of [
    ['photo', 130],
    ['map', 130],
    ['y70', 110],
    ['y60', 110],
    ['y87', 110]
  ]) {
    const t = TILE[id];
    for (let z = t[2]; z >= t[2] - 2; z--) for (const [x, y] of MC.cover(s, [C[0] - R, C[1] - R, C[0] + R, C[1] + R], z)) U.push(turl(t, z, x, y));
  }
  return U;
};
const fillArea = async (s, U, say) => {
  await VT.need(s, 260, Site.tc(s));
  const c = await caches.open(TC);
  let n = 0,
    ok = 0;
  const one = async u => {
    try {
      if (await c.match(u)) ok++;
      else {
        const r = await fetch(u, { mode: 'cors' });
        if (r.ok) {
          await c.put(u, r);
          ok++;
        }
      }
    } catch {
      /* 電波がないときはとばす */
    }
    say?.(`保存中 ${Math.round((++n / U.length) * 100)}%`);
  };
  const Q = U.slice();
  await Promise.all(
    [1, 2, 3, 4].map(async () => {
      while (Q.length) await one(Q.shift());
    })
  );
  return ok;
};
const saveArea = b =>
  run(b, async say => {
    const s = A.site;
    if (!s?.geo) throw new Error('先に「重ねる」で場所を決めて');
    if (!window.caches) throw new Error('このブラウザでは使えない（httpsで開くと使える）');
    const ok = await fillArea(s, areaOf(s), say);
    if (ok) await Store.kv.set('keep/' + A.sid, { at: Date.now(), n: ok });
    toast(ok ? `この現場のまわりを端末に入れた（${ok}枚）。電波がなくても見られる` : '保存できなかった。電波を確認して', 4500);
  });
/** 入れておいた地図が消えていたら（ほかのアプリの更新・位置の直しなど）、つながっているうちに入れ直す */
const healArea = async s => {
  try {
    if (!s?.geo || !navigator.onLine || !window.caches || !(await Store.kv.get('keep/' + s.id))) return;
    const U = areaOf(s),
      c = await caches.open(TC);
    if ((await c.match(U[0])) && (await c.match(U[U.length >> 1]))) return;
    await fillArea(s, U);
  } catch {
    /* 次に開いたときにもう一度 */
  }
};
{
  const O = PANEL.out;
  PANEL.out = s => {
    const L = O(s);
    L.at(-1)
      .querySelector('#fd-src')
      .before(
        fold(
          'off',
          '電波のない所で使う',
          '地図と写真を端末に入れておく',
          h(
            'p',
            { class: 'note' },
            'この現場のまわり130mの地図・写真・昔の写真を、端末に入れておく（国土地理院の分。OSMは、まとめて取っておくのが禁止なので入らない）。'
          ),
          h('div', { class: 'row' }, h('button', { class: 'btn', disabled: !s.geo, onclick: e => saveArea(e.currentTarget) }, '端末に入れておく'))
        )
      );
    return L;
  };
}
if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
  navigator.serviceWorker
    .register('sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(r => r.active?.postMessage('fill'))
    .catch(() => {});

/* ================= 6. はじめの画面・アプリとして入れる ================= */
/** iPhoneでホーム画面から開いたときは、共有の画面から「ファイルに保存」や送信をしてもらう */
const MIME = {
  pdf: 'application/pdf',
  zip: 'application/zip',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  ics: 'text/calendar',
  json: 'application/json',
  png: 'image/png'
};
const shareFile = (name, data) => {
  if (!navigator.standalone || !navigator.canShare) return false;
  const f = new File([data], name, { type: MIME[name.split('.').pop()] || 'application/octet-stream' });
  if (!navigator.canShare({ files: [f] })) return false;
  const b = h(
    'button',
    {
      class: 'btn go',
      onclick: async () => {
        try {
          await navigator.share({ files: [f] });
          $('#dlg').close();
        } catch (e) {
          if (e?.name !== 'AbortError') toast('保存できなかった');
        }
      }
    },
    '保存・送る'
  );
  dlg('できた', [h('p', {}, name), h('div', { class: 'row' }, b), h('p', { class: 'note' }, '「ファイルに保存」を選ぶと、このiPhoneに残る。')]);
  b.focus();
  return true;
};
const welcome = () => {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent),
    app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  $('#load').hidden = false;
  $('#load').replaceChildren(
    h(
      'div',
      { class: 'wel' },
      h('h2', {}, '地図XMLを入れて、地番を打つだけ'),
      h(
        'p',
        {},
        '法務省の登記所備付地図データから、申請地・隣接・まわりの筆を取り出して、今の地図と航空写真に重ねる。SIMA・PDF・Excelもその場で作れる。'
      ),
      h('div', { class: 'row' }, h('button', { class: 'btn go', onclick: () => newSite() }, ic('plus'), '地図XMLから始める'), siteBtn()),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn', onclick: () => vaultDlg() }, ic('key'), '合言葉で開く'),
        h('button', { class: 'btn', onclick: pasteSites }, ic('copy'), 'コピーした現場を貼りつける')
      ),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn sm', onclick: openSample }, '見本の現場を見る'),
        h('button', { class: 'btn sm', onclick: helpDlg }, '使い方')
      ),
      h(
        'p',
        { class: 'note' },
        '地図XMLは、',
        lk(LNK.xml(''), 'G空間情報センター'),
        'から市区町村ごとに無料で取れる（ログインがいる）。落としたzipは、開かずにそのまま入れればいい。',
        lk(LNK.moj, '法務省の説明')
      ),
      h(
        'p',
        { class: 'note' },
        '入れたデータは、この端末の中だけに保存する。どこにも送らない（地図の画像だけ、国土地理院か、選んだときはOpenStreetMapから読み込む）。'
      ),
      ios && !app
        ? h(
            'p',
            { class: 'note', style: 'border-left:4px solid var(--or);padding-left:11px' },
            h('b', {}, 'iPhoneは、先にホーム画面に追加　'),
            '共有ボタン →「ホーム画面に追加」。できたアイコンから開いて使う。Safariのままだと、しばらく開かないと保存が消えることがある。'
          )
        : null
    )
  );
};
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  const b = $('#inst');
  b.hidden = false;
  b.onclick = async () => {
    b.hidden = true;
    await e.prompt();
  };
});
addEventListener('appinstalled', () => {
  $('#inst').hidden = true;
});
addEventListener('online', () => {
  VT.on = true;
  VT.fails = 0;
  for (const [k, i] of map.img) if (i.ng) map.img.delete(k);
  for (const [k, t] of VT.m) if (t.st === 'ng') VT.m.delete(k);
  map.redraw();
});
