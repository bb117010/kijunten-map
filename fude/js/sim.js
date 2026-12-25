/* おまけ：土地の値段と、家が何軒建つかの目安。
   ふだんは出さない。「出力」のいちばん下のチェックを入れたときだけ、「試算」のタブが出る。
   ここで作った線や数字は「試算」のタブの中だけに出て、PDFやSIMAには入らない */
const Sim = {};
(() => {
  /* ---------- 図形（申請地の向きに合わせた [u,v]。v は道から奥へ） ---------- */
  /** 多角形を n・p <= c の側だけ残して切る */
  const cut = (P, nx, ny, c) => {
    const o = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        da = a[0] * nx + a[1] * ny - c,
        db = b[0] * nx + b[1] * ny - c;
      if (da <= 0) o.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const t = da / (da - db);
        o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return o;
  };
  const BIG = 1e6,
    box = (P, u0, u1, v0, v1) => {
      let q = P;
      if (u0 > -BIG) q = cut(q, -1, 0, -u0);
      if (u1 < BIG) q = cut(q, 1, 0, u1);
      if (v0 > -BIG) q = cut(q, 0, -1, -v0);
      if (v1 < BIG) q = cut(q, 0, 1, v1);
      return q;
    },
    ar = P => (P.length < 3 ? 0 : Math.abs(G.sarea(P)));
  const bis = (f, a, b, n = 34) => {
    while (n--) {
      const m = (a + b) / 2;
      if (f(m)) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  /** 直線 (軸=c) が多角形の中を通る所 */
  const seg = (P, ax, c, lo = -BIG, hi = BIG) => {
    const X = [],
      o = 1 - ax;
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length];
      if (a[ax] > c !== b[ax] > c) X.push(a[o] + ((b[o] - a[o]) * (c - a[ax])) / (b[ax] - a[ax]));
    }
    X.sort((p, q) => p - q);
    const r = [];
    for (let i = 0; i + 1 < X.length; i += 2) {
      const p = Math.max(lo, X[i]),
        q = Math.min(hi, X[i + 1]);
      if (q - p > 0.05) r.push([p, q]);
    }
    return r;
  };
  const line = (P, ax, c, lo, hi) =>
      seg(P, ax, c, lo, hi).map(([p, q]) =>
        ax
          ? [
              [p, c],
              [q, c]
            ]
          : [
              [c, p],
              [c, q]
            ]
      ),
    len = L => L.reduce((s, [p, q]) => s + q - p, 0);

  /* ---------- 道に接している側 ---------- */
  const WAY = ['東', '北東', '北', '北西', '西', '南西', '南', '南東'];
  /** 申請地の4つの側。道に接しているか・道幅は、筆の種類と、地図の道路の線から見当をつける */
  Sim.sides = s => {
    const t = Site.target(s),
      key = [s.id, s.ver, t.i, LIVE && typeof VT !== 'undefined' ? [...VT.m.values()].filter(e => e.st === 'ok').length : 0].join();
    if (Sim._s?.key === key) return Sim._s.v;
    const R0 = t.ring,
      sg = G.sarea(R0) > 0 ? -1 : 1,
      E = [];
    let sx = 0,
      sy = 0;
    R0.forEach((a, i) => {
      const b = R0[(i + 1) % R0.length],
        L = G.dist(a, b);
      if (L < 0.01) return;
      const f = Math.atan2(b[1] - a[1], b[0] - a[0]);
      sx += L * Math.cos(4 * f);
      sy += L * Math.sin(4 * f);
      E.push({ a, b, L, n: f + (sg * Math.PI) / 2 });
    });
    const th = Math.atan2(sy, sx) / 4,
      S4 = [0, 1, 2, 3].map(k => {
        const an = th + (k * Math.PI) / 2;
        return { an, n: WAY[((Math.round((an * 4) / Math.PI) % 8) + 8) % 8], E: [], L: 0, hit: 0, ws: [] };
      }),
      roads = s.list.filter(l => l.k === 'road' || D(l.i).chimoku === '公衆用道路'),
      inR = p => roads.some(l => p[0] >= l.bb[0] && p[0] <= l.bb[2] && p[1] >= l.bb[1] && p[1] <= l.bb[3] && G.inPoly(p, l.ring, l.holes));
    const c0 = G.centroid(R0),
      E0 = rdEdges(s, c0, Math.max(...R0.map(p => G.dist(p, c0))) + 30);
    for (const e of E) {
      const d = S4[((Math.round((e.n - th) / (Math.PI / 2)) % 4) + 4) % 4],
        n = Math.max(1, Math.round(e.L / 2.5));
      let h1 = 0;
      e.w = [];
      for (let j = 0; j < n; j++) {
        const f = (j + 0.5) / n,
          at = k => [e.a[0] + (e.b[0] - e.a[0]) * f + Math.cos(e.n) * k, e.a[1] + (e.b[1] - e.a[1]) * f + Math.sin(e.n) * k];
        let ok = [0.5, 1.6, 3].some(k => inR(at(k)));
        if (j === n >> 1 || !ok)
          for (const k of [1.2, 2.6, 4.2]) {
            const q = at(k),
              g = roadAt(s, q, E0);
            if (g.w && g.w >= 1.8 && g.w <= (inR(q) ? 30 : 14) && G.dist(g.q, at(0)) <= g.w / 2 + 4) {
              ok = true;
              e.w.push(g.w);
              break;
            }
          }
        if (ok) h1++;
      }
      e.hit = h1 / n;
      d.E.push(e);
      d.L += e.L;
      d.hit += e.L * e.hit;
      if (e.hit > 0.3) d.ws.push(...e.w);
    }
    for (const d of S4) {
      d.auto = d.hit >= Math.max(2, d.L * 0.3);
      d.ws.sort((a, b) => a - b);
      d.w0 = d.ws.length ? Math.round(d.ws[d.ws.length >> 1] * 10) / 10 : null;
    }
    Sim._s = { key, v: S4 };
    return S4;
  };

  /* ---------- 条件 ---------- */
  Sim.DEF = { b: 'k', kp: 60, yo: 200, zo: 'j', lot: 150, h: 55 };
  const PW = 2.5,
    RW = 4,
    CL = 0.5; // 旗竿の通路の幅、中に通す道の幅、建物と境界のあき（m）
  const num = v => {
    const n = parseFloat(G.z2h(v ?? '').replace(/,/g, ''));
    return n > 0 ? n : null;
  };
  Sim.num = num;
  /** この現場で使える面積（実測 → 登記 → 図面 の順に、入っているもの） */
  Sim.areas = s => {
    const t = Site.target(s),
      d = D(t.i),
      A2 = G.floor2(t.area),
      m = G.area(t.ring),
      o = [];
    if (num(d.jis)) o.push(['j', '実測', num(d.jis)]);
    if (num(d.toki)) o.push(['t', '登記', num(d.toki)]);
    o.push(['z', '図面', A2]);
    if (s.fit === 'estimated' && Math.abs(1 - m / t.area) > 0.05) o.push(['m', '地図に合わせた推定', G.floor2(m)]);
    return o;
  };
  Sim.opt = (s, r) => {
    const A0 = Sim.areas(s),
      a = A0.find(e => e[0] === r.ar) || A0[0],
      S4 = Sim.sides(s).map(d => {
        const q = r.rd?.[d.n] || {};
        return { ...d, on: q.on ?? d.auto, w: num(q.w) ?? (q.w === '' ? null : d.w0) };
      });
    return { ...Sim.DEF, ...r, ar: a[0], arN: a[1], area: a[2], A0, S4 };
  };
  /** 容積率。前の道が12m未満なら、道幅でも上限が決まる（建築基準法52条2項） */
  Sim.yo = (o, w) => (w && w < 12 ? Math.min(o.yo, Math.round(w * (o.zo === 'j' ? 40 : 60))) : o.yo);

  /* ---------- 割り方 ---------- */
  /** 区画の中に、広さ H の四角い家が入るか。入れば [u0,v0,u1,v1] */
  const house = (P, H) => {
    if (ar(P) < H) return null;
    const b = G.bbox(P),
      c0 = G.centroid(P),
      C = [c0];
    for (const i of [0.5, 0.35, 0.65, 0.2, 0.8])
      for (const j of [0.5, 0.35, 0.65, 0.2, 0.8]) C.push([b[0] + (b[2] - b[0]) * i, b[1] + (b[3] - b[1]) * j]);
    for (const r of [1, 1.25, 0.8, 1.55, 0.645, 2, 0.5]) {
      const w = Math.sqrt(H * r),
        d = H / w,
        W = w + CL * 2,
        Z = d + CL * 2;
      if (W > b[2] - b[0] + 0.01 || Z > b[3] - b[1] + 0.01) continue;
      for (const [x, y] of C) {
        const u0 = Math.max(b[0], Math.min(b[2] - W, x - W / 2)),
          v0 = Math.max(b[1], Math.min(b[3] - Z, y - Z / 2));
        if (ar(box(P, u0, u0 + W, v0, v0 + Z)) >= W * Z - 0.02) return [u0 + CL, v0 + CL, u0 + CL + w, v0 + CL + d];
      }
    }
    return null;
  };
  /** 面積が等しくなるように、軸に沿って n 個に切る場所 */
  const even = (P, ax, n) => {
    const b = G.bbox(P),
      A1 = ar(P),
      nx = ax ? 0 : 1,
      ny = ax ? 1 : 0;
    return Array.from({ length: n - 1 }, (_, i) => bis(m => ar(cut(P, nx, ny, m)) < (A1 * (i + 1)) / n, b[ax], b[ax + 2]));
  };
  const slice = (P, ax, X) => {
    const e = [-BIG, ...X, BIG];
    return e.slice(1).map((q, i) => (ax ? box(P, -BIG, BIG, e[i], q) : box(P, e[i], q, -BIG, BIG)));
  };
  /** 1つの側を前にして、いちばん多く取れる割り方を3通りさがす */
  const search = (Q, F, o, d) => {
    const Amin = Math.max(o.lot, o.h / (o.kp / 100)) * 0.999,
      A1 = ar(Q),
      N = Math.max((A1 * o.kp) / 100 >= o.h ? 1 : 0, Math.min(40, Math.floor(A1 / Amin))),
      b = G.bbox(Q),
      out = [],
      fr = (a, c) => F.reduce((s, [p, q]) => s + Math.max(0, Math.min(c, q) - Math.max(a, p)), 0),
      one = (P, pcs) => {
        const h1 = house(P, o.h);
        return h1 && { P: pcs || [P], a: (pcs || [P]).reduce((s, p) => s + ar(p), 0), h: h1 };
      };
    // そのまま、道に直角に割る
    for (let n = N; n >= 1; n--) {
      const X = even(Q, 0, n),
        e = [b[0], ...X, b[2]];
      if (e.slice(1).some((q, i) => fr(e[i], q) < 2)) continue;
      const L = slice(Q, 0, X).map(p => one(p));
      if (L.every(Boolean)) {
        out.push({ k: 'row', n, L, X: X.flatMap(x => line(Q, 0, x)), R: [], d });
        break;
      }
    }
    // 奥に、通路つきの区画（旗竿）を1つか2つ
    flag: for (let n = N; n >= 2; n--)
      for (const B of [1, 2])
        for (const side of B === 2 ? ['b'] : ['l', 'r']) {
          const m = n - B,
            a1 = A1 / n;
          if (m < 1) continue;
          const lf = side !== 'r',
            rt = side !== 'l';
          let ul = -BIG,
            ur = BIG,
            v1 = b[1];
          const ends = v => {
              const S = seg(Q, 1, v);
              return S.length ? [S[0][0], S[S.length - 1][1]] : null;
            },
            pass = v => {
              let l = b[0],
                r = b[2];
              for (let y = b[1] + 0.3; y < v; y += 0.8) {
                const e = ends(y);
                if (e) {
                  l = Math.max(l, e[0]);
                  r = Math.min(r, e[1]);
                }
              }
              return [l + PW, r - PW];
            },
            back = v => {
              const [l, r] = pass(v);
              let z = ar(box(Q, -BIG, BIG, v, BIG));
              if (lf) z += ar(box(Q, -BIG, l, -BIG, v));
              if (rt) z += ar(box(Q, r, BIG, -BIG, v));
              return z;
            };
          v1 = bis(v => back(v) > a1 * B, b[1], b[3]);
          const [l, r] = pass(v1);
          if (lf) ul = l;
          if (rt) ur = r;
          if (ur - ul < 4 || (lf && fr(b[0], ul) < 2) || (rt && fr(ur, b[2]) < 2)) continue;
          const front = box(Q, ul, ur, -BIG, v1),
            bk = box(Q, -BIG, BIG, v1, BIG),
            X = even(front, 0, m),
            e = [ul > -BIG ? ul : b[0], ...X, ur < BIG ? ur : b[2]];
          if (e.slice(1).some((q, i) => fr(e[i], q) < 2)) continue;
          const L = slice(front, 0, X).map(p => one(p));
          if (!L.every(Boolean)) continue;
          const pl = lf && box(Q, -BIG, ul, -BIG, v1),
            pr = rt && box(Q, ur, BIG, -BIG, v1);
          let mid = null,
            bl = [bk];
          if (B === 2) {
            mid = bis(x => ar(cut(bk, 1, 0, x)) + ar(pl) < a1, b[0], b[2]);
            bl = slice(bk, 0, [mid]);
          }
          const K = bl.map((p, i) => one(p, [p, B === 2 ? (i ? pr : pl) : pl || pr]));
          if (!K.every(Boolean)) continue;
          const lines = [...X.flatMap(x => line(Q, 0, x, -BIG, v1)), ...line(Q, 1, v1, lf ? ul : -BIG, rt ? ur : BIG)];
          if (lf) lines.push(...line(Q, 0, ul, -BIG, v1));
          if (rt) lines.push(...line(Q, 0, ur, -BIG, v1));
          if (mid !== null) lines.push(...line(Q, 0, mid, v1, BIG));
          out.push({ k: 'flag', n, L: [...L, ...K], X: lines, R: [], d });
          break flag;
        }
    // 中に道を1本通して、両側（または片側）に並べる
    const W = b[2] - b[0];
    road: for (let n = N; n >= 2; n--)
      for (const [nl, nr] of n > 2 || W > 24
        ? [
            [n >> 1, n - (n >> 1)],
            [n - (n >> 1), n >> 1],
            [0, n],
            [n, 0]
          ]
        : [
            [0, n],
            [n, 0]
          ]) {
        const al = x => ar(cut(Q, 1, 0, x - RW / 2)),
          rr = x => ar(cut(Q, -1, 0, -(x + RW / 2))),
          c = !nl ? b[0] + RW / 2 : !nr ? b[2] - RW / 2 : bis(x => al(x) / nl < rr(x) / nr, b[0] + RW / 2, b[2] - RW / 2);
        if (fr(c - RW / 2, c + RW / 2) < RW * 0.85) continue;
        if ((nl && al(c) / nl < Amin) || (nr && rr(c) / nr < Amin)) continue;
        const road = box(Q, c - RW / 2, c + RW / 2, -BIG, BIG),
          L = [],
          X = [];
        let ok = true;
        for (const [m, P, x] of [
          [nl, cut(Q, 1, 0, c - RW / 2), c - RW / 2],
          [nr, cut(Q, -1, 0, -(c + RW / 2)), c + RW / 2]
        ]) {
          if (!m) continue;
          const Y = even(P, 1, m),
            e = [-BIG, ...Y, BIG];
          if (e.slice(1).some((q, i) => len(seg(Q, 0, x + (x < c ? -0.02 : 0.02), e[i], q)) < 2)) {
            ok = false;
            break;
          }
          const q = slice(P, 1, Y).map(p => one(p));
          if (!q.every(Boolean)) {
            ok = false;
            break;
          }
          L.push(...q);
          X.push(...Y.flatMap(y => line(P, 1, y)), ...line(Q, 0, x));
        }
        if (!ok) continue;
        out.push({ k: 'road', n, L, X, R: [road], len: len(seg(Q, 0, c)), d });
        break road;
      }
    return out;
  };
  const NAME = { row: 'そのまま割る', flag: '奥に旗竿の区画', road: '中に道を通す' },
    RANK = { row: 0, flag: 1, road: 2 };
  /** 条件から、割り方をぜんぶ出す。図形は地図の座標（m）に戻してある */
  Sim.run = (s, o) => {
    const t = Site.target(s),
      key = JSON.stringify([s.id, s.ver, t.i, o.area, o.kp, o.lot, o.h, o.S4.map(d => [d.on, d.w])]);
    if (Sim._r?.key === key) return Sim._r.v;
    const c = G.centroid(t.ring),
      f = Math.sqrt(o.area / G.area(t.ring));
    let P = t.ring.map(p => [(p[0] - c[0]) * f, (p[1] - c[1]) * f]);
    const on = o.S4.filter(d => d.on),
      sb = [],
      v = { plans: [], sb: 0, sbP: [] };
    Sim._r = { key, v };
    const frame = d => {
        const n = [-Math.cos(d.an), -Math.sin(d.an)],
          u = [n[1], -n[0]];
        return { to: p => [p[0] * u[0] + p[1] * u[1], p[0] * n[0] + p[1] * n[1]], bk: q => [q[0] * u[0] + q[1] * n[0], q[0] * u[1] + q[1] * n[1]] };
      },
      loc = p => [(p[0] - c[0]) * f, (p[1] - c[1]) * f],
      out = q => [q[0] / f + c[0], q[1] / f + c[1]];
    /** その側の、道に面した辺（[u,v] の座標で） */
    const front = (d, F) => {
      let E = d.E.filter(e => e.hit > 0.3);
      if (!E.length) {
        const V = d.E.map(e => (F.to(loc(e.a))[1] + F.to(loc(e.b))[1]) / 2),
          m = Math.min(...V);
        E = d.E.filter((e, i) => V[i] < m + 2.5);
      }
      return E.map(e => [F.to(loc(e.a)), F.to(loc(e.b))]);
    };
    // 前の道が4m未満なら、道の真ん中から2mまで下がる（建築基準法42条2項の道とみなす）
    for (const d of on)
      if (d.w && d.w < 4) {
        const F = frame(d),
          E = front(d, F);
        if (!E.length) continue;
        let sw = 0,
          su = 0,
          sv = 0,
          uu = 0,
          uv = 0;
        for (const [a, b] of E) {
          const w = G.dist(a, b) / 2;
          for (const p of [a, b]) {
            sw += w;
            su += w * p[0];
            sv += w * p[1];
            uu += w * p[0] * p[0];
            uv += w * p[0] * p[1];
          }
        }
        const q = sw * uu - su * su,
          k = Math.abs(q) > 1e-6 ? Math.max(-0.6, Math.min(0.6, (sw * uv - su * sv) / q)) : 0,
          b0 = (sv - k * su) / sw + (4 - d.w) / 2,
          Q = P.map(F.to),
          a0 = ar(Q),
          N = cut(Q, k, -1, -b0),
          X = cut(Q, -k, 1, b0);
        v.sb += a0 - ar(N);
        v.sbP.push(X.map(e => out(F.bk(e))));
        P = N.map(F.bk);
        sb.push(d.n);
      }
    v.sbN = sb;
    v.net = ar(P);
    if (!on.length || v.net < 1) return v;
    if (v.net / Math.max(o.lot, o.h / (o.kp / 100)) > 40.99) {
      v.big = Math.floor((v.net * 0.75) / Math.max(o.lot, o.h / (o.kp / 100)));
      return v;
    }
    const best = {};
    for (const d of on) {
      const F = frame(d),
        Q = P.map(F.to),
        fr = front(d, F).map(([a, b]) => [Math.min(a[0], b[0]), Math.max(a[0], b[0])]),
        W = fr.reduce((q, e) => q + e[1] - e[0], 0);
      for (const p of search(Q, fr, o, d)) {
        const z = best[p.k];
        if (z && (z.n > p.n || (z.n === p.n && (z.d.w || 0) * 10 + z.W / 100 >= (d.w || 0) * 10 + W / 100))) continue;
        const g = q => out(F.bk(q));
        best[p.k] = {
          ...p,
          W,
          nm: NAME[p.k],
          L: p.L.map(l => ({
            a: l.a,
            P: l.P.map(r => r.map(g)),
            h: [
              [l.h[0], l.h[1]],
              [l.h[2], l.h[1]],
              [l.h[2], l.h[3]],
              [l.h[0], l.h[3]]
            ].map(g)
          })),
          X: p.X.map(e => e.map(g)),
          R: p.R.map(r => r.map(g)),
          rA: p.R.reduce((q, r) => q + ar(r), 0)
        };
      }
    }
    // 手間のかかる割り方は、かんたんな割り方より多く取れるときだけ出す
    const n0 = best.row?.n || 0,
      n1 = Math.max(n0, best.flag?.n || 0);
    if (best.flag && best.flag.n <= n0) delete best.flag;
    if (best.road && best.road.n <= n1) delete best.road;
    v.plans = Object.values(best).sort((a, b) => b.n - a.n || RANK[a.k] - RANK[b.k]);
    return v;
  };

  /* ---------- 地図に、割り方をうすく重ねる ---------- */
  Sim.draw = (m, c) => {
    const p = m.sim;
    if (!p) return;
    const dk = m.P === PAL.dark,
      G1 = dk ? '#6fd39b' : '#14693c',
      ph = m.base !== 'map' && m.base !== 'none',
      k = 1 / m.v.s,
      poly = r => {
        c.beginPath();
        r.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q)));
        c.closePath();
      };
    m.world(c);
    c.lineJoin = c.lineCap = 'round';
    for (const r of p.sbP) {
      poly(r);
      c.fillStyle = 'rgba(200,50,60,.38)';
      c.fill();
    }
    if (p.L) {
      p.L.forEach((l, i) => {
        for (const r of l.P) {
          poly(r);
          if (!ph) {
            c.fillStyle = dk ? 'rgba(19,27,35,.8)' : 'rgba(251,250,245,.86)';
            c.fill();
          }
          c.fillStyle = ph ? `rgba(120,230,160,${i % 2 ? 0.2 : 0.34})` : i % 2 ? 'rgba(60,170,105,.20)' : 'rgba(60,170,105,.36)';
          c.fill();
        }
      });
      for (const r of p.R) {
        poly(r);
        c.fillStyle = dk ? 'rgba(150,160,170,.75)' : 'rgba(226,229,233,.95)';
        c.fill();
      }
      for (const l of p.L) {
        poly(l.h);
        c.fillStyle = dk ? 'rgba(233,238,243,.88)' : 'rgba(255,255,255,.93)';
        c.fill();
        c.strokeStyle = G1;
        c.lineWidth = 1.3 * k;
        c.stroke();
        const [a, b, d, e] = l.h,
          W = G.dist(a, b) >= G.dist(b, d),
          q = (x, y) => [(x[0] + y[0]) / 2, (x[1] + y[1]) / 2];
        c.beginPath();
        c.moveTo(...(W ? q(a, e) : q(a, b)));
        c.lineTo(...(W ? q(b, d) : q(d, e)));
        c.lineWidth = 0.8 * k;
        c.stroke();
      }
      for (const [w, col] of [
        [4.6, ph ? 'rgba(8,16,24,.6)' : m.P.halo],
        [2.4, ph ? '#8ff0b8' : G1]
      ]) {
        c.strokeStyle = col;
        c.lineWidth = w * k;
        c.beginPath();
        for (const e of p.X) {
          c.moveTo(...e[0]);
          c.lineTo(...e[1]);
        }
        c.stroke();
      }
    }
    m.px(c);
    if (p.L && m.v.s > 1.6)
      p.L.forEach((l, i) => {
        const q = m.toPx([(l.h[0][0] + l.h[2][0]) / 2, (l.h[0][1] + l.h[2][1]) / 2]),
          z = m.v.s > 5.6;
        m.text(c, String(i + 1), q[0], q[1] - (z ? 8 : 0), z ? 17 : 13, dk ? '#0b3c22' : '#0f5a32', 'rgba(255,255,255,.9)', true);
        if (z) m.text(c, `${Math.floor(l.a)}㎡`, q[0], q[1] + 9, 12, '#1d2733', 'rgba(255,255,255,.9)', false);
      });
  };
})();

