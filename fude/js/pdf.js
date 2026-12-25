/* PDFの紙面（ふつうはA3横・mm単位、左上が原点。お願い文などはA4縦）。
   同じ紙面を PDF と 画面（プレビュー）の両方に描けるように、描く道具（Painter）を差しかえる。 */
const Pdf = {};
(() => {
  const INK = '#1d2733',
    NAVY = '#1f3a5f',
    OR = '#e8590c',
    ORF = '#ffb35c',
    BL = '#2b6cb0',
    BLF = '#9cc5ee',
    GR = '#6b7682',
    MM = 72 / 25.4,
    PT = 0.3528,
    PW = 420,
    PH = 297;
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255),
    cs = (a, q = Math.PI / 180) => [Math.cos(a * q), Math.sin(a * q)];
  /* ================= 描く道具 ================= */
  class PdfPainter {
    constructor(doc, fonts) {
      this.doc = doc;
      this.F = fonts;
      this.L = PDFLib;
      this.wc = new Map();
      this.im = new Map();
      this.bad = new Set();
    }
    page(w = PW, h = PH) {
      const L = this.L;
      this.flush();
      this.H = h;
      this.pg = this.doc.addPage([w * MM, h * MM]);
      this.o = [];
      this.key = this.F.map(f => this.pg.node.newFontDictionary(f.name, f.ref));
      this.gs = new Map();
    }
    flush() {
      if (this.pg) {
        this.pg.pushOperators(...this.o);
        this.pg = null;
      }
    }
    em(s, b) {
      let w = 0;
      for (const ch of s) {
        const k = (b ? 'b' : '') + ch;
        let v = this.wc.get(k);
        if (v === undefined) {
          const f = this.F[+!!b].embedder.font,
            g = f.glyphForCodePoint(ch.codePointAt(0));
          v = g.id ? g.advanceWidth / f.unitsPerEm : 1;
          this.wc.set(k, v);
        }
        w += v;
      }
      return w;
    }
    safe(s, b) {
      const f = this.F[+!!b].embedder.font;
      return [...s].map(ch => (f.hasGlyphForCodePoint(ch.codePointAt(0)) ? ch : (this.bad.add(ch), '〓'))).join('');
    }
    alpha(a) {
      if (!this.gs.has(a)) this.gs.set(a, this.pg.node.newExtGState('GS', this.doc.context.obj({ Type: 'ExtGState', ca: a, CA: a })));
      return this.gs.get(a);
    }
    P(x, y) {
      return [x * MM, (this.H - y) * MM];
    }
    style(q) {
      const L = this.L,
        o = this.o;
      if (q.f) o.push(L.setFillingRgbColor(...rgb(q.f)));
      if (q.s)
        o.push(
          L.setStrokingRgbColor(...rgb(q.s)),
          L.setLineWidth(q.w ?? 0.5),
          L.setLineJoin(q.j ?? 1),
          L.setLineCap(q.cap ?? 1),
          L.setDashPattern(q.d || [], 0)
        );
    }
    path(rings, q, close = true) {
      const L = this.L,
        o = this.o;
      o.push(L.pushGraphicsState());
      if (q.a !== undefined && q.a < 1) o.push(L.setGraphicsState(this.alpha(q.a)));
      this.style(q);
      for (const r of rings) {
        r.forEach((p, i) => {
          const [x, y] = this.P(p[0], p[1]);
          o.push(i ? L.lineTo(x, y) : L.moveTo(x, y));
        });
        if (close) o.push(L.closePath());
      }
      o.push(
        q.f && q.s ? L.PDFOperator.of(L.PDFOperatorNames.FillEvenOddAndStroke) : q.f ? L.PDFOperator.of(L.PDFOperatorNames.FillEvenOdd) : L.stroke(),
        L.popGraphicsState()
      );
    }
    circle(x, y, r, q) {
      const L = this.L,
        o = this.o,
        k = 0.5523 * r,
        p = (a, b) => this.P(x + a, y + b);
      o.push(L.pushGraphicsState());
      if (q.a < 1) o.push(L.setGraphicsState(this.alpha(q.a)));
      this.style(q);
      o.push(
        L.moveTo(...p(r, 0)),
        L.appendBezierCurve(...p(r, k), ...p(k, r), ...p(0, r)),
        L.appendBezierCurve(...p(-k, r), ...p(-r, k), ...p(-r, 0)),
        L.appendBezierCurve(...p(-r, -k), ...p(-k, -r), ...p(0, -r)),
        L.appendBezierCurve(...p(k, -r), ...p(r, -k), ...p(r, 0)),
        L.closePath(),
        q.f && q.s ? L.fillAndStroke() : q.f ? L.fill() : L.stroke(),
        L.popGraphicsState()
      );
    }
    text(s, x, y, z, q = {}) {
      if (!s) return;
      const L = this.L,
        o = this.o,
        b = q.b;
      s = this.safe(String(s), b);
      const w = this.em(s, b) * z * PT,
        dx = q.al === 'r' ? -w : q.al === 'c' ? -w / 2 : 0,
        dy = 0.37 * z * PT,
        [c, n] = cs(q.rot || 0),
        X = x + dx * c + dy * n,
        Y = y - dx * n + dy * c,
        [px, py] = this.P(X, Y);
      const hex = this.F[+!!b].encodeText(s),
        put = mode =>
          o.push(
            L.beginText(),
            L.setFontAndSize(this.key[+!!b], z),
            L.setTextRenderingMode(mode),
            L.setTextMatrix(c, n, -n, c, px, py),
            L.showText(hex),
            L.endText()
          );
      o.push(L.pushGraphicsState());
      if (q.halo) {
        o.push(L.setStrokingRgbColor(...rgb(q.halo)), L.setLineWidth(q.hw || 1.8), L.setLineJoin(1));
        put(1);
      }
      o.push(L.setFillingRgbColor(...rgb(q.c || INK)));
      put(0);
      o.push(L.popGraphicsState());
    }
    clip(x, y, w, h) {
      const L = this.L,
        [a, b] = this.P(x, y + h);
      this.o.push(
        L.pushGraphicsState(),
        L.rectangle
          ? L.rectangle(a, b, w * MM, h * MM)
          : L.PDFOperator.of(
              L.PDFOperatorNames.AppendRectangle,
              [a, b, w * MM, h * MM].map(v => L.PDFNumber.of(v))
            ),
        L.clip(),
        L.endPath()
      );
    }
    clipPoly(r) {
      const L = this.L;
      this.o.push(L.pushGraphicsState());
      r.forEach((p, i) => {
        const [x, y] = this.P(p[0], p[1]);
        this.o.push(i ? L.lineTo(x, y) : L.moveTo(x, y));
      });
      this.o.push(L.closePath(), L.clip(), L.endPath());
    }
    unclip() {
      this.o.push(this.L.popGraphicsState());
    }
    async image(cv, x, y, w, h, al = 1) {
      const L = this.L;
      const bytes = await new Promise(r => cv.toBlob(async b => r(new Uint8Array(await b.arrayBuffer())), 'image/jpeg', 0.86)),
        im = await this.doc.embedJpg(bytes),
        k = this.pg.node.newXObject('Im', im.ref),
        [a, b] = this.P(x, y + h);
      this.o.push(
        L.pushGraphicsState(),
        ...(al < 1 ? [L.setGraphicsState(this.alpha(al))] : []),
        L.concatTransformationMatrix(w * MM, 0, 0, h * MM, a, b),
        L.drawObject(k),
        L.popGraphicsState()
      );
    }
  }
  class CanvasPainter {
    constructor(make) {
      this.make = make;
      this.wc = new Map();
    }
    page(w = PW, h = PH) {
      this.c = this.make(w, h);
      const k = this.c.canvas.width / w;
      this.c.setTransform(k, 0, 0, k, 0, 0);
      this.c.fillStyle = '#fff';
      this.c.fillRect(0, 0, w, h);
    }
    flush() {}
    em(s, b) {
      const k = (b ? 'b' : '') + s;
      let v = this.wc.get(k);
      if (v === undefined) {
        const c = this.c;
        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.font = `${b ? 700 : 400} 100px ${FONT}`;
        v = c.measureText(s).width / 100;
        c.restore();
        this.wc.set(k, v);
      }
      return v;
    }
    style(q) {
      const c = this.c;
      c.globalAlpha = q.a ?? 1;
      if (q.f) c.fillStyle = q.f;
      if (q.s) {
        c.strokeStyle = q.s;
        c.lineWidth = (q.w ?? 0.5) * PT;
        c.lineJoin = q.j === 0 ? 'miter' : 'round';
        c.lineCap = 'round';
        c.setLineDash((q.d || []).map(v => v * PT));
      }
    }
    path(rings, q, close = true) {
      const c = this.c;
      c.save();
      this.style(q);
      c.beginPath();
      for (const r of rings) {
        r.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
        if (close) c.closePath();
      }
      if (q.f) c.fill('evenodd');
      if (q.s) c.stroke();
      c.restore();
    }
    circle(x, y, r, q) {
      const c = this.c;
      c.save();
      this.style(q);
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      if (q.f) c.fill();
      if (q.s) c.stroke();
      c.restore();
    }
    text(s, x, y, z, q = {}) {
      if (!s) return;
      const c = this.c,
        w = this.em(String(s), q.b) * z * PT;
      c.save();
      c.translate(x, y);
      c.rotate((-(q.rot || 0) * Math.PI) / 180);
      c.scale(PT / 10, PT / 10);
      c.font = `${q.b ? 700 : 400} ${z * 10}px ${FONT}`;
      const X = ((q.al === 'r' ? -w : q.al === 'c' ? -w / 2 : 0) / PT) * 10,
        Y = 0.37 * z * 10;
      if (q.halo) {
        c.strokeStyle = q.halo;
        c.lineWidth = (q.hw || 1.8) * 10;
        c.lineJoin = 'round';
        c.strokeText(s, X, Y);
      }
      c.fillStyle = q.c || INK;
      c.fillText(s, X, Y);
      c.restore();
    }
    clip(x, y, w, h) {
      const c = this.c;
      c.save();
      c.beginPath();
      c.rect(x, y, w, h);
      c.clip();
    }
    clipPoly(r) {
      const c = this.c;
      c.save();
      c.beginPath();
      r.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      c.closePath();
      c.clip();
    }
    unclip() {
      this.c.restore();
    }
    async image(cv, x, y, w, h, al = 1) {
      this.c.globalAlpha = al;
      this.c.drawImage(cv, x, y, w, h);
      this.c.globalAlpha = 1;
    }
  }
  Pdf.CanvasPainter = CanvasPainter;

  /* ================= 紙の上の図形（mm, 下向きy） ================= */
  const rr = (x, y, w, h, a = 0) => {
    const [c, s] = cs(-a),
      u = w / 2,
      v = h / 2;
    return [
      [-u, -v],
      [u, -v],
      [u, v],
      [-u, v]
    ].map(([p, q]) => [x + p * c - q * s, y + p * s + q * c]);
  };
  const cvx = (A, B) => {
    for (const P of [A, B])
      for (let i = 0; i < P.length; i++) {
        const p = P[i],
          q = P[(i + 1) % P.length],
          n = [q[1] - p[1], p[0] - q[0]];
        let a0 = Infinity,
          a1 = -Infinity,
          b0 = Infinity,
          b1 = -Infinity;
        for (const v of A) {
          const t = v[0] * n[0] + v[1] * n[1];
          a0 = Math.min(a0, t);
          a1 = Math.max(a1, t);
        }
        for (const v of B) {
          const t = v[0] * n[0] + v[1] * n[1];
          b0 = Math.min(b0, t);
          b1 = Math.max(b1, t);
        }
        if (a1 <= b0 || b1 <= a0) return false;
      }
    return true;
  };
  const segHit = (a, b, R) => G.inside(a, R) || G.inside(b, R) || R.some((p, i) => G.crossing(a, b, p, R[(i + 1) % R.length]));
  const polyHit = (R, P) =>
    R.some(p => G.inside(p, P)) ||
    P.some(p => G.inside(p, R)) ||
    R.some((p, i) => {
      const q = R[(i + 1) % R.length];
      return P.some((u, j) => G.crossing(p, q, u, P[(j + 1) % P.length]));
    });
  const inPoly = (R, P, H = []) =>
    R.every(p => G.inPoly(p, P, H)) &&
    ![P, ...H].some(Q =>
      Q.some((u, j) => {
        const v = Q[(j + 1) % Q.length];
        return R.some((p, i) => G.crossing(p, R[(i + 1) % R.length], u, v)) || G.inside(u, R);
      })
    );
  const inRect = (R, f) => R.every(p => p[0] >= f[0] && p[0] <= f[2] && p[1] >= f[1] && p[1] <= f[3]);
  const near = (R, P, d) => polyHit(R, P) || R.some(p => G.ringDist(p, P) < d) || P.some(p => G.ringDist(p, R) < d);
  /** 多角形を長方形で切り取る */
  const clipPoly = (P, f) => {
    for (const [k, v, s] of [
      [0, f[0], 1],
      [0, f[2], -1],
      [1, f[1], 1],
      [1, f[3], -1]
    ]) {
      const o = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[i],
          b = P[(i + 1) % P.length],
          ia = (a[k] - v) * s >= 0,
          ib = (b[k] - v) * s >= 0;
        if (ia) o.push(a);
        if (ia !== ib) {
          const t = (v - a[k]) / (b[k] - a[k]);
          o.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
      }
      P = o;
      if (P.length < 3) return [];
    }
    return P;
  };
  const longA = P => {
    let m = 0,
      a = 0;
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length],
        d = G.dist(p, q);
      if (d > m) {
        m = d;
        a = (-Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
      }
    });
    return ((((a + 90) % 180) + 180) % 180) - 90;
  };

  /** 地番ラベルの置き場所を決める。lots=[{s,R,H,t}]（mm） */
  const placeLabels = (pp, lots, f, block) => {
    const placed = [...block],
      NK = placed.length,
      out = [],
      todo = [],
      lines = [],
      T = lots.find(l => l.t)?.R || [],
      hit = R => placed.some(u => cvx(R, u));
    for (const l of lots.slice().sort((a, b) => b.A - a.A)) {
      const g = clipPoly(l.R, f);
      if (g.length < 3 || Math.abs(G.sarea(g)) < 0.08) continue;
      const b = G.bbox(g),
        po = G.pole(g, l.H),
        an = longA(g),
        P0 = [G.centroid(g), po.p];
      for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) P0.push([b[0] + ((b[2] - b[0]) * i) / 8, b[1] + ((b[3] - b[1]) * j) / 8]);
      let ok = null;
      for (const z of l.t ? [14, 12, 10] : [10, 9, 8, 7, 6, 5.2]) {
        const w = pp.em(l.s, l.t) * z * PT,
          h = z * PT * 1.05;
        for (const p of P0) {
          for (const a of l.t ? [0] : [0, an]) {
            const R = rr(p[0], p[1], w, h, a);
            if (inPoly(R, g, l.H) && !hit(R)) {
              ok = { p, z, a, R };
              break;
            }
          }
          if (ok) break;
        }
        if (ok) break;
      }
      if (ok) {
        placed.push(ok.R);
        out.push({ s: l.s, x: ok.p[0], y: ok.p[1], z: ok.z, a: ok.a, l });
      } else todo.push({ l, g, q: po.p });
    }
    const miss = [];
    for (const { l, g, q } of todo.sort((a, b) => a.q[1] - b.q[1])) {
      const z = 5.6,
        w = pp.em(l.s) * z * PT,
        h = z * PT * 1.05,
        b = G.bbox(g),
        an = [q];
      for (let i = 1; i < 12; i++)
        for (let j = 1; j < 12; j++) {
          const p = [b[0] + ((b[2] - b[0]) * i) / 12, b[1] + ((b[3] - b[1]) * j) / 12];
          if (G.inPoly(p, g, l.H)) an.push(p);
        }
      let best = null;
      for (const a of an) {
        if (placed.slice(NK).some(u => G.inside(a, u) || G.ringDist(a, u) < 0.3)) continue;
        for (let i = 0; i < 26 && !best; i++)
          for (let k = 0; k < 24; k++) {
            const r = 3 + 1.2 * i,
              [c, s] = cs(k * 15),
              x = a[0] + r * c * 1.2,
              y = a[1] - r * s,
              R = rr(x, y, w + 0.7, h + 0.7);
            if (
              !inRect(R, f) ||
              near(R, T, 0.8) ||
              hit(R) ||
              T.some((u, j) => G.crossing(a, [x, y], u, T[(j + 1) % T.length])) ||
              G.inside([x, y], T) ||
              placed.slice(NK).some(u => segHit(a, [x, y], u)) ||
              lines.some(e => G.crossing(a, [x, y], e[0], e[1]) || segHit(e[0], e[1], R))
            )
              continue;
            best = { a, x, y, R };
            break;
          }
        if (best) break;
      }
      if (!best) {
        miss.push(l.s);
        continue;
      }
      placed.push(best.R);
      lines.push([best.a, [best.x, best.y]]);
      out.push({ s: l.s, x: best.x, y: best.y, z, a: 0, q: best.a, l });
    }
    return { out, placed, lines, miss };
  };

  /* ================= 紙面の部品 ================= */
  const head = (pp, s, sub, right, set) => {
    pp.path(
      [
        [
          [12, 7],
          [14.2, 7],
          [14.2, 21],
          [12, 21]
        ]
      ],
      { f: OR }
    );
    pp.text(Site.full(s, Site.target(s)), 17, 11, 17, { b: 1 });
    pp.text(sub, 17, 19, 10.5, { c: NAVY });
    pp.text(right, 408, 19, 8, { c: GR, al: 'r' });
    const w = [set?.office, set?.author].filter(Boolean).join('　');
    if (w || set?.date) pp.text([w && '作成：' + w, set?.date].filter(Boolean).join('　　'), 408, 11, 9, { al: 'r' });
  };
  const table = (pp, rows, x, y0, rh, z, spec, tint, hz) => {
    const Wd = spec.reduce((s, q) => s + q.w, 0),
      n = rows.length,
      ye = y0 + rh * (n + 1),
      box = (a, b, w, h, f) =>
        pp.path(
          [
            [
              [a, b],
              [a + w, b],
              [a + w, b + h],
              [a, b + h]
            ]
          ],
          f
        );
    box(x, y0, Wd, rh, { f: NAVY });
    rows.forEach((r, i) => box(x, y0 + rh * (i + 1), Wd, rh, { f: tint ? tint(r) : i % 2 ? '#f5f7fa' : '#ffffff' }));
    let cx = x;
    for (const q of spec) {
      pp.text(q.h, cx + q.w / 2, y0 + rh / 2, hz || z * 0.82, { b: 1, c: '#ffffff', al: 'c' });
      rows.forEach((r, i) => {
        let v = q.v(r);
        if (v === '' || v == null) return;
        const b = Array.isArray(v);
        v = String(b ? v[0] : v);
        const wd = pp.em(v, b) * z * PT,
          rm = q.w - (q.al === 'l' ? 4.2 : 2.4),
          zz = z * Math.min(1, rm / Math.max(wd, 0.1));
        if (zz < z * 0.66 && q.al === 'l' && v.length > 7) {
          // 長い名前は2行に
          const ch = [...v];
          let k = Math.ceil(ch.length / 2);
          const sp = [k, k - 1, k + 1, k - 2, k + 2].find(i => /[\s　]/.test(ch[i] || ''));
          if (sp) k = sp;
          const L2 = [ch.slice(0, k).join('').trim(), ch.slice(k).join('').trim()],
            y = y0 + rh * (i + 1.5),
            z2 = Math.min(z * 0.72, (rh / PT) * 0.42, ...L2.map(t => (z * rm) / Math.max(pp.em(t, b) * z * PT, 0.1)));
          L2.forEach((t, j) => pp.text(t, cx + 3, y + (j ? 1 : -1) * z2 * PT * 0.58, z2, { b, al: 'l', c: q.c?.(r) || INK }));
          return;
        }
        pp.text(v, q.al === 'l' ? cx + 3 : q.al === 'r' ? cx + q.w - 1.5 : cx + q.w / 2, y0 + rh * (i + 1.5), zz, {
          b,
          al: q.al,
          c: q.c?.(r) || INK
        });
      });
      cx += q.w;
    }
    cx = x;
    for (const q of spec.slice(0, -1)) {
      cx += q.w;
      pp.path(
        [
          [
            [cx, y0 + rh],
            [cx, ye]
          ]
        ],
        { s: '#aab4c0', w: 0.35 },
        false
      );
      pp.path(
        [
          [
            [cx, y0],
            [cx, y0 + rh]
          ]
        ],
        { s: '#5d7596', w: 0.35 },
        false
      );
    }
    for (let i = 1; i < n; i++)
      pp.path(
        [
          [
            [x, y0 + rh * (i + 1)],
            [x + Wd, y0 + rh * (i + 1)]
          ]
        ],
        { s: '#aab4c0', w: 0.35 },
        false
      );
    box(x, y0, Wd, ye - y0, { s: NAVY, w: 0.9, j: 0 });
    return ye;
  };
  const north = (pp, x, y, k = 1) => {
    const p = L => L.map(([a, b]) => [x + a * k, y - b * k]);
    pp.path(
      [
        p([
          [0, 24],
          [-3.3, 0],
          [0, 4.6]
        ])
      ],
      { f: INK, s: INK, w: 0.6, j: 0 }
    );
    pp.path(
      [
        p([
          [0, 24],
          [3.3, 0],
          [0, 4.6]
        ])
      ],
      { f: '#ffffff', s: INK, w: 0.6, j: 0 }
    );
    pp.text('N', x, y - 27.6 * k, 12 * k, { b: 1, al: 'c' });
  };
  const scalebar = (pp, x1, y, mm, m) => {
    const x0 = x1 - mm;
    pp.path(
      [
        [
          [x0 - 3, y - 6.2],
          [x1 + 3, y - 6.2],
          [x1 + 3, y + 2.2],
          [x0 - 3, y + 2.2]
        ]
      ],
      { f: '#ffffff', a: 0.84 }
    );
    for (let i = 0; i < 4; i++)
      pp.path(
        [
          [
            [x0 + (mm * i) / 4, y - 1.5],
            [x0 + (mm * (i + 1)) / 4, y - 1.5],
            [x0 + (mm * (i + 1)) / 4, y],
            [x0 + (mm * i) / 4, y]
          ]
        ],
        { f: i % 2 ? '#ffffff' : INK, s: INK, w: 0.5, j: 0 }
      );
    pp.text('0', x0, y - 3.6, 7, { al: 'c' });
    pp.text(m + 'm', x1, y - 3.6, 7, { al: 'c' });
  };
  const frame = (pp, x, y, w, h, s = INK, lw = 0.8) =>
    pp.path(
      [
        [
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h]
        ]
      ],
      { s, w: lw, j: 0 }
    );
  /** 地図の窓。 X(p) で現場座標 → 紙のmm */
  const view = (x, y, w, h, C, sc) => {
    const k = 1000 / sc;
    return {
      x,
      y,
      w,
      h,
      C,
      sc,
      k,
      X: p => [x + w / 2 + (p[0] - C[0]) * k, y + h / 2 - (p[1] - C[1]) * k],
      r: w / k / 2,
      box: [C[0] - w / k / 2, C[1] - h / k / 2, C[0] + w / k / 2, C[1] + h / k / 2]
    };
  };
  const vis = (V, b) => b[2] > V.box[0] && b[0] < V.box[2] && b[3] > V.box[1] && b[1] < V.box[3];
  /** 背景の地図。 Pdf.base が用意されていれば（公開版）、地理院のベクトル地図を描く */
  Pdf.base = null;
  Pdf.live = false;
  const hasMap = s => !!(s.base || s.img || (Pdf.live && s.geo));
  const basemap = (pp, s, V) => {
    if (Pdf.base?.(pp, s, V)) return;
    if (!s.base) return;
    const [ox, oy] = s.c,
      go = (L, q, close) => {
        for (const e of L) {
          const rs = (Array.isArray(e[0]) ? e : [e]).map(r => {
            const o = [];
            for (let i = 0; i < r.length; i += 2) o.push([r[i] - ox, r[i + 1] - oy]);
            return o;
          });
          if (vis(V, G.bbox(rs[0])))
            pp.path(
              rs.map(r => r.map(V.X)),
              q,
              close
            );
        }
      },
      k = Math.min(1, V.k / 2 + 0.25);
    go(s.base.shed, { f: '#f5eedb', s: '#bdae89', w: 0.4 * k, d: [2, 1.4] }, true);
    go(s.base.bldg, { f: '#ece5d6', s: '#bdae89', w: 0.5 * k }, true);
    go(s.base.water, { s: '#5a9bdc', w: 0.9 * k }, false);
    go(s.base.road, { s: '#8b939c', w: 1.25 * k }, false);
    go(s.base.rail || [], { s: '#8b3a3a', w: 1.8 * k }, false);
  };
  const overlays = (pp, s, V, over) => {
    const [ox, oy] = s.c;
    for (const o of over || []) {
      if (o.on === false || o.kind === 'img') continue;
      const hid = new Set(o.hide || []),
        col = c => {
          const v = o.col && o.col !== 'src' ? o.col : c?.[0] === '#' ? c : OCOL[c] || INK;
          return v;
        },
        f = p => {
          const q = G.ap(o.T, p);
          return [q[0] - ox, q[1] - oy];
        };
      for (const g of o.d.groups)
        if (!hid.has(g.l))
          for (const l of g.p) {
            const r = l.map(f);
            if (vis(V, G.bbox(r))) pp.path([r.map(V.X)], { s: col(g.c), w: 0.6, d: g.d ? [2.4, 1.6] : undefined }, false);
          }
      const sc = G.scaleOf(o.T);
      if (o.txt !== false)
        for (const t of o.d.texts) {
          if (hid.has(t.l)) continue;
          const p = f([t.x, t.y]),
            z = (t.h * sc * V.k) / PT;
          if (z < 2.5 || z > 40 || !vis(V, [...p, ...p])) continue;
          const q = V.X(p),
            u = [o.T[0] * t.u[0] + o.T[2] * t.u[1], o.T[1] * t.u[0] + o.T[3] * t.u[1]],
            rot = (Math.atan2(u[1], u[0]) * 180) / Math.PI,
            up = t.b >= 7 ? 1 : t.b >= 4 ? 0 : -1,
            [c, n] = cs(rot),
            dy = up * z * PT * 0.5;
          pp.text(t.t, q[0] + n * dy, q[1] + c * dy, z, { rot, al: ['r', 'l', 'c'][t.b % 3], c: col(t.c) });
        }
      if (o.kind !== 'csv')
        for (const m of o.d.marks) {
          const p = f([m.x, m.y]);
          if (hid.has(m.l) || !vis(V, [...p, ...p])) continue;
          const q = V.X(p);
          pp.circle(q[0], q[1], 0.6, { s: col(m.c), w: 0.6 });
          if (m.n && o.kind !== 'sfc') pp.text(m.n, q[0], q[1] - 2.2, 5.4, { al: 'c', c: col(m.c), halo: '#ffffff', hw: 1.4 });
        }
    }
  };
  const lots = (pp, s, V, photo) => {
    const rows = Site.rows(s),
      inn = new Set(rows.map(r => r.l)),
      R = l => [l.ring, ...l.holes].map(r => r.map(V.X)),
      P = (l, q) => pp.path(R(l), q);
    for (const l of s.list) if (!inn.has(l) && vis(V, l.bb)) P(l, { s: photo ? '#ffffff' : '#b9c2cc', w: photo ? 0.45 : 0.35, a: photo ? 0.55 : 1 });
    const L = rows.filter(r => vis(V, r.l.bb));
    if (photo) {
      for (const r of L.filter(r => r.role === 'o')) {
        P(r.l, { s: '#10202e', w: 1.5, a: 0.55 });
        P(r.l, { s: '#ffffff', w: 0.6 });
      }
      for (const r of L.filter(r => r.role === 'a')) P(r.l, { s: '#10202e', w: 2, a: 0.55 });
      for (const r of L.filter(r => r.role === 'a')) P(r.l, { s: '#7fd6ff', w: 1.1 });
      for (const r of L.filter(r => r.role === 't')) {
        P(r.l, { s: '#3a1500', w: 3.4 });
        P(r.l, { s: '#ff8a1f', w: 2.1 });
      }
    } else {
      for (const r of L) P(r.l, { s: '#33414f', w: 0.5 });
      for (const r of L.filter(r => r.role === 'a')) P(r.l, { s: BL, w: 0.95 });
      for (const r of L.filter(r => r.role === 't')) P(r.l, { s: OR, w: 1.9 });
    }
  };
  const lotFills = (pp, s, V) => {
    for (const { l, role } of Site.rows(s)) {
      if (!vis(V, l.bb)) continue;
      const q = role !== 'o' ? null : l.k === 'road' ? { f: '#e3e6ea', a: 0.85 } : l.k === 'water' ? { f: '#c9e4f8', a: 0.85 } : null;
      if (q)
        pp.path(
          [l.ring, ...l.holes].map(r => r.map(V.X)),
          q
        );
    }
  };
  /** 重ねた座標CSVの点（街区基準点など）。基準点と同じように、地番をよけて名前を出す */
  const overPts = (s, V, over) =>
    (over || [])
      .filter(o => o.kind === 'csv' && o.on !== false && !(o.hide || []).includes(1))
      .flatMap(o =>
        o.d.marks.map(m => {
          const q = G.ap(o.T, [m.x, m.y]);
          return { n: o.txt === false ? '' : m.n, q: V.X([q[0] - s.c[0], q[1] - s.c[1]]), col: o.col && o.col !== 'src' ? o.col : OCOL[m.c] || INK };
        })
      );
  /** 道路の路線名。道路の向きにそって置く。場所がふさがっていたら、道路にそって少しずらす。置いた四角を返す */
  const roadNames = (pp, s, V, photo, block, z0 = 8.4) => {
    const f = [V.x + 0.8, V.y + 0.8, V.x + V.w - 0.8, V.y + V.h - 0.8],
      T = Site.target(s).ring.map(V.X),
      used = [],
      out = [];
    for (const r of s.rd || []) {
      const q = V.X(r.q),
        [cc, sn] = cs(r.ra);
      let ok = null;
      if (q[0] < f[0] || q[0] > f[2] || q[1] < f[1] || q[1] > f[3]) continue;
      for (const [short, z] of [
        [false, z0],
        [false, z0 * 0.85],
        [true, z0 * 0.9],
        [true, z0 * 0.75]
      ]) {
        const t = Site.roadText(r, short);
        if (!t) break;
        const w = pp.em(t, 1) * z * PT,
          h = z * PT * 1.05;
        for (const d of [0, 3, -3, 6, -6, 9, -9, 13, -13, 18, -18, 24, -24]) {
          const p = [q[0] + cc * d, q[1] - sn * d],
            R = rr(p[0], p[1], w + 0.6, h, r.ra);
          if (inRect(R, f) && !polyHit(R, T) && ![...block, ...used].some(u => cvx(R, u))) {
            ok = { t, z, p, R };
            break;
          }
        }
        if (ok) break;
      }
      if (ok) {
        used.push(ok.R);
        out.push([ok, r]);
      }
    }
    return {
      used,
      draw: () => {
        for (const [o, r] of out)
          pp.text(o.t, o.p[0], o.p[1], o.z, {
            b: 1,
            al: 'c',
            rot: r.ra,
            c: photo ? '#ffffff' : r.k === '国道' ? '#b3261e' : r.k === '県道' ? '#8a5a00' : '#3f4a56',
            halo: photo ? '#0b1722' : '#ffffff',
            hw: photo ? 2.3 : 2
          });
      }
    };
  };
  const labels = (pp, s, V, photo, extra, over) => {
    const f = [V.x + 0.6, V.y + 0.6, V.x + V.w - 0.6, V.y + V.h - 0.6],
      kp = [...overPts(s, V, over), ...s.kpl.map(k => ({ ...k, q: V.X([k.x, k.y]) }))].filter(k =>
        inRect([k.q], [f[0] + 1, f[1] + 1, f[2] - 1, f[3] - 1])
      ),
      blk0 = [...kp.map(k => rr(k.q[0], k.q[1], 4, 4)), ...extra],
      RN = roadNames(pp, s, V, photo, blk0),
      blk = [...blk0, ...RN.used];
    const L = Site.rows(s)
        .filter(r => vis(V, r.l.bb) && (!photo || r.role !== 'o' || G.area(r.l.ring) > 38))
        .map(({ l, role }) => ({
          s: G.short(l.n),
          R: l.ring.map(V.X),
          H: l.holes.map(h => h.map(V.X)),
          t: role === 't',
          a: role === 'a',
          A: G.area(l.ring)
        })),
      r = placeLabels(pp, L, f, blk),
      T = L.find(l => l.t)?.R || [],
      hc = photo ? '#0b1722' : '#ffffff';
    for (const q of r.out) {
      const c = photo ? '#ffffff' : q.l.t ? '#9a3200' : q.l.a ? '#173f73' : INK;
      if (q.q) {
        if (photo) pp.path([[q.q, [q.x, q.y]]], { s: hc, w: 1.3 }, false);
        pp.path([[q.q, [q.x, q.y]]], { s: photo ? '#ffffff' : INK, w: 0.45 }, false);
        pp.circle(q.q[0], q.q[1], 0.38, { f: photo ? '#ffffff' : INK });
      }
    }
    RN.draw();
    for (const q of r.out)
      pp.text(q.s, q.x, q.y, q.z, {
        b: q.l.t,
        c: photo ? '#ffffff' : q.l.t ? '#9a3200' : q.l.a ? '#173f73' : INK,
        rot: q.a,
        al: 'c',
        halo: hc,
        hw: photo ? 2.1 : 1.8
      });
    for (const k of kp) {
      const [x, y] = k.q,
        z = k.col ? 7 : 5.6,
        u = k.col ? 1.45 : 1,
        kc = photo ? '#ffe97a' : k.col || '#0a3d91';
      pp.path(
        [
          [
            [x, y - 1.15 * u],
            [x + u, y + 0.75 * u],
            [x - u, y + 0.75 * u]
          ]
        ],
        { f: k.col || (photo ? '#ffe14d' : '#ffffff'), s: k.col ? '#ffffff' : '#0a3d91', w: k.col ? 0.6 : 0.9, j: 0 }
      );
      if (!k.n) continue;
      const w = pp.em(k.n) * z * PT,
        h = z * PT;
      let ok = null;
      for (let i = 0; i < 45 && !ok; i++)
        for (let q = 0; q < 24; q++) {
          const rrr = 3 + i,
            [c, n] = cs(q * 15),
            X = x + (rrr + (w / 2) * Math.abs(c)) * c,
            Y = y - rrr * n,
            R = rr(X, Y, w + 0.6, h + 0.6);
          if (
            inRect(R, f) &&
            !near(R, T, 0.4) &&
            !r.placed.some(u => cvx(R, u)) &&
            !r.lines.some(e => segHit(e[0], e[1], R)) &&
            !T.some((u, j) => G.crossing([x, y], [X, Y], u, T[(j + 1) % T.length]))
          ) {
            ok = { X, Y, R, rrr };
            break;
          }
        }
      if (!ok) continue;
      r.placed.push(ok.R);
      if (ok.rrr > 4.6)
        pp.path(
          [
            [
              [x, y],
              [ok.X, ok.Y]
            ]
          ],
          { s: photo ? '#ffe14d' : kc, w: 0.4 },
          false
        );
      pp.text(k.n, ok.X, ok.Y, z, { al: 'c', b: !!k.col, c: kc, halo: hc, hw: 1.6 });
    }
    return r.miss;
  };
  /** 申請地の拡大図（元の座標のまま）。使った縮尺を返す */
  const zoomfig = (pp, s, x, y, w, h, scales, nums, ls = 9) => {
    const t = Site.target(s),
      E = t.raw.map(p => [p[1], p[0]]),
      bx = G.bbox(E),
      mg = nums ? 20 : 16;
    let sc = scales[scales.length - 1];
    for (const q of scales)
      if (((bx[2] - bx[0]) * 1000) / q + mg <= w && ((bx[3] - bx[1]) * 1000) / q + (nums ? 16 : 9) <= h) {
        sc = q;
        break;
      }
    const V = view(x, y, w, h, [(bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2], sc),
      P = E.map(V.X),
      H = t.rawH.map(r => r.map(p => V.X([p[1], p[0]]))),
      f = [x + 1, y + 1, x + w - 1, y + h - 1],
      N = P.length;
    pp.clip(x, y, w, h);
    for (const { l } of Site.rows(s))
      if (l !== t && !Site.far(s, l)) {
        const r = l.raw.map(p => [p[1], p[0]]);
        if (vis(V, G.bbox(r))) pp.path([r.map(V.X)], { s: '#b3bcc6', w: 0.45 });
      }
    pp.path([P, ...H], { f: '#ffd9a8', s: OR, w: 1.6, j: 0 });
    const hits = (R, L) => L.some(u => cvx(R, u)),
      c0 = G.centroid(P),
      c = G.inPoly(c0, P, H) ? c0 : G.pole(P, H).p,
      pl = [],
      ld = [];
    let z = 15;
    for (const q of [15, 13, 11, 9]) {
      z = q;
      const R = rr(c[0], c[1], pp.em(t.n, 1) * q * PT, q * 0.4);
      if (inPoly(R, P, H)) break;
    }
    pl.push(rr(c[0], c[1], pp.em(t.n, 1) * z * PT, z * 0.4));
    const dots = P.map(p => rr(p[0], p[1], 1.5, 1.5)),
      after = [],
      nw = nums && s.pn ? i => pp.em(t.p[i], 1) * 9.4 * PT : null;
    if (nums)
      for (let i = 0; i < N; i++) {
        const v = P[i],
          n = q => {
            const d = [q[0] - v[0], q[1] - v[1]],
              L = Math.hypot(...d) || 1;
            return [d[0] / L, d[1] / L];
          },
          a = n(P[(i - 1 + N) % N]),
          b = n(P[(i + 1) % N]);
        let d = [-(a[0] + b[0]), -(a[1] + b[1])];
        if (Math.hypot(...d) < 0.15) d = [-b[1], b[0]];
        const L = Math.hypot(...d);
        d = [d[0] / L, d[1] / L];
        if (G.inside([v[0] + d[0] * 0.06, v[1] + d[1] * 0.06], P)) d = [-d[0], -d[1]];
        let ok = null;
        for (let q = 0; q < 28 && !ok; q++)
          for (const dg of [0, 18, -18, 36, -36, 54, -54, 75, -75, 95, -95]) {
            const r = 3 + 0.6 * q,
              [cc, sn] = cs(dg),
              u = [d[0] * cc - d[1] * sn, d[0] * sn + d[1] * cc],
              p = nw ? [v[0] + u[0] * (r - 1.2 + nw(i) / 2), v[1] + u[1] * (r - 0.4)] : [v[0] + u[0] * r, v[1] + u[1] * r],
              R = nw ? rr(p[0], p[1], nw(i) + 0.5, 3.5) : rr(p[0], p[1], 3.9, 3.9),
              a0 = [v[0] + u[0] * 0.8, v[1] + u[1] * 0.8];
            if (
              !inRect(R, f) ||
              polyHit(R, P) ||
              hits(R, pl) ||
              hits(R, dots) ||
              [...pl, ...dots.filter((_, j) => j !== i)].some(e => segHit(a0, p, e)) ||
              ld.some(e => segHit(e[0], e[1], R))
            )
              continue;
            ok = { p, R, r, a0 };
            break;
          }
        if (!ok) continue;
        pl.push(ok.R);
        if (ok.r > 3.3) {
          pp.path([[v, ok.p]], { s: NAVY, w: 0.4 }, false);
          ld.push([ok.a0, ok.p]);
        }
        after.push(() => {
          if (nw) return pp.text(t.p[i], ok.p[0], ok.p[1], 9.4, { b: 1, al: 'c', c: NAVY, halo: '#ffffff', hw: 1.8 });
          pp.circle(ok.p[0], ok.p[1], 1.75, { f: '#ffffff', s: NAVY, w: 0.6 });
          pp.text(String(i + 1), ok.p[0], ok.p[1], i > 98 ? 5 : 6.6, { al: 'c', c: NAVY });
        });
      }
    const ed = P.map((p, i) => ({ i, a: p, b: P[(i + 1) % N], ln: G.dist(t.raw[i], t.raw[(i + 1) % N]), L: G.dist(p, P[(i + 1) % N]) })).sort(
        (a, b) => b.L - a.L
      ),
      eh = R => ed.some(e => segHit(e.a, e.b, R));
    for (const e of ed) {
      if (e.L < 0.05) continue;
      const tx = e.ln.toFixed(2),
        wd = pp.em(tx) * ls * PT,
        hh = ls * PT * 0.95,
        xm = (e.a[0] + e.b[0]) / 2,
        ym = (e.a[1] + e.b[1]) / 2,
        ux = (e.b[0] - e.a[0]) / e.L,
        uy = (e.b[1] - e.a[1]) / e.L,
        ang = (((((-Math.atan2(uy, ux) * 180) / Math.PI + 90) % 180) + 180) % 180) - 90;
      let nx = [-uy, ux];
      if (G.inside([xm + nx[0] * 0.04, ym + nx[1] * 0.04], P)) nx = [uy, -ux];
      let ok = null;
      if (wd <= e.L * 0.98)
        for (const sg of [1, -1]) {
          for (const off of [2.4, 2.9]) {
            const p = [xm + nx[0] * sg * off, ym + nx[1] * sg * off],
              R = rr(p[0], p[1], wd, hh, ang);
            if (inRect(R, f) && !hits(R, pl) && !hits(R, dots) && !ld.some(q => segHit(q[0], q[1], R)) && !eh(R)) {
              ok = { p, R, a: ang };
              break;
            }
          }
          if (ok) break;
        }
      if (!ok)
        for (let q = 0; q < 44 && !ok; q++)
          for (const dg of [0, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75]) {
            const off = 3.6 + 0.7 * q,
              [cc, sn] = cs(dg),
              v = [nx[0] * cc - nx[1] * sn, nx[0] * sn + nx[1] * cc],
              p = [xm + v[0] * off, ym + v[1] * off],
              R = rr(p[0], p[1], wd + 0.7, hh + 0.7),
              a0 = [xm + v[0] * 0.3, ym + v[1] * 0.3];
            if (
              !inRect(R, f) ||
              polyHit(R, P) ||
              hits(R, pl) ||
              hits(R, dots) ||
              pl.some(u => segHit(a0, p, u)) ||
              ld.some(u => G.crossing(a0, p, u[0], u[1]) || segHit(u[0], u[1], R)) ||
              P.some((u, j) => G.crossing(a0, p, u, P[(j + 1) % N]))
            )
              continue;
            ok = { p, R, a: 0, ld: a0 };
            break;
          }
      if (!ok)
        for (let q = 0; q < 14 && !ok; q++)
          for (const sh of [0, 2, -2, 4, -4, 6, -6]) {
            const off = 2.6 + 0.4 * q,
              p = [xm - nx[0] * off + ux * sh, ym - nx[1] * off + uy * sh],
              R = rr(p[0], p[1], wd + 0.5, hh + 0.5);
            if (inPoly(R, P, H) && !hits(R, pl) && !hits(R, dots)) {
              ok = { p, R, a: 0 };
              break;
            }
          }
      if (!ok) continue;
      pl.push(ok.R);
      if (ok.ld) {
        ld.push([ok.ld, ok.p]);
        pp.path([[[xm, ym], ok.p]], { s: INK, w: 0.4 }, false);
      }
      after.push(() => pp.text(tx, ok.p[0], ok.p[1], ls, { rot: ok.a, al: 'c', halo: '#ffffff', hw: 1.6 }));
    }
    for (const p of P) pp.circle(p[0], p[1], 0.6, { f: '#ffffff', s: INK, w: 0.8 });
    pp.text(t.n, c[0], c[1], z, { b: 1, c: '#9a3200', al: 'c' });
    after.forEach(fn => fn());
    pp.unclip();
    frame(pp, x, y, w, h, '#8895a3', 0.6);
    return sc;
  };
  /** 基準点マップから取りこんだ点が出ているか */
  const kijun = over => (over || []).find(o => o.name === '街区基準点.csv' && o.on !== false);
  const KSRC = '　街区基準点：国土交通省「都市再生街区基本調査」';
  const SRC = s =>
    hasMap(s)
      ? `出典：登記所備付地図データ（法務省）、地理院タイル${Pdf.live ? '・最適化ベクトルタイル' : ''}（国土地理院）を加工して作成`
      : '出典：登記所備付地図データ（法務省）を加工して作成';
  const POS = s =>
    s.rough
      ? Site.pos(s)
      : s.T !== G.I
        ? '画面で位置合わせした推定位置。'
        : s.fitNote || (s.geo ? '公共座標のまま。' : '任意座標のまま（実際の場所とは結びついていない）。');
  const csT = s => `元データ ${s.src || ''}（${s.cs}）`;
  /** 申請地の円（半径）が入る切りのよい縮尺 */
  const mapScale = s => {
    const r = Math.max(s.rad || 50, ...Site.target(s).ring.map(p => Math.hypot(...p))) * 1.02;
    return [250, 300, 500, 600, 1000, 1200, 2500, 5000].find(q => (128 * q) / 1000 >= r) || 10000;
  };
  const ADJN = 22;

  /* ================= 1ページ目：地図に重ねた隣接図 ================= */
  const pageMap = async (pp, s, X) => {
    pp.page();
    const sc = mapScale(s),
      t = Site.target(s),
      C = Site.center(t),
      rows = Site.rows(s);
    head(pp, s, hasMap(s) || X.over?.length ? '隣接図（地図重ね）' : '隣接図', `縮尺 1/${sc}（A3・等倍で印刷）　${csT(s)}`, X.set);
    const V = view(12, 26, 256, 256, C, sc);
    pp.clip(V.x, V.y, V.w, V.h);
    if (Pdf.live && s.geo && !s.base && !Pdf.ready?.(s)) {
      const im = await X.ortho('map', V, 1200).catch(() => null);
      if (im) await pp.image(im, V.x, V.y, V.w, V.h, 0.55);
    }
    lotFills(pp, s, V);
    basemap(pp, s, V);
    for (const { l, role } of rows)
      if (role !== 'o' && vis(V, l.bb))
        pp.path(
          [l.ring, ...l.holes].map(r => r.map(V.X)),
          role === 't' ? { f: ORF, a: 0.55 } : { f: BLF, a: 0.42 }
        );
    overlays(pp, s, V, X.over);
    if (s.fit === 'exact') {
      const st = sc <= 600 ? 20 : sc <= 1200 ? 50 : 100,
        [ox, oy] = s.c,
        a = [Math.ceil((V.box[0] + ox) / st) * st, Math.ceil((V.box[1] + oy) / st) * st];
      for (let u = a[0]; u < V.box[2] + ox; u += st)
        for (let v = a[1]; v < V.box[3] + oy; v += st) {
          const q = V.X([u - ox, v - oy]);
          pp.path(
            [
              [
                [q[0] - 2, q[1]],
                [q[0] + 2, q[1]]
              ],
              [
                [q[0], q[1] - 2],
                [q[0], q[1] + 2]
              ]
            ],
            { s: '#d6336c', w: 0.35 },
            false
          );
        }
    }
    lots(pp, s, V);
    const miss = labels(pp, s, V, false, [rr(268 - 8, 26 + 18, 16, 36), rr(268 - 24, 282 - 5.5, 48, 11)], X.over);
    pp.unclip();
    frame(pp, V.x, V.y, V.w, V.h);
    north(pp, 268 - 8, 26 + 33);
    const bm = sc <= 600 ? 20 : sc <= 1200 ? 50 : 100;
    scalebar(pp, 268 - 5, 282 - 3.4, bm * V.k, bm);
    if (s.fit === 'exact') {
      const st = sc <= 600 ? 20 : sc <= 1200 ? 50 : 100,
        [ox, oy] = s.c;
      for (let u = Math.ceil((V.box[0] + ox) / st) * st; u < V.box[2] + ox; u += st)
        pp.text(`Y=${u}`, V.X([u - ox, 0])[0], 284.2, 5.6, { al: 'c', c: '#a61e4d' });
      for (let v = Math.ceil((V.box[1] + oy) / st) * st; v < V.box[3] + oy; v += st)
        pp.text(`X=${v}`, 10.4, V.X([0, v - oy])[1], 5.6, { al: 'c', c: '#a61e4d', rot: 90 });
    }
    const x0 = 276,
      A = rows.filter(r => r.role !== 'o'),
      A1 = A.slice(0, ADJN),
      d = i => X.data?.(i) || {},
      rh = Math.min(A1.length > 8 ? 8 : 8.8, 150 / (A1.length + 1)),
      z = Math.min(12, rh * 1.5);
    pp.text(`申請地 ${t.n}　${G.m2(t.area)} ㎡`, x0, 29, 15, { b: 1 });
    const ye = table(
      pp,
      A1,
      x0,
      34,
      rh,
      z,
      [
        { h: '番号', w: 12, v: r => r.no, al: 'c' },
        { h: '区分', w: 17, v: r => (r.role === 't' ? ['申請地'] : '隣接'), al: 'c' },
        { h: '地番', w: 25, v: r => (r.role === 't' ? [r.l.n] : r.l.n), al: 'l' },
        { h: '地目', w: 18, v: r => d(r.l.i).chimoku, al: 'c' },
        { h: '所有者', w: 33, v: r => d(r.l.i).owner || Site.roadOf(s, r.l), al: 'l' },
        { h: '面積', w: 27, v: r => G.m2(r.l.area) + ' ㎡', al: 'r' }
      ],
      r => (r.role === 't' ? '#ffe8cc' : '#eaf3fc')
    );
    if (A.length > A1.length) pp.text(`※ 隣接は全部で${A.length - 1}筆。続きは面積表のページ。`, x0, ye + 3, 7.2, { c: '#b02a0c' });
    const y1 = ye + 3.6 + (A.length > A1.length ? 3 : 0);
    pp.text('申請地 拡大図（辺長の単位：m）', x0, y1 + 1.2, 10, { b: 1 });
    const z1 = zoomfig(pp, s, x0, y1 + 4.6, 132, 262.4 - y1 - 4.6, [50, 100, 200, 250, 300, 400, 500, 600, 1000, 1200, 2500, 5000, 10000]);
    pp.text(`縮尺 1/${z1}`, 408, y1 + 1.2, 10, { b: 1, al: 'r' });
    let x = x0;
    const hasK = k => rows.some(r => r.l.k === k),
      it = [
        [[ORF, OR, 1.2], '申請地'],
        [['#d2e5f8', BL, 0.9], '隣接'],
        ...(hasK('road') ? [[['#e3e6ea', '#33414f', 0.5], /^u?M$/.test(s.id) ? '道路・水路など（900番台）' : '道路など']] : []),
        ...(hasK('water') ? [[['#c9e4f8', '#33414f', 0.5], '水路']] : []),
        ...(hasMap(s) ? [[['#ece5d6', '#bdae89', 0.5], '建物']] : [])
      ];
    for (const [q, n] of it) {
      pp.path(
        [
          [
            [x, 265],
            [x + 5, 265],
            [x + 5, 268.2],
            [x, 268.2]
          ]
        ],
        { f: q[0], s: q[1], w: q[2], j: 0 }
      );
      pp.text(n, x + 6.3, 266.6, 7.5);
      x += 6.3 + pp.em(n) * 7.5 * PT + 4.2;
    }
    if (s.kpl.length) {
      pp.path(
        [
          [
            [x + 1.4, 265.5],
            [x + 2.5, 267.5],
            [x + 0.3, 267.5]
          ]
        ],
        { f: '#ffffff', s: '#0a3d91', w: 0.9, j: 0 }
      );
      pp.text('基準点', x + 4, 266.6, 7.5);
      x += 4 + pp.em('基準点') * 7.5 * PT + 3.6;
    }
    const kj = kijun(X.over);
    if (kj && x < 388) {
      const c = kj.col && kj.col !== 'src' ? kj.col : OCOL.red;
      pp.path(
        [
          [
            [x + 1.5, 265.2],
            [x + 2.9, 267.7],
            [x + 0.1, 267.7]
          ]
        ],
        { f: c }
      );
      pp.text('街区基準点', x + 4, 266.6, 7.5);
    }
    pp.text('位置：' + POS(s), x0, 271.6, 7.2);
    pp.text('面積・辺長は、図上測量の座標から計算した値（登記簿の地積や実測値ではない）。', x0, 276, 7.2);
    pp.text(SRC(s), x0, 280.4, 7.2);
    const k2 = kijun(X.over);
    if (k2) pp.text(KSRC.trim(), x0, 284.4, 7.2);
    if (s.notes[0] && !/^u?M$/.test(s.id)) pp.text('※ ' + s.notes[0], x0, k2 ? 288.4 : 285.2, 7.2, { b: 1, c: '#b02a0c' });
    return miss;
  };
  /* ================= 2ページ目：航空写真・案内図・昔と今 ================= */
  const chip = (pp, x, y, t, z, f = NAVY, al = 'l') => {
    const w = pp.em(t, 1) * z * PT + 2.4,
      h = z * PT + 1.7,
      a = al === 'c' ? x - w / 2 : x;
    pp.path(
      [
        [
          [a, y - h / 2],
          [a + w, y - h / 2],
          [a + w, y + h / 2],
          [a, y + h / 2]
        ]
      ],
      { f, a: 0.92 }
    );
    pp.text(t, a + 1.2, y, z, { b: 1, c: '#ffffff' });
  };
  const qr = (pp, url, x, y, w) => {
    const q = qrcode(0, 'M');
    q.addData(url);
    q.make();
    const n = q.getModuleCount(),
      k = w / (n + 2),
      R = [];
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        if (q.isDark(r, c)) {
          let e = c;
          while (e + 1 < n && q.isDark(r, e + 1)) e++;
          const X = x + (c + 1) * k,
            Y = y + (r + 1) * k;
          R.push([
            [X, Y],
            [X + (e - c + 1) * k, Y],
            [X + (e - c + 1) * k, Y + k * 1.01],
            [X, Y + k * 1.01]
          ]);
          c = e;
        }
    for (const r of R) pp.path([r], { f: '#000000' });
  };
  const pagePhoto = async (pp, s, X) => {
    pp.page();
    const sc = mapScale(s),
      t = Site.target(s),
      C = Site.center(t),
      ll = Site.ll(s, C);
    head(pp, s, '航空写真に重ねた図・案内図・昔と今', `左の図は縮尺 1/${sc}（A3・等倍で印刷）　写真は1画素が約0.5m`, X.set);
    const V = view(12, 26, 256, 256, C, sc);
    pp.clip(V.x, V.y, V.w, V.h);
    const ph = await X.ortho('photo', V, 1500);
    if (ph) await pp.image(ph, V.x, V.y, V.w, V.h);
    else
      pp.path(
        [
          [
            [V.x, V.y],
            [V.x + V.w, V.y],
            [V.x + V.w, V.y + V.h],
            [V.x, V.y + V.h]
          ]
        ],
        { f: '#5b6670' }
      );
    lots(pp, s, V, true);
    labels(pp, s, V, true, [rr(268 - 8, 26 + 18, 16, 36), rr(268 - 24, 282 - 5.5, 48, 11)], X.over);
    pp.path(
      [
        [
          [253, 27.6],
          [266.4, 27.6],
          [266.4, 61.4],
          [253, 61.4]
        ]
      ],
      { f: '#ffffff', a: 0.86 }
    );
    pp.unclip();
    frame(pp, V.x, V.y, V.w, V.h);
    north(pp, 268 - 8.2, 26 + 33.4);
    const bm = sc <= 600 ? 20 : 50;
    scalebar(pp, 268 - 5, 282 - 3.4, bm * V.k, bm);
    const x0 = 276;
    pp.text('案内図', x0, 29, 11.5, { b: 1 });
    pp.text('縮尺 1/3000', 380, 29, 8.5, { al: 'r', c: GR });
    const A = view(x0, 33, 104, 100, C, 3000);
    pp.clip(A.x, A.y, A.w, A.h);
    const gm = await X.ortho('z17', A, 900);
    if (gm) await pp.image(gm, A.x, A.y, A.w, A.h);
    pp.path([t.ring.map(A.X)], { f: OR, s: '#7a2800', w: 0.8 });
    const q = A.X(C);
    pp.circle(q[0], q[1], 9, { s: OR, w: 2.2 });
    chip(pp, q[0], q[1] - 13.2, '申請地 ' + t.n, 9, OR, 'c');
    pp.unclip();
    frame(pp, A.x, A.y, A.w, A.h);
    qr(pp, Site.gurl(ll), 383, 33, 25);
    pp.text('スマホで地図を開く', 395.5, 61.5, 7, { al: 'c', b: 1 });
    pp.text('（Googleマップ）', 395.5, 65.6, 6.6, { al: 'c', c: GR });
    pp.text('緯度・経度', 395.5, 74, 7, { al: 'c', b: 1 });
    pp.text(ll[0].toFixed(6), 395.5, 78.4, 7.4, { al: 'c' });
    pp.text(ll[1].toFixed(6), 395.5, 82.6, 7.4, { al: 'c' });
    if (s.fit !== 'exact') pp.text('（推定）', 395.5, 87.4, 7, { al: 'c', c: GR });
    pp.text('昔と今（オレンジの線が申請地）', x0, 140, 11.5, { b: 1 });
    pp.text('縮尺 1/1000', 408, 140, 8.5, { al: 'r', c: GR });
    let i = 0;
    for (const [id, lab] of [
      ['y60', '1961〜1969年'],
      ['y70', '1974〜1978年'],
      ['photo', '最新の写真'],
      ['map', '今の地図']
    ]) {
      const B = view(x0 + (i % 2) * 67.5, 144.5 + (i >> 1) * 67, 64.5, 64.5, C, 1000);
      i++;
      pp.clip(B.x, B.y, B.w, B.h);
      if (id === 'map') {
        basemap(pp, s, B);
        pp.path([t.ring.map(B.X)], { f: ORF, a: 0.8 });
        pp.path([t.ring.map(B.X)], { s: OR, w: 1.4 });
      } else {
        const im = await X.ortho(id, B, 760);
        if (im) await pp.image(im, B.x, B.y, B.w, B.h);
        else {
          pp.path(
            [
              [
                [B.x, B.y],
                [B.x + B.w, B.y],
                [B.x + B.w, B.y + B.h],
                [B.x, B.y + B.h]
              ]
            ],
            { f: '#e8ebee' }
          );
          pp.text('この年代の写真はない', B.x + B.w / 2, B.y + B.h / 2 + 12, 8, { al: 'c', c: GR });
        }
        pp.path([t.ring.map(B.X)], { s: '#3a1500', w: 2.7 });
        pp.path([t.ring.map(B.X)], { s: '#ff8a1f', w: 1.7 });
      }
      chip(pp, B.x + 2, B.y + 3.4, lab, 7.6);
      pp.unclip();
      frame(pp, B.x, B.y, B.w, B.h, INK, 0.6);
    }
    pp.text('筆の位置：' + POS(s), x0, 279.4, 7);
    pp.text(
      !Pdf.live && { M: 11, K: 8 }[s.id]
        ? `1974〜1978年の写真は、元の位置が約${{ M: 11, K: 8 }[s.id]}mずれていたので道路に合わせて直した。`
        : '古い写真は、元の位置が数m〜10mほどずれていることがある。',
      x0,
      283.6,
      7
    );
    pp.text(SRC(s), x0, 287.8, 7);
  };
  /* ================= 3ページ目：求積表・点番号・立会チェック ================= */
  const pageCalc = async (pp, s, X) => {
    const t = Site.target(s),
      P = t.raw,
      n = P.length,
      d = i => X.data?.(i) || {};
    let tot = 0;
    const rows = P.map(([x, y], i) => {
        const a = P[(i - 1 + n) % n],
          b = P[(i + 1) % n],
          dy = Math.round((b[1] - a[1]) * 1000) / 1000,
          pr = Math.round(x * dy * 1e6) / 1e6;
        tot += pr;
        return { i: i + 1, nm: t.p[i], x, y, L: G.dist([x, y], b), dy, pr };
      }),
      ar = Math.abs(tot) / 2,
      NR = 26,
      spec = [
        { h: '点', w: 11, v: r => [r.i], al: 'c' },
        { h: '点名', w: 24, v: r => r.nm, al: 'c' },
        { h: 'X', w: 28, v: r => r.x.toFixed(3), al: 'r' },
        { h: 'Y', w: 28, v: r => r.y.toFixed(3), al: 'r' },
        { h: '辺長 m', w: 18, v: r => r.L.toFixed(2), al: 'r' },
        { h: 'Yn+1−Yn-1', w: 25, v: r => r.dy.toFixed(3), al: 'r' },
        { h: 'Xn×(Yn+1−Yn-1)', w: 42, v: r => G.fmt(r.pr, 6), al: 'r' }
      ],
      WD = 176;
    pp.page();
    head(pp, s, '申請地の座標求積表・立会チェック表', `${csT(s)}　座標値は図上測量`, X.set);
    pp.text(`座標求積表　${t.n}`, 12, 29, 11.5, { b: 1 });
    const more = n > NR,
      r1 = more ? rows.slice(0, NR) : rows;
    let ye = table(pp, r1, 12, 33.5, 8.4, 9.6, spec, null, 8);
    const foot = (x, y) => {
      [
        ['合計（倍面積）', G.fmt(tot, 6)],
        ['面積（合計÷2）', G.fmt(ar, 6) + ' ㎡'],
        ['面積（小数2位未満切捨て）', G.m2(ar) + ' ㎡']
      ].forEach(([a, b], i) => {
        const Y = y + i * 7.6,
          B = i === 2;
        pp.path(
          [
            [
              [x, Y],
              [x + WD, Y],
              [x + WD, Y + 7.6],
              [x, Y + 7.6]
            ]
          ],
          { f: B ? '#ffe8cc' : '#f5f7fa', s: '#aab4c0', w: 0.4, j: 0 }
        );
        pp.text(a, x + WD - 46, Y + 3.9, 9.6, { b: B, al: 'r' });
        pp.text(b, x + WD - 1.8, Y + 3.9, B ? 11 : 9.6, { b: B, al: 'r' });
      });
      return y + 3 * 7.6;
    };
    if (!more) {
      ye = foot(12, ye);
      pp.text(
        `辺長は次の点までの長さ。最後の行は${s.pn ? t.p[0] : '点1'}に戻る。${s.pn ? `点名は${s.pn.d === -1 ? '右' : '左'}回りに付け直したもの。` : ''}`,
        12,
        ye + 4.6,
        7.5,
        { c: GR }
      );
      const yb = ye + 14.1;
      if (278 - yb > 38) {
        pp.text('現地メモ', 12, yb, 11.5, { b: 1 });
        pp.text('1マス 5mm', 188, yb, 7.5, { c: GR, al: 'r' });
        const y2 = yb + 4.6,
          h = Math.floor((279 - y2) / 5) * 5;
        for (let v = 5; v < 175; v += 5)
          pp.path(
            [
              [
                [12 + v, y2],
                [12 + v, y2 + h]
              ]
            ],
            { s: '#cfd8e3', w: v % 25 ? 0.3 : 0.6 },
            false
          );
        for (let v = 5; v < h; v += 5)
          pp.path(
            [
              [
                [12, y2 + v],
                [187, y2 + v]
              ]
            ],
            { s: '#cfd8e3', w: v % 25 ? 0.3 : 0.6 },
            false
          );
        frame(pp, 12, y2, 175, h, '#8895a3', 0.8);
      }
    } else pp.text(`続きは次のページ（全${n}点）`, 12, ye + 4.6, 8, { c: '#b02a0c' });
    const x1 = 196,
      A = Site.rows(s)
        .filter(r => r.role === 'a')
        .slice(0, 26);
    pp.text(s.pn ? '点名と辺長（辺長の単位：m）' : '点番号と辺長（辺長の単位：m）', x1, 29, 11.5, { b: 1 });
    const sc = zoomfig(pp, s, x1, 33.5, 212, 132, [50, 100, 150, 200, 250, 300, 400, 500, 600, 1000, 1200, 2500, 5000, 10000], true, n > 40 ? 7 : 10);
    pp.text(`縮尺 1/${sc}`, 408, 29, 10, { b: 1, al: 'r' });
    const y0 = 177;
    pp.text('立会チェック表', x1, y0 - 4.6, 11.5, { b: 1 });
    const rh = Math.min(9.4, 106 / (A.length + 1)),
      y2 = table(
        pp,
        A,
        x1,
        y0,
        rh,
        Math.min(10.5, rh * 1.35),
        [
          { h: '番号', w: 13, v: r => r.no, al: 'c' },
          { h: '地番', w: 27, v: r => r.l.n, al: 'l' },
          { h: '所有者', w: 52, v: r => d(r.l.i).owner, al: 'l' },
          { h: '接する長さ', w: 27, v: r => Site.touch(s, r.l).t, al: 'r' },
          { h: '立会日', w: 24, v: r => (d(r.l.i).date || '').slice(5).replace('-', '/') + (d(r.l.i).time ? ' ' + d(r.l.i).time : ''), al: 'c' },
          { h: '確認', w: 15, v: r => ({ done: '済', na: '不要', set: '予定', req: '依頼中' })[d(r.l.i).tachi] || '□', al: 'c' },
          { h: 'メモ', w: 54, v: r => d(r.l.i).memo, al: 'l' }
        ],
        null,
        8.6
      );
    const rest = t.per - A.reduce((q, r) => q + Site.touch(s, r.l).m, 0);
    if (rest > 0.05 && y2 < 278) pp.text(`※ 残りの${rest.toFixed(2)}mは、同じ図面に隣の筆がない部分。`, x1, y2 + 4.2, 8, { c: '#b02a0c' });
    pp.text(
      '面積・辺長は、図上測量の座標から計算した値で、登記簿の地積や実測値ではない。　出典：登記所備付地図データ（法務省）を加工して作成',
      12,
      286,
      7.2,
      { c: GR }
    );
    if (more)
      for (let g = NR; g < n; g += NR * 2) {
        pp.page();
        head(pp, s, '申請地の座標求積表（続き）', csT(s), X.set);
        let e = 0,
          x = 12;
        for (let b = 0; b < 2; b++) {
          const q = rows.slice(g + b * NR, g + (b + 1) * NR);
          if (!q.length) break;
          x = 12 + b * 200;
          e = table(pp, q, x, 33.5, 8.4, 9.6, spec, null, 8);
        }
        if (g + NR * 2 >= n) foot(x, e);
      }
  };
  /* ================= 4ページ目：周辺の筆の面積表 ================= */
  const pageList = async (pp, s, X) => {
    const rows = Site.rows(s),
      A = [...rows.filter(r => r.role !== 'o').slice(ADJN), ...rows.filter(r => r.role === 'o')],
      nr = 28,
      per = nr * 4;
    for (let p = 0; p < A.length; p += per) {
      pp.page();
      head(pp, s, '面積表（周辺の筆）', csT(s), X.set);
      const Q = A.slice(p, p + per);
      for (let g = 0; g < Q.length; g += nr)
        table(
          pp,
          Q.slice(g, g + nr),
          12 + (g / nr) * 100,
          26,
          8.7,
          12,
          [
            { h: '番号', w: 15, v: r => r.no, al: 'c' },
            { h: '地番', w: 38, v: r => r.l.n, al: 'l' },
            { h: '面積', w: 35, v: r => G.m2(r.l.area) + ' ㎡', al: 'r' }
          ],
          r => (r.role === 'a' ? '#eaf3fc' : null)
        );
      if (/^u?M$/.test(s.id) && s.notes[0]) pp.text('※ ' + s.notes[0], 212, 283.5, 7.8, { c: '#b02a0c' });
      if (/^u?S$/.test(s.id)) pp.text('※ 公図は実際より大きめに描かれているようなので、面積は目安。', 212, 283.5, 7.8, { c: '#b02a0c' });
      pp.text(
        '面積は、図上測量の座標から計算した値（小数2位未満切捨て）で、登記簿の地積ではない。図の枠外に続く筆も、筆全体の面積。',
        12,
        283.5,
        7.5,
        { c: GR }
      );
      pp.text('出典：登記所備付地図データ（法務省）を加工して作成', 12, 288, 7.5, { c: GR });
    }
  };
  Pdf.PAGES = {
    map: ['隣接図（地図重ね）', pageMap],
    photo: ['航空写真・案内図・昔と今', pagePhoto],
    calc: ['求積表・立会チェック表', pageCalc],
    list: ['周辺の筆の面積表', pageList]
  };
  Pdf.can = (s, k) => k !== 'photo' || ((!!s.img || Pdf.live) && !!Site.ll(s, [0, 0]));

  /* ================= 組み立て ================= */
  const script = src =>
    new Promise((ok, ng) => {
      if (document.querySelector(`script[data-s="${src}"]`)) return ok();
      const e = document.createElement('script');
      e.src = src;
      e.dataset.s = src;
      e.onload = ok;
      e.onerror = () => ng(new Error(src + ' を読み込めない'));
      document.head.append(e);
    });
  let fontB = null;
  Pdf.load = async prog => {
    await script('lib/pdf-lib.min.js');
    await script('lib/fontkit.umd.min.js');
    await script('lib/qrcode.js');
    if (!fontB) {
      let k = 0;
      fontB = await Promise.all(
        ['Regular', 'Bold'].map(async w => {
          const r = await fetch(`fonts/BIZUDPGothic-${w}.ttf`);
          if (!r.ok) throw new Error('文字のデータを読み込めない');
          const b = await r.arrayBuffer();
          prog?.(++k);
          return b;
        })
      );
    }
  };
  /** jobs=[{s, data, over}], pages=['map',…] → Uint8Array */
  /** 紙面を描く関数 draw(pp) から、PDFを作る */
  Pdf.doc = async (title, draw, prog) => {
    prog?.('文字のデータを読み込み中');
    await Pdf.load();
    const doc = await PDFLib.PDFDocument.create();
    doc.registerFontkit(fontkit);
    const F = [await doc.embedFont(fontB[0], { subset: true }), await doc.embedFont(fontB[1], { subset: true })],
      pp = new PdfPainter(doc, F);
    doc.setTitle(title);
    doc.setProducer('筆マップ');
    doc.setCreator('筆マップ');
    await draw(pp);
    pp.flush();
    return { bytes: await doc.save(), bad: [...pp.bad], pages: doc.getPageCount() };
  };
  Pdf.make = async (jobs, pages, { set, ortho, prog } = {}) => {
    const miss = [],
      total = jobs.length * pages.length;
    let k = 0;
    const r = await Pdf.doc(
      jobs.length > 1 ? '面積付き隣接図' : jobs[0].s.title + ' 隣接図',
      async pp => {
        if (Pdf.prep) {
          prog?.('地図を読み込み中');
          for (const j of jobs) await Pdf.prep(j.s);
        }
        for (const j of jobs)
          for (const p of pages) {
            prog?.(`${++k} / ${total} ページ目を作成中`);
            await new Promise(r => setTimeout(r));
            if (!Pdf.can(j.s, p)) continue;
            const m = await Pdf.PAGES[p][1](pp, j.s, { data: j.data, over: j.over, set, ortho: (id, V, px) => ortho(j.s, id, V, px) });
            if (m?.length) miss.push(...m);
          }
      },
      prog
    );
    return { ...r, miss };
  };
  /** ほかのファイル（お願い文など）でも使う部品 */
  Pdf.kit = {
    INK,
    NAVY,
    OR,
    ORF,
    BL,
    BLF,
    GR,
    PT,
    view,
    vis,
    basemap,
    lotFills,
    labels,
    lots,
    roadNames,
    head,
    north,
    scalebar,
    frame,
    table,
    qr,
    chip,
    rr,
    SRC,
    POS,
    hasMap,
    script
  };
  Pdf.preview = async (ctxOf, j, page, { set, ortho } = {}) => {
    await script('lib/qrcode.js');
    await Pdf.prep?.(j.s);
    const pp = new CanvasPainter(ctxOf);
    await Pdf.PAGES[page][1](pp, j.s, { data: j.data, over: j.over, set, ortho: (id, V, px) => ortho(j.s, id, V, px) });
  };
})();
