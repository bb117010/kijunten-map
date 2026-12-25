/* ファイルを読む係。
   地図XML（法務省）/ SFC / 基盤地図情報GML / SIMA / 基準点CSV
   大きい地図XML（100MB超）は、少しずつ渡しながら読む。 */
const R = {};
(() => {
  /* ================= 登記所備付地図データ（XML） ================= */
  R.Chizu = class {
    constructor() {
      this.buf = '';
      this.X = [];
      this.Y = [];
      this.nm = [];
      this.kn = new Map();
      this.pid = new Map();
      this.curve = new Map();
      this.surf = new Map();
      this.lots = [];
      this.sheets = [];
      this.meta = {};
      this.cx = null;
      this.lot = null;
      this.sheet = null;
      this.mark = null;
      this.x = this.y = NaN;
      this.inSpace = false;
    }
    add(id, x, y) {
      const i = this.X.length;
      this.X.push(x);
      this.Y.push(y);
      this.nm.push('');
      if (id) this.pid.set(id, i);
      return i;
    }
    push(s) {
      const b = this.buf ? this.buf + s : s;
      let i = 0;
      for (;;) {
        const lt = b.indexOf('<', i);
        if (lt < 0) break;
        const gt = b.indexOf('>', lt + 1);
        if (gt < 0) break;
        const c = b.charCodeAt(lt + 1);
        if (c === 47) this.close(b.startsWith('zmn:', lt + 2) ? b.slice(lt + 6, gt) : b.slice(lt + 2, gt), b, i, lt);
        else if (c !== 63 && c !== 33) this.open(b.startsWith('zmn:', lt + 1) ? b.slice(lt + 5, gt) : b.slice(lt + 1, gt));
        i = gt + 1;
      }
      this.buf = b.slice(i);
    }
    ref(t) {
      const p = t.indexOf('idref="');
      return t.slice(p + 7, t.indexOf('"', p + 7));
    }
    id(t) {
      const p = t.indexOf(' id="');
      return t.slice(p + 5, t.indexOf('"', p + 5));
    }
    open(t) {
      const sp = t.indexOf(' '),
        k = sp < 0 ? t : t.slice(0, sp);
      switch (k) {
        case 'GM_Point':
          this.cx = { k: 'p', id: this.id(t) };
          break;
        case 'GM_Curve':
          this.cx = { k: 'c', id: this.id(t), v: [] };
          break;
        case 'GM_PointRef.point':
          this.cx.v.push(this.ref(t));
          break;
        case 'GM_Surface':
          this.cx = { k: 's', id: this.id(t), r: [] };
          break;
        case 'GM_SurfaceBoundary.exterior':
          this.cx.r.unshift((this.ring = []));
          break;
        case 'GM_SurfaceBoundary.interior':
          this.cx.r.push((this.ring = []));
          break;
        case 'GM_CompositeCurve.generator':
          this.ring.push(this.ref(t));
          break;
        case '筆':
          this.lot = { id: this.id(t), o: '', c: '', k: '', n: '', f: '' };
          break;
        case '筆界未定構成筆':
          if (this.lot) {
            this.up = this.lot;
            this.lot = { o: '', c: '', k: '', n: '' };
          }
          break; // 筆界未定地に入っている筆。中の地番で、もとの筆を上書きしない
        case '筆界点':
          this.mark = { t: 'h' };
          break;
        case '基準点':
          this.mark = { t: 'k' };
          break;
        case '形状': {
          const r = this.ref(t);
          if (this.lot) this.lot.f = r;
          else if (this.mark) this.mark.f = r;
          break;
        }
        case '図郭':
          this.sheet = { no: '', kind: '', lots: [], c: [] };
          break;
        case '筆参照':
          if (this.sheet) this.sheet.lots.push(this.ref(t));
          break;
      }
    }
    close(k, b, i, lt) {
      const T = () => b.slice(i, lt).trim();
      switch (k) {
        case 'X':
          this.x = +b.slice(i, lt);
          break;
        case 'Y':
          this.y = +b.slice(i, lt);
          break;
        case 'GM_Position.direct':
          this.cx.v.push(this.add('', this.x, this.y));
          break;
        case 'GM_Point':
          this.add(this.cx.id, this.x, this.y);
          this.cx = null;
          break;
        case 'GM_Curve':
          this.curve.set(
            this.cx.id,
            this.cx.v.map(q => (typeof q === 'number' ? q : this.pid.get(q)))
          );
          this.cx = null;
          break;
        case 'GM_Surface':
          this.surf.set(this.cx.id, this.cx.r);
          this.cx = null;
          break;
        case '大字名':
          if (this.lot) this.lot.o = T();
          break;
        case '丁目名':
          if (this.lot) this.lot.c = T();
          break;
        case '小字名':
          if (this.lot) this.lot.k = T();
          break;
        case '地番':
          if (this.lot) this.lot.n = T();
          break;
        case '点番名':
          if (this.mark) this.mark.n = T();
          break;
        case '名称':
          if (this.mark) this.mark.n = T();
          break;
        case '筆':
          this.lots.push(this.lot);
          this.lot = null;
          break;
        case '筆界未定構成筆':
          if (this.up) {
            (this.up.u ||= []).push(this.lot.n);
            this.lot = this.up;
            this.up = null;
          }
          break;
        case '筆界点': {
          const q = this.pid.get(this.mark.f);
          if (q !== undefined) this.nm[q] = this.mark.n || '';
          this.mark = null;
          break;
        }
        case '基準点': {
          const q = this.pid.get(this.mark.f);
          if (q !== undefined) {
            this.kn.set(q, this.mark.n || '');
            if (!this.nm[q]) this.nm[q] = this.mark.n || '';
          }
          this.mark = null;
          break;
        }
        case '左下座標':
        case '左上座標':
        case '右下座標':
        case '右上座標':
          if (this.sheet) this.sheet.c.push([this.y, this.x]);
          break;
        case '地図番号':
          if (this.sheet) this.sheet.no = T();
          break;
        case '地図種類':
          if (this.sheet) this.sheet.kind = T();
          break;
        case '図郭':
          this.sheets.push(this.sheet);
          this.sheet = null;
          break;
        case '地図名':
        case '市区町村名':
        case '市区町村コード':
        case '座標系':
        case '測地系判別':
          if (!this.lot && !this.sheet) this.meta[k] = T();
          break;
      }
    }
    end() {
      const { X, Y } = this,
        eq = (p, q) => p === q || (X[p] === X[q] && Y[p] === Y[q]);
      const ring = gens => {
        const s = [];
        gens.forEach((g, gi) => {
          let c = this.curve.get(g);
          if (!c || !c.length) return;
          if (
            s.length &&
            gi === 1 &&
            !eq(s[s.length - 1], c[0]) &&
            !eq(s[s.length - 1], c[c.length - 1]) &&
            (eq(s[0], c[0]) || eq(s[0], c[c.length - 1]))
          )
            s.reverse();
          if (s.length && !eq(s[s.length - 1], c[0]) && eq(s[s.length - 1], c[c.length - 1])) c = c.slice().reverse();
          for (const q of c) if (!s.length || !eq(s[s.length - 1], q)) s.push(q);
        });
        if (s.length > 1 && eq(s[0], s[s.length - 1])) s.pop();
        return s;
      };
      this.lots = this.lots.filter(l => {
        l.R = (this.surf.get(l.f) || []).map(ring).filter(r => r.length > 2);
        return l.R.length;
      });
      const by = new Map(this.lots.map(l => [l.id, l]));
      for (const l of this.lots) l.s = [];
      for (const z of this.sheets) for (const r of z.lots) by.get(r)?.s.push(z.no);
      const m = /公共座標\s*(\d+)\s*系/.exec(G.z2h(this.meta['座標系'] || ''));
      this.zone = m ? +m[1] : 0;
      this.curve = this.surf = this.pid = null;
      this.buf = '';
      return this;
    }
    en(q) {
      return [this.Y[q], this.X[q]];
    }
    ringEN(r) {
      return r.map(q => this.en(q));
    }
    info() {
      return {
        city: this.meta['市区町村名'] || '',
        map: this.meta['地図名'] || '',
        cs: this.meta['座標系'] || '',
        geod: this.meta['測地系判別'] || '',
        zone: this.zone,
        lots: this.lots.length,
        sheets: this.sheets.length
      };
    }
    /** 地番で探す。「中央1丁目2-3」「12番3」のような書き方も読む */
    search(q, max = 60) {
      q = R.normAddr(q);
      const m = /^(.*?)(\d+(?:-\d+)*-?)?$/.exec(q),
        town = m[1],
        num = m[2] || '';
      if (!town && !num) return [];
      const out = [];
      for (const l of this.lots) {
        l.tn ??= R.normAddr(l.o + l.c + l.k);
        l.nn ??= R.normAddr(l.n);
        let sc;
        if (num) {
          if (l.nn === num || l.u?.some(u => R.normAddr(u) === num)) sc = 0;
          else if (l.nn.startsWith(num.endsWith('-') ? num : num + '-')) sc = 1;
          else if (l.nn.startsWith(num)) sc = 2;
          else continue;
        } else sc = 3;
        if (town && !(l.tn.includes(town) || (town.endsWith(l.tn) && l.tn) || l.nn.startsWith(q))) continue;
        out.push([sc, l]);
      }
      out.sort((a, b) => a[0] - b[0] || (a[1].tn < b[1].tn ? -1 : a[1].tn > b[1].tn ? 1 : 0) || G.ncmp(a[1].n, b[1].n));
      return {
        total: out.length,
        hits: out.slice(0, max).map(([, l]) => ({
          id: l.id,
          o: l.o,
          c: l.c,
          k: l.k,
          n: l.n,
          u: l.u,
          s: l.s.join('・'),
          a: G.area(
            this.ringEN(l.R[0]),
            l.R.slice(1).map(r => this.ringEN(r))
          )
        }))
      };
    }
    /** 1筆を申請地にして、まわりの筆といっしょに取り出す */
    extract(id, rad, margin = 70) {
      const t = this.lots.find(l => l.id === id),
        T = t.R.map(r => this.ringEN(r)),
        C = G.centroid(T[0]),
        r3 = v => Math.round(v * 1000) / 1000;
      const same = l => this.zone || !t.s.length || l.s.some(s => t.s.includes(s)),
        near = [],
        adj = [],
        rec = [];
      const pick = (l, d) => {
        const P = l.R.map(r => this.ringEN(r)),
          bb = G.bbox(P[0]);
        if (bb[0] > C[0] + d + 200 || bb[2] < C[0] - d - 200 || bb[1] > C[1] + d + 200 || bb[3] < C[1] - d - 200) return null;
        return { dc: G.lotPt(C, P), P };
      };
      for (const l of this.lots) {
        if (!same(l)) continue;
        const q = pick(l, rad + margin);
        if (!q) continue;
        const dt = l === t ? 0 : G.lotDist(T, q.P);
        if (q.dc > rad + margin && dt >= 0.01) continue;
        if (q.dc <= rad || dt < 0.01) near.push(l);
        if (l !== t && dt < 0.01) adj.push(l);
        const o = {
          i: l.id,
          n: l.n,
          o: l.o,
          c: l.c,
          s: l.s.join('・'),
          k: G.kind(l.n),
          r: l.R[0].flatMap(v => [r3(this.X[v]), r3(this.Y[v])]),
          p: l.R[0].map(v => this.nm[v])
        };
        if (l.u) o.u = l.u;
        if (l.R.length > 1) o.h = l.R.slice(1).map(h => h.flatMap(v => [r3(this.X[v]), r3(this.Y[v])]));
        rec.push(o);
      }
      const isAdj = new Set(adj);
      near.sort((a, b) => (b === t) - (a === t) || isAdj.has(b) - isAdj.has(a) || /^\d/.test(b.n) - /^\d/.test(a.n) || G.ncmp(a.n, b.n));
      const kp = [],
        seen = new Set();
      for (const [q, n] of this.kn) {
        const e = this.en(q);
        if (G.dist(e, C) < rad + margin) {
          const key = n + e;
          if (!seen.has(key)) {
            seen.add(key);
            kp.push([n, r3(this.X[q]), r3(this.Y[q])]);
          }
        }
      }
      const town = t.o + G.z2h(t.c) || t.k;
      return {
        title: `${town} ${t.n}`,
        code: this.meta['市区町村コード'] || '',
        city: this.meta['市区町村名'] || '',
        town,
        lot: t.n,
        zone: this.zone,
        cs: this.meta['座標系'] || '',
        geod: this.meta['測地系判別'] || '',
        fit: this.zone ? 'exact' : 'none',
        c: C.map(r3),
        rad,
        target: t.id,
        adj: near.filter(l => isAdj.has(l)).map(l => l.id),
        near: near.map(l => l.id),
        kp,
        lots: rec
      };
    }
  };
  const KAN = '〇一二三四五六七八九';
  R.normAddr = s =>
    G.z2h(String(s))
      .replace(/\s/g, '')
      .replace(/([一二三四五六七八九十]+)丁目/g, (_, k) => {
        const p = k.split('十');
        return (p.length > 1 ? (p[0] ? KAN.indexOf(p[0]) : 1) * 10 + (p[1] ? KAN.indexOf(p[1]) : 0) : KAN.indexOf(k)) + '丁目';
      })
      .replace(/(\d)(?:番地?の?|の)(?=\d)/g, '$1-')
      .replace(/(\d)番地?$/, '$1')
      .replace(/ケ|ヶ/g, 'ヶ');

  /* ================= SFC（SXF フィーチャファイル） ================= */
  const COL = {
    1: 'k',
    2: 'red',
    3: 'green',
    4: 'blue',
    5: 'yellow',
    6: 'magenta',
    7: 'cyan',
    8: 'k',
    9: 'pink',
    10: 'brown',
    11: 'orange',
    12: 'green',
    13: 'blue',
    14: 'magenta',
    15: 'gray',
    16: 'gray'
  };
  const arcPts = (cx, cy, rx, ry, ang, a0, a1, cw) => {
    let s = a1 - a0;
    if (cw) s = -((((a0 - a1) % 360) + 360) % 360 || 360);
    else s = ((s % 360) + 360) % 360 || 360;
    const n = Math.max(6, Math.ceil(Math.abs(s) / 10)),
      out = [],
      c = Math.cos((ang * Math.PI) / 180),
      q = Math.sin((ang * Math.PI) / 180);
    for (let i = 0; i <= n; i++) {
      const t = ((a0 + (s * i) / n) * Math.PI) / 180,
        x = rx * Math.cos(t),
        y = ry * Math.sin(t);
      out.push([cx + x * c - y * q, cy + x * q + y * c]);
    }
    return out;
  };
  const bez = (xs, ys) => {
    const out = [[xs[0], ys[0]]];
    for (let i = 0; i + 3 < xs.length; i += 3)
      for (let j = 1; j <= 6; j++) {
        const t = j / 6,
          u = 1 - t,
          a = u * u * u,
          b = 3 * u * u * t,
          c = 3 * u * t * t,
          d = t * t * t;
        out.push([a * xs[i] + b * xs[i + 1] + c * xs[i + 2] + d * xs[i + 3], a * ys[i] + b * ys[i + 1] + c * ys[i + 2] + d * ys[i + 3]]);
      }
    return out;
  };
  /** SFCの文字列 → {parts, layers}。部分図ごとの座標のまま返す */
  R.sfc = txt => {
    const re = /\/\*SXF[\d.]*\s+([\s\S]*?)\s*SXF[\d.]*\*\//g,
      ar = /\\'((?:[^\\]|\\(?!'))*)\\'|'([^']*)'/g,
      defs = new Map(),
      layers = [],
      cols = [];
    let cur = [],
      m,
      n = 0;
    const skip = {};
    const nums = s => s.replace(/[()]/g, '').split(',').map(Number);
    const colName = i => COL[i] || cols[i] || 'k';
    while ((m = re.exec(txt))) {
      const f = /^#\d+\s*=\s*(\w+?)(?:_feature)?\s*\(([\s\S]*)\)\s*;?$/.exec(m[1]);
      if (!f) continue;
      const a = [];
      let q;
      ar.lastIndex = 0;
      while ((q = ar.exec(f[2]))) a.push(q[1] !== undefined ? q[1] : q[2]);
      const v = a.map(Number);
      n++;
      const L = (pts, dash) => cur.push({ l: v[0], c: v[1], d: dash ?? v[2], p: pts });
      switch (f[1]) {
        case 'line':
          L([
            [v[4], v[5]],
            [v[6], v[7]]
          ]);
          break;
        case 'polyline': {
          const x = nums(a[5]),
            y = nums(a[6]);
          L(x.map((e, i) => [e, y[i]]));
          break;
        }
        case 'circle':
          L(arcPts(v[4], v[5], v[6], v[6], 0, 0, 360));
          break;
        case 'arc':
          L(arcPts(v[4], v[5], v[6], v[6], 0, v[8], v[9], v[7] === 1));
          break;
        case 'ellipse':
          L(arcPts(v[4], v[5], v[6], v[7], v[8], 0, 360));
          break;
        case 'ellipse_arc':
          L(arcPts(v[4], v[5], v[6], v[7], v[9], v[10], v[11], v[8] === 1));
          break;
        case 'spline':
          L(bez(nums(a[6]), nums(a[7])));
          break;
        case 'text_string':
          if (a[3].trim()) cur.push({ l: v[0], c: v[1], t: a[3], x: v[4], y: v[5], h: v[6], w: v[7], a: v[9], b: v[11], v: v[12] });
          break;
        case 'point_marker':
          cur.push({ l: v[0], c: v[1], m: v[4], x: v[2], y: v[3] });
          break;
        case 'sfig_locate':
          cur.push({
            ref: a[1],
            T: G.mul(
              [1, 0, 0, 1, v[2], v[3]],
              G.mul(
                [
                  Math.cos((v[4] * Math.PI) / 180),
                  Math.sin((v[4] * Math.PI) / 180),
                  -Math.sin((v[4] * Math.PI) / 180),
                  Math.cos((v[4] * Math.PI) / 180),
                  0,
                  0
                ],
                [v[5], 0, 0, v[6], 0, 0]
              )
            )
          });
          break;
        case 'sfig_org':
          defs.set(a[0], { flag: v[1], e: cur });
          cur = [];
          break;
        case 'composite_curve_org':
          cur = [];
          break; // ハッチングの外形。線としては出さない
        case 'layer':
          layers.push(a[0]);
          break;
        case 'user_defined_colour':
          cols[17 + cols.filter(Boolean).length] =
            '#' +
            v
              .slice(0, 3)
              .map(e =>
                Math.max(0, Math.min(255, e | 0))
                  .toString(16)
                  .padStart(2, '0')
              )
              .join('');
          break;
        default:
          if (!/^(pre_defined|user_defined|width|text_font|drawing_|externally)/.test(f[1])) skip[f[1]] = (skip[f[1]] || 0) + 1;
      }
    }
    if (!n) throw new Error('SFCの中身が読めない');
    /* 図面（用紙）に置かれた部分図のうち、いちばん中身が多い「実寸の図」を基準にする */
    const count = (e, d = 0) => e.reduce((s, q) => s + (q.ref ? (d < 8 && defs.get(q.ref) ? count(defs.get(q.ref).e, d + 1) : 0) : 1), 0);
    const root = cur,
      places = root
        .filter(q => q.ref && defs.get(q.ref) && (defs.get(q.ref).flag === 1 || defs.get(q.ref).flag === 2))
        .map(q => ({ q, k: count(defs.get(q.ref).e), flag: defs.get(q.ref).flag }))
        .sort((a, b) => b.k - a.k);
    const main = places[0],
      paper = main ? G.inv(main.q.T) : null,
      g = new Map(),
      texts = [],
      marks = [];
    let nLine = 0;
    const flat = (els, T, d) => {
      for (const q of els) {
        if (q.ref) {
          const df = defs.get(q.ref);
          if (!df || d > 8 || /^\$\$ATRU/.test(q.ref)) continue;
          flat(df.e, G.mul(T, q.T), d + 1);
        } else if (q.p) {
          if (!(q.c > 0)) continue;
          const k = `${q.l}|${colName(q.c)}|${q.d > 1 ? 1 : 0}`;
          if (!g.has(k)) g.set(k, []);
          g.get(k).push(q.p.map(p => G.ap(T, p)));
          nLine++;
        } else if (q.t) {
          const s = G.scaleOf(T),
            p = G.ap(T, [q.x, q.y]),
            r = (q.a * Math.PI) / 180,
            u = [T[0] * Math.cos(r) + T[2] * Math.sin(r), T[1] * Math.cos(r) + T[3] * Math.sin(r)];
          texts.push({ l: q.l, c: colName(q.c), t: q.t, x: p[0], y: p[1], h: q.h * s, w: q.w * s, u, b: q.b, v: q.v });
        } else if (q.m) {
          const p = G.ap(T, [q.x, q.y]);
          marks.push({ l: q.l, c: colName(q.c), x: p[0], y: p[1] });
        }
      }
    };
    if (main) {
      flat(defs.get(main.q.ref).e, G.I, 0);
      flat(
        root.filter(q => q !== main.q),
        paper,
        0
      );
    } else flat(root, G.I, 0);
    return {
      kind: 'sfc',
      layers,
      groups: [...g].map(([k, p]) => {
        const [l, c, d] = k.split('|');
        return { l: +l, c, d: +d, p };
      }),
      texts,
      marks,
      real: !!main,
      geod: main?.flag === 2,
      scale: main ? 1 / G.scaleOf(main.q.T) : 0,
      count: nLine,
      skip
    };
  };

  /* ================= 基盤地図情報（GML・緯度経度） ================= */
  const GML = {
    RdEdg: ['道路縁', 'gray'],
    RdCompt: ['道路構成線', 'gray'],
    RdASL: ['道路区域分割線', 'gray'],
    RdArea: ['道路区域', 'gray'],
    RdSgmtA: ['道路区分面', 'gray'],
    RdMgtBdry: ['道路区域界線', 'gray'],
    RailCL: ['軌道の中心線', 'red'],
    BldA: ['建築物', 'brown'],
    BldL: ['建築物の外周線', 'brown'],
    WA: ['水域', 'blue'],
    WL: ['水涯線', 'blue'],
    WStrL: ['水部構造物線', 'blue'],
    WStrA: ['水部構造物面', 'blue'],
    LeveeEdge: ['河川堤防表法肩法線', 'green'],
    RvrMgtBdry: ['河川区域界線', 'green'],
    Cstline: ['海岸線', 'blue'],
    Cntr: ['等高線', 'orange'],
    ElevPt: ['標高点', 'orange'],
    GCP: ['測量の基準点', 'red'],
    AdmBdry: ['行政区画界線', 'magenta'],
    CommBdry: ['町字界線', 'magenta'],
    AdmPt: ['行政区画代表点', 'magenta'],
    CommPt: ['町字の代表点', 'magenta'],
    SBBdry: ['街区線', 'gray'],
    SBAPt: ['街区の代表点', 'gray']
  };
  /** zone系の座標にして、中心から rad m の範囲だけ取り出す */
  R.gml = (txt, zone, C, rad, acc) => {
    acc ||= { kind: 'gml', layers: [], groups: [], texts: [], marks: [], real: true, geod: true, count: 0, all: 0 };
    const re = /<([A-Za-z]+)\s+gml:id="[^"]*"\s*>([\s\S]*?)<\/\1>/g;
    let m;
    const near = p => Math.abs(p[0] - C[0]) < rad && Math.abs(p[1] - C[1]) < rad,
      tag = (s, t) => (new RegExp(`<${t}>([^<]*)</${t}>`).exec(s) || [])[1] || '';
    const gl = G.xy2ll(C[1], C[0], zone),
      dla = rad / 110000,
      dlo = rad / 90000;
    while ((m = re.exec(txt))) {
      const d = GML[m[1]];
      if (!d) continue;
      acc.all++;
      let li = acc.layers.indexOf(d[0]);
      const body = m[2];
      const L = () => (li < 0 ? (acc.layers.push(d[0]), (li = acc.layers.length)) : li + 1);
      if (/<gml:pos>/.test(body) && !/<gml:posList>/.test(body)) {
        const v = /<gml:pos>([^<]*)</.exec(body)[1].trim().split(/\s+/).map(Number);
        if (Math.abs(v[0] - gl[0]) > dla * 1.2 || Math.abs(v[1] - gl[1]) > dlo * 1.4) continue;
        const [X, Y] = G.ll2xy(v[0], v[1], zone);
        if (near([Y, X]))
          acc.marks.push({ l: L(), c: d[1], x: Y, y: X, n: tag(body, 'name') || tag(body, 'alti'), t: tag(body, 'type') || tag(body, 'gcpClass') });
        continue;
      }
      for (const q of body.matchAll(/<gml:posList>([^<]*)<\/gml:posList>/g)) {
        const v = q[1].trim().split(/\s+/);
        let hit = false;
        for (let i = 0; i < v.length; i += 2)
          if (Math.abs(v[i] - gl[0]) < dla && Math.abs(v[i + 1] - gl[1]) < dlo) {
            hit = true;
            break;
          }
        if (!hit) continue;
        const p = [];
        for (let i = 0; i + 1 < v.length; i += 2) {
          const [X, Y] = G.ll2xy(+v[i], +v[i + 1], zone);
          p.push([Y, X]);
        }
        const l = L(),
          dash = /RdCompt|Bdry|RdASL/.test(m[1]) ? 1 : 0;
        let g = acc.groups.find(e => e.l === l);
        if (!g) acc.groups.push((g = { l, c: d[1], d: dash, p: [] }));
        g.p.push(p);
        acc.count++;
      }
    }
    return acc;
  };

  /* ================= SIMA ================= */
  R.sima = txt => {
    const A = new Map(),
      lots = [],
      out = {
        kind: 'sima',
        layers: ['画地', '点'],
        groups: [{ l: 1, c: 'magenta', d: 0, p: [] }],
        texts: [],
        marks: [],
        real: true,
        geod: true,
        metre: true,
        count: 0
      };
    let cur = null,
      title = '';
    for (const line of txt.split(/\r?\n/)) {
      const p = line.split(',').map(s => s.trim());
      if (p[0] === 'G00') title = p[2] || '';
      else if (p[0] === 'A01') A.set(p[1], { n: p[2], e: [+p[4], +p[3]] });
      else if (p[0] === 'D00') cur = { n: p[2], q: [] };
      else if (p[0] === 'B01' && cur) cur.q.push(p[1]);
      else if (p[0] === 'D99') {
        if (cur?.q.length > 2) lots.push(cur);
        cur = null;
      }
    }
    if (!A.size) throw new Error('SIMAの座標（A01）が見つからない');
    const used = new Set();
    for (const l of lots) {
      const r = l.q.map(k => A.get(k)?.e).filter(Boolean);
      if (r.length < 3) continue;
      l.q.forEach(k => used.add(k));
      out.groups[0].p.push([...r, r[0]]);
      const c = G.pole(r).p;
      out.texts.push({ l: 1, c: 'magenta', t: l.n, x: c[0], y: c[1], h: 1.2, w: 0, u: [1, 0], b: 5, v: 1 });
      out.count++;
    }
    for (const [k, a] of A) out.marks.push({ l: 2, c: 'magenta', x: a.e[0], y: a.e[1], n: a.n, t: used.has(k) ? '' : '点' });
    out.title = title;
    return out;
  };

  /* ================= 基準点などのCSV ================= */
  R.csvRows = txt => {
    const rows = [];
    let r = [],
      f = '',
      q = false;
    for (let i = 0; i < txt.length; i++) {
      const c = txt[i];
      if (q) {
        if (c === '"') {
          if (txt[i + 1] === '"') {
            f += '"';
            i++;
          } else q = false;
        } else f += c;
      } else if (c === '"') q = true;
      else if (c === ',' || c === '\t') {
        r.push(f);
        f = '';
      } else if (c === '\n') {
        r.push(f);
        rows.push(r);
        r = [];
        f = '';
      } else if (c !== '\r') f += c;
    }
    if (f || r.length) {
      r.push(f);
      rows.push(r);
    }
    return rows.filter(e => e.some(s => s.trim()));
  };
  R.csv = (txt, zone, C, rad) => {
    const rows = R.csvRows(txt.replace(/^\uFEFF/, '')),
      num = s => (/^\s*-?[\d,]+(\.\d+)?\s*$/.test(G.z2h(s ?? '')) ? +G.z2h(s).replace(/,/g, '') : NaN);
    const hi = rows.findIndex(r => r.filter(s => !isNaN(num(s))).length >= 2),
      head = hi > 0 ? rows[hi - 1].map(s => G.z2h(s).trim()) : [],
      body = rows.slice(Math.max(hi, 0));
    if (hi < 0) throw new Error('座標の列が見つからない');
    const W = body[0].length,
      find = re => head.findIndex(h => re.test(h));
    let ci = [find(/緯度|^lat/i), find(/経度|^(lon|lng)/i)],
      ll = ci[0] >= 0 && ci[1] >= 0;
    if (!ll) {
      ci = [find(/^X|X座標|座標X/i), find(/^Y|Y座標|座標Y/i)];
    }
    if (ci[0] < 0 || ci[1] < 0) {
      // 見出しで分からないときは数字の大きさで探す
      let best = null;
      const S = body.slice(0, 300);
      for (let i = 0; i < W; i++)
        for (let j = 0; j < W; j++)
          if (i !== j) {
            const v = S.map(r => [num(r[i]), num(r[j])]).filter(p => !isNaN(p[0]) && !isNaN(p[1]));
            if (v.length < S.length * 0.6) continue;
            if (v.every(p => p[0] > 20 && p[0] < 46 && p[1] > 122 && p[1] < 154)) {
              best = { i, j, ll: true, d: -1 };
              break;
            }
            if (C) {
              const d = Math.min(...v.map(p => Math.hypot(p[1] - C[0], p[0] - C[1])));
              if (d < 20000 && (!best || d < best.d)) best = { i, j, ll: false, d };
            }
          }
      if (!best) throw new Error('座標の列が見つからない');
      ci = [best.i, best.j];
      ll = best.ll;
    }
    let ni = find(/点名|点番|名称|基準点名|番号|name/i);
    if (ni < 0) ni = [...Array(W).keys()].find(i => !ci.includes(i) && isNaN(num(body[0][i]))) ?? -1;
    const ti = find(/種別|等級|区分|種類|type/i);
    const out = { kind: 'csv', layers: ['点'], groups: [], texts: [], marks: [], real: true, geod: true, metre: true, count: 0, all: 0 };
    for (const r of body) {
      const a = num(r[ci[0]]),
        b = num(r[ci[1]]);
      if (isNaN(a) || isNaN(b)) continue;
      out.all++;
      const [X, Y] = ll ? G.ll2xy(a, b, zone) : [a, b];
      if (C && rad && G.dist([Y, X], C) > rad) continue;
      out.marks.push({ l: 1, c: 'red', x: Y, y: X, n: (r[ni] ?? '').trim(), t: (ti >= 0 && ti !== ni ? r[ti] : '') || '' });
      out.count++;
    }
    return out;
  };

  /* ================= 共通 ================= */
  R.decode = u8 => {
    if (u8[0] === 0xef && u8[1] === 0xbb) return new TextDecoder('utf-8').decode(u8);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(u8);
    } catch {
      return new TextDecoder('shift_jis').decode(u8);
    }
  };
  /** 重ねるデータの広がり [x0,y0,x1,y1]（はずれ値に引っぱられないよう両端2%を除く） */
  R.extent = o => {
    const x = [],
      y = [];
    for (const g of o.groups)
      for (const p of g.p) {
        x.push(p[0][0]);
        y.push(p[0][1]);
      }
    for (const m of o.marks) {
      x.push(m.x);
      y.push(m.y);
    }
    for (const t of o.texts) {
      x.push(t.x);
      y.push(t.y);
    }
    x.sort((a, b) => a - b);
    y.sort((a, b) => a - b);
    const n = x.length,
      k = Math.floor(n * 0.02);
    return n ? [x[k], y[k], x[n - 1 - k], y[n - 1 - k]] : [0, 0, 1, 1];
  };
  /** ファイルの座標 → 地図の座標[E,N]。mmかm、縦横の順は、現場に近くなる組を選ぶ */
  R.place = (o, C, reach = 4000) => {
    const [x0, y0, x1, y1] = R.extent(o),
      cand = [
        [0.001, 0, 0, 0.001, 0, 0],
        [0, 0.001, 0.001, 0, 0, 0],
        [1, 0, 0, 1, 0, 0],
        [0, 1, 1, 0, 0, 0]
      ],
      out = [];
    for (const T of cand) {
      const p = G.ap(T, [x0, y0]),
        q = G.ap(T, [x1, y1]),
        dx = Math.max(0, Math.min(p[0], q[0]) - C[0], C[0] - Math.max(p[0], q[0])),
        dy = Math.max(0, Math.min(p[1], q[1]) - C[1], C[1] - Math.max(p[1], q[1])),
        w = Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]));
      if (w > 0.5 && w < 40000) out.push({ T, d: Math.hypot(dx, dy), w });
    }
    out.sort((a, b) => a.d - b.d);
    return out[0] && out[0].d < reach ? out[0] : null;
  };
  /** 現場のまわりだけに切りつめる */
  R.clip = (o, T, C, rad) => {
    const ok = p => {
      const q = G.ap(T, p);
      return Math.abs(q[0] - C[0]) < rad && Math.abs(q[1] - C[1]) < rad;
    };
    const seg = p => {
      if (p.some(ok)) return true;
      for (let i = 1; i < p.length; i++) {
        const a = G.ap(T, p[i - 1]),
          b = G.ap(T, p[i]);
        if (G.segDist(C, a, b) < rad) return true;
      }
      return false;
    };
    for (const g of o.groups) g.p = g.p.filter(seg);
    o.groups = o.groups.filter(g => g.p.length);
    o.texts = o.texts.filter(t => ok([t.x, t.y]));
    o.marks = o.marks.filter(m => ok([m.x, m.y]));
    o.count = o.groups.reduce((s, g) => s + g.p.length, 0);
    return o;
  };
})();
if (typeof module !== 'undefined') {
  module.exports = R;
}