/* ================= 「試算」のタブ ================= */
const simOn = () => !!Store.pref('sim');
const simTab = () => {
  $('#t-sim').hidden = !simOn();
  if (!simOn() && A.tab === 'sim') tab('out');
};
/** 「出力」のいちばん下と、使い方の窓に出すチェック */
const simChk = () =>
  h(
    'label',
    { class: 'chk' },
    h('input', {
      type: 'checkbox',
      class: 'simchk',
      checked: simOn(),
      onchange: e => {
        const v = e.target.checked;
        Store.pref('sim', v);
        if ($('#dlg').open) $('#dlg').close();
        simTab();
        if (v && A.site) {
          tab('sim');
          if (phone.matches && A.ph === 'peek') sheet('half');
        }
        toast(v ? '「試算」のタブを出した' : '「試算」のタブをしまった');
      }
    }),
    '土地の値段と、家が何軒建つかの目安を出す'
  );
/** 金額。上の3けたまで */
const yen = v => {
  if (!(v > 0)) return '—';
  const m = v / 1e4,
    k = Math.max(0, Math.floor(Math.log10(m)) - 2),
    r = Math.round(m / 10 ** k) * 10 ** k;
  if (m < 1) return `約${G.fmt(Math.round(v / 100) * 100, 0)}円`;
  const o = Math.floor(r / 1e4),
    z = r % 1e4;
  return `約${o ? `${G.fmt(o, 0)}億` : ''}${z || !o ? `${G.fmt(z, 0)}万` : ''}円`;
};
const simSet = p => {
  const r = { ...(A.site.sim || {}), ...p };
  A.site.sim = r;
  saveSite({ sim: r });
  setTimeout(() => {
    if (A.tab !== 'sim') return;
    const id = document.activeElement?.id;
    render();
    if (id) {
      const e = document.getElementById(id);
      e?.focus({ preventScroll: true });
      if (e?.matches('input:not([type=checkbox])')) e.select();
    }
  }); // 次の欄に移ってから描き直す
};
PANEL.sim = s => {
  if (LIVE && s.geo && s.zone && VT.on && Sim._n !== s.id) {
    Sim._n = s.id;
    VT.need(s, 90).then(
      () => {
        if (A.tab === 'sim' && A.site === s) render();
      },
      () => {}
    );
  } // 道の線を読んでから、もう一度
  const r = s.sim || {},
    o = Sim.opt(s, r),
    t = Site.target(s),
    R_ = Sim.run(s, o),
    P = R_.plans.find(p => p.k === r.plan) || R_.plans[0],
    wm = Math.max(0, ...o.S4.filter(d => d.on && d.w).map(d => d.w)),
    dis = !A.ready;
  map.sim = r.hide ? null : { ...(P || {}), sbP: R_.sbP };
  const fk = { k: 1, r: 0.8, f: 0.7 }[o.b] || 1,
    un = Sim.num(o.t) / fk || 0,
    TB = 400 / 121,
    inp = (id, v, f, x = {}) =>
      h('input', { id, value: v ?? '', inputmode: 'decimal', autocomplete: 'off', disabled: dis, onchange: e => f(e.target.value), ...x }),
    pick1 = (k, L, lab) =>
      h(
        'div',
        { class: 'segs', role: 'group', 'aria-label': lab },
        L.map(([v, n]) => h('button', { 'aria-pressed': String(o[k] === v), disabled: dis, onclick: () => simSet({ [k]: v }) }, n))
      ),
    lim = (k, lo, hi) => v => {
      const n = Sim.num(v);
      simSet({ [k]: n ? Math.max(lo, Math.min(hi, n)) : undefined });
    };
  const side = d => {
    const put = q => simSet({ rd: { ...(r.rd || {}), [d.n]: { ...(r.rd?.[d.n] || {}), ...q } } });
    return h(
      'div',
      { class: 'sd' },
      h('button', { class: 'btn sm', 'aria-pressed': String(d.on), disabled: dis, onclick: () => put({ on: !d.on }) }, d.n + '側'),
      d.on
        ? h(
            'label',
            { class: 'f' },
            '道幅 m',
            inp('sm-w-' + d.n, d.w, v => put({ w: Sim.num(v) ? String(Sim.num(v)) : '' }), { placeholder: '不明' })
          )
        : h('span', { class: 'note' }, '道なし')
    );
  };
  const each = P && P.L.reduce((q, l) => q + l.a, 0) / P.L.length,
    yo = P && Sim.yo(o, P.k === 'road' ? 4 : wm || null);
  return [
    h(
      'div',
      { class: 'lead' },
      h('h2', {}, '試算'),
      h('p', { class: 'm2' }, G.fmt(o.area), h('small', {}, ' ㎡')),
      h('p', {}, `${t.n} の目安`),
      h('p', {}, `${o.arN}・${G.tsubo(o.area)} 坪`)
    ),
    h('p', { class: 'note' }, '大ざっぱな目安。査定や建築確認の代わりにはならない。ここで作った線は、PDFやSIMAには入らない。'),
    lock(),
    o.A0.length > 1
      ? h(
          'label',
          { class: 'f' },
          '使う面積',
          h(
            'select',
            { id: 'sm-ar', disabled: dis, onchange: e => simSet({ ar: e.target.value }) },
            o.A0.map(([k, n, v]) => h('option', { value: k, selected: k === o.ar }, `${n} ${G.fmt(v)}㎡`))
          )
        )
      : null,
    o.A0.length > 1 && !['t', 'j'].includes(o.ar)
      ? h('p', { class: 'note' }, '図面と地図で、面積がちがう。「筆」で登記地積か実測を入れると、そっちを使う。')
      : null,
    h('h3', {}, '土地の値段'),
    h(
      'div',
      { class: 'grid2' },
      h(
        'label',
        { class: 'f' },
        '単価（円/㎡）',
        inp('sm-t', o.t ? G.fmt(+o.t, 0) : '', v => simSet({ t: Sim.num(v) || undefined }), { placeholder: '例：85,000' })
      ),
      h(
        'label',
        { class: 'f' },
        '単価（万円/坪）',
        inp(
          'sm-tb',
          o.t ? G.fmt((o.t * TB) / 1e4, 1) : '',
          v => {
            const n = Sim.num(v);
            simSet({ t: n ? Math.round((n * 1e4) / TB) : undefined });
          },
          { placeholder: '例：28' }
        )
      )
    ),
    h(
      'label',
      { class: 'f' },
      'この単価は何の数字か',
      h(
        'select',
        { id: 'sm-b', disabled: dis, onchange: e => simSet({ b: e.target.value }) },
        [
          ['k', '公示地価・近くで売れた値段（そのまま使う）'],
          ['r', '相続税の路線価（÷0.8で直す）'],
          ['f', '固定資産税の評価額・路線価（÷0.7で直す）']
        ].map(([v, n]) => h('option', { value: v, selected: o.b === v }, n))
      )
    ),
    un
      ? h(
          'div',
          { class: 'res' },
          h('b', {}, yen(un * o.area)),
          h('span', {}, `${G.fmt(un, 0)}円/㎡ × ${G.fmt(o.area)}㎡${fk < 1 ? `（公示地価なみに直した単価）` : ''}`)
        )
      : h('p', { class: 'note' }, '近くの単価を入れると、土地ぜんぶの値段が出る。'),
    h(
      'div',
      { class: 'row' },
      lk('https://www.reinfolib.mlit.go.jp/map/', '不動産情報ライブラリ（国交省）', 'btn sm'),
      lk('https://www.rosenka.nta.go.jp/', '路線価図（国税庁）', 'btn sm'),
      lk('https://www.chikamap.jp/', '全国地価マップ', 'btn sm')
    ),
    h(
      'p',
      { class: 'note' },
      '不動産情報ライブラリの地図には、公示地価・売れた値段・用途地域・建ぺい率・容積率が出る。形・道との高さの差・古い建物などで、実際の値段は変わる。'
    ),
    h('h3', {}, '家が何軒建つか'),
    h(
      'div',
      { class: 'f', style: 'display:grid;gap:6px;font-size:13.5px;color:var(--soft)' },
      '道に接している側（押すと切りかわる）',
      h('div', { class: 'sds' }, o.S4.map(side))
    ),
    h(
      'div',
      { class: 'grid2' },
      h('label', { class: 'f' }, '建ぺい率 ％', inp('sm-kp', o.kp, lim('kp', 10, 100))),
      h('label', { class: 'f' }, '容積率 ％', inp('sm-yo', o.yo, lim('yo', 30, 1300)))
    ),
    r.kp || r.yo ? null : h('p', { class: 'note' }, '60％・200％は仮の数字。市の都市計画図か、上の不動産情報ライブラリで確かめて直す。'),
    h(
      'div',
      { class: 'grid2' },
      h('label', { class: 'f' }, '1軒の敷地（㎡以上）', inp('sm-lot', o.lot, lim('lot', 20, 5000))),
      h('label', { class: 'f' }, '家の1階の広さ（㎡）', inp('sm-h', o.h, lim('h', 15, 1000)))
    ),
    pick1(
      'zo',
      [
        ['j', '住居系の用途地域'],
        ['h', 'それ以外']
      ],
      '用途地域'
    ),
    R_.big
      ? h('div', { class: 'res' }, h('b', {}, `約${R_.big}軒`), h('span', {}, '広いので、道や公園などに25％使うとして、面積だけで割った数'))
      : P
        ? h(
            'div',
            { class: 'res' },
            h('b', {}, P.n === 1 ? '1軒' : `${P.n}軒`),
            h('span', {}, P.n === 1 ? '分けずに1軒' : `${P.nm}・1軒の敷地 約${Math.floor(each)}㎡（${G.fmt(each * 0.3025, 0)}坪）`)
          )
        : h(
            'p',
            { class: 'note' },
            h('b', {}, o.S4.some(d => d.on) ? 'この条件の家は入らない。' : '道に接している側を選ぶと計算する。'),
            o.S4.some(d => d.on) ? '　1軒の敷地か、1階の広さを小さくしてみる。' : ''
          ),
    R_.plans.length > 1
      ? h(
          'div',
          { class: 'plans', role: 'group', 'aria-label': '割り方' },
          R_.plans.map(p =>
            h(
              'button',
              { 'aria-pressed': String(p === P), disabled: dis, onclick: () => simSet({ plan: p.k }) },
              h('b', {}, `${p.n}軒`),
              h('span', {}, p.nm),
              h('small', {}, `${p.d.n}側から`)
            )
          )
        )
      : null,
    P
      ? h(
          'div',
          { class: 'tw' },
          [
            ['1軒の敷地', `約${Math.floor(each)}㎡`],
            ['建てられる広さ（建ぺい率）', `約${Math.floor((each * o.kp) / 100)}㎡まで`],
            ['全部の階の合計（容積率）', `約${Math.floor((each * yo) / 100)}㎡まで`],
            ...(yo < o.yo ? [['　道幅で決まる容積率', `${yo}％`]] : []),
            ...(un && P.n > 1 ? [['1軒分の土地の値段', yen(un * each)]] : []),
            ...(P.rA ? [['中に通す道（幅4m）', `約${Math.ceil(P.rA)}㎡`]] : []),
            ...(R_.sb > 0.05 ? [[`道から下がる分（${R_.sbN.join('・')}側）`, `約${G.fmt(R_.sb, 1)}㎡`]] : [])
          ].flatMap(([a, b]) => [h('span', {}, a), h('b', {}, b)])
        )
      : null,
    P || R_.sbP.length
      ? h(
          'label',
          { class: 'chk' },
          h('input', { type: 'checkbox', checked: !r.hide, disabled: dis, onchange: e => simSet({ hide: e.target.checked ? undefined : true }) }),
          '割り方を地図に重ねる'
        )
      : null,
    h(
      'details',
      { class: 'help' },
      h('summary', {}, '計算のしかたと、見ていないこと'),
      h(
        'ul',
        {},
        [
          'どの家も、道に2m以上接して、境界から50cmあけて四角い家が入るように割っている。旗竿の通路は幅2.5m、中の道は幅4m。',
          '道幅が4m未満の側は、道の真ん中から2mまで下がるとして、その分を引いている。',
          '前の道が12m未満のときの容積率は、道幅×0.4（住居系）か×0.6（それ以外）までにしている。',
          ...(P?.k === 'road' && P.len > 35 ? ['中の道が35mを超えるので、車の回転場所などがいる。その分は引いていない。'] : []),
          '見ていないこと：高さや日影の制限、がけ、道との高さの差、市の条例の最低敷地、市街化調整区域、水道・下水、角の隅切り、駐車場。',
          '区画や道を造る工事は、広さによって開発許可がいる（市街化区域はふつう1,000㎡から、区域区分のない都市計画区域は3,000㎡から）。',
          '本当に建つかは、市の建築指導の窓口か建築士に確かめる。'
        ].map(x => h('li', {}, x))
      )
    ),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          class: 'btn sm',
          onclick: () => {
            Store.pref('sim', false);
            simTab();
            toast('「試算」のタブをしまった。「出力」のいちばん下から、また出せる', 4200);
          }
        },
        'このタブをしまう'
      ),
      Object.keys(r).length
        ? h(
            'button',
            {
              class: 'btn sm',
              disabled: dis,
              onclick: () => {
                A.site.sim = {};
                saveSite({ sim: null });
                render();
                toast('試算の条件を、はじめに戻した');
              }
            },
            '条件をはじめに戻す'
          )
        : null
    )
  ];
};
