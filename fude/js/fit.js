/* 任意座標の図面を、今の地図の道路の線に自動で合わせる（公開版だけで使う）。
   考え方： 筆の並びのうち「隣に筆がない辺」は道路や水路に面しているはず。
   その辺が地図の道路の縁に重なり、筆の境界が建物を横切らない置き方を、場所・向き・大きさをずらしながら探す。 */
const Fit = {};
(() => {
  /** 細長い筆は、道・水路とみなす */
  Fit.roadish = l => {
    if (l.k !== 'lot') return true;
    const a = Math.abs(G.sarea(l.en)),
      p = G.perim(l.en);
    return p > 50 && (4 * Math.PI * a) / (p * p) < 0.13;
  };
  /** 筆から見本の点を取る： road=道に面した辺, inner=筆どうしの境, mid=筆の内側 */
  Fit.samples = (lots, c, rad) => {
    const L = lots
        .filter(l => !Fit.roadish(l))
        .map(l => ({ r: l.en.map(p => [p[0] - c[0], p[1] - c[1]]) }))
        .map(l => ({ ...l, b: G.bbox(l.r) })),
      road = [],
      inner = [],
      mid = [];
    for (const l of L) {
      if (Math.min(Math.abs(l.b[0]), Math.abs(l.b[2])) > rad + 40 && l.b[0] * l.b[2] > 0) continue;
      const s = Math.sign(G.sarea(l.r)) || 1,
        n = l.r.length;
      for (let i = 0; i < n; i++) {
        const a = l.r[i],
          b = l.r[(i + 1) % n],
          d = G.dist(a, b);
        if (d < 0.3) continue;
        const k = Math.max(1, Math.round(d / 2)),
          u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d],
          o = [u[1] * s, -u[0] * s];
        for (let j = 0; j < k; j++) {
          const p = [a[0] + ((b[0] - a[0]) * (j + 0.5)) / k, a[1] + ((b[1] - a[1]) * (j + 0.5)) / k],
            q = [p[0] + o[0] * 0.45, p[1] + o[1] * 0.45],
            r = Math.hypot(...p);
          if (r > rad) continue;
          const hit = L.some(m => m !== l && q[0] > m.b[0] && q[0] < m.b[2] && q[1] > m.b[1] && q[1] < m.b[3] && G.inside(q, m.r)),
            w = (d / k) * (r < 45 ? 1 : 0.55);
          (hit ? inner : road).push([p[0], p[1], Math.atan2(u[1], u[0]), w]);
        }
      }
      const g = 4;
      for (let x = Math.ceil(l.b[0] / g) * g; x < l.b[2]; x += g)
        for (let y = Math.ceil(l.b[1] / g) * g; y < l.b[3]; y += g)
          if (Math.hypot(x, y) < rad && G.inside([x, y], l.r) && G.ringDist([x, y], l.r) > 1.8) mid.push([x, y]);
    }
    return { road, inner, mid };
  };
  const EDT = (f, W, H) => {
    // 距離の表（2乗）
    const go = (g, n) => {
      const d = new Float32Array(n),
        v = new Int32Array(n),
        z = new Float32Array(n + 1);
      let k = 0;
      z[0] = -1e20;
      z[1] = 1e20;
      for (let q = 1; q < n; q++) {
        let s;
        do {
          const r = v[k];
          s = (g[q] + q * q - g[r] - r * r) / (2 * q - 2 * r);
        } while (s <= z[k] && --k > -1);
        k++;
        v[k] = q;
        z[k] = s;
        z[k + 1] = 1e20;
      }
      k = 0;
      for (let q = 0; q < n; q++) {
        while (z[k + 1] < q) k++;
        const r = v[k];
        d[q] = (q - r) * (q - r) + g[r];
      }
      return d;
    };
    const col = new Float32Array(H),
      row = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) col[y] = f[y * W + x];
      const d = go(col, H);
      for (let y = 0; y < H; y++) f[y * W + x] = d[y];
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) row[x] = f[y * W + x];
      const d = go(row, W);
      for (let x = 0; x < W; x++) f[y * W + x] = d[x];
    }
    return f;
  };
  const NB = 4;
  /** 地図の線・建物を、1m刻みの表にする。 lines=[[[x,y]…]…], blds=[輪…]（中心からのm） */
  Fit.raster = (lines, blds, R0) => {
    const N = Math.ceil(R0) * 2 + 1,
      o = Math.ceil(R0),
      D = Array.from({ length: NB }, () => new Float32Array(N * N).fill(1e6)),
      any = new Uint8Array(N * N),
      put = (b, x, y) => {
        const i = Math.round(x) + o,
          j = Math.round(y) + o;
        if (i < 0 || j < 0 || i >= N || j >= N) return;
        D[b][j * N + i] = 0;
        any[j * N + i] = 1;
      };
    for (const l of lines)
      for (let i = 1; i < l.length; i++) {
        const a = l[i - 1],
          b = l[i],
          d = G.dist(a, b);
        if (d < 0.05) continue;
        const t = ((((Math.atan2(b[1] - a[1], b[0] - a[0]) / Math.PI) * NB) % NB) + NB) % NB,
          b0 = Math.round(t) % NB,
          fr = t - Math.round(t),
          b1 = Math.abs(fr) > 0.28 ? (Math.round(t) + Math.sign(fr) + NB) % NB : b0;
        for (let k = 0, n = Math.ceil(d / 0.6); k <= n; k++) {
          const x = a[0] + ((b[0] - a[0]) * k) / n,
            y = a[1] + ((b[1] - a[1]) * k) / n;
          put(b0, x, y);
          if (b1 !== b0) put(b1, x, y);
        }
      }
    for (const d of D) {
      EDT(d, N, N);
      for (let i = 0; i < d.length; i++) d[i] = Math.min(20, Math.sqrt(d[i]));
    }
    const B = new Uint8Array(N * N);
    for (const r of blds) {
      const b = G.bbox(r);
      if (b[2] < -o || b[0] > o || b[3] < -o || b[1] > o) continue;
      for (let y = Math.max(-o, Math.ceil(b[1])); y <= Math.min(o, b[3]); y++)
        for (let x = Math.max(-o, Math.ceil(b[0])); x <= Math.min(o, b[2]); x++)
          if (G.inside([x, y], r) && G.ringDist([x, y], r) > 0.9) B[(y + o) * N + x + o] = 1;
    }
    return { N, o, D, any, B };
  };
  /** ある置き方の点数。 q=[移動x, 移動y, 角度, 横の倍率, 縦の倍率]（縦横は、向きを変える前の図面の東西・南北） */
  Fit.score = (M, S, q, tau) => {
    const { N, o, D, any, B } = M,
      C = Math.cos(q[2]),
      Z = Math.sin(q[2]),
      kx = q[3],
      ky = q[4],
      a1 = C * kx,
      b1 = Z * kx,
      c1 = -Z * ky,
      d1 = C * ky,
      iso = kx === ky;
    let a = 0,
      w = 0,
      bad = 0,
      nb = 0,
      cut = 0;
    for (const p of S.road) {
      const x = Math.round(a1 * p[0] + c1 * p[1] + q[0]) + o,
        y = Math.round(b1 * p[0] + d1 * p[1] + q[1]) + o;
      w += p[3];
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const th = iso ? p[2] + q[2] : Math.atan2(ky * Math.sin(p[2]), kx * Math.cos(p[2])) + q[2],
        b = Math.round(((((th / Math.PI) * NB) % NB) + NB) % NB) % NB,
        d = D[b][y * N + x];
      if (d < tau) a += p[3] * (1 - d / tau);
    }
    for (const p of S.inner) {
      const x = Math.round(a1 * p[0] + c1 * p[1] + q[0]) + o,
        y = Math.round(b1 * p[0] + d1 * p[1] + q[1]) + o;
      nb++;
      if (x >= 0 && y >= 0 && x < N && y < N && B[y * N + x]) bad++;
    }
    for (const p of S.mid) {
      const x = Math.round(a1 * p[0] + c1 * p[1] + q[0]) + o,
        y = Math.round(b1 * p[0] + d1 * p[1] + q[1]) + o;
      if (x >= 0 && y >= 0 && x < N && y < N && any[y * N + x]) cut++;
    }
    return a / (w || 1) - (0.9 * bad) / (nb || 1) - (0.9 * cut) / (S.mid.length || 1);
  };
  const thin = (A, n) => (A.length <= n ? A : Array.from({ length: n }, (_, i) => A[Math.floor(((i + 0.5) * A.length) / n)]));
  /** あらさがし用の表： 向きごとに、道路に近いほど大きい数(0〜255) */
  const table = (M, tau) => {
    const { N, D } = M,
      n = N * N,
      t = new Uint8Array(n * NB);
    for (let b = 0; b < NB; b++) {
      const d = D[b],
        o = b * n;
      for (let i = 0; i < n; i++) if (d[i] < tau) t[o + i] = 255 * (1 - d[i] / tau);
    }
    return t;
  };
  /** さがす。 R=さがす範囲(m), R0=この内側はもう見た, free=true なら縦横の縮みを別々にもさがす。 点数の高い順の候補を返す */
  Fit.search = async (M, S, { R = 150, R0 = 0, free = false, tick } = {}) => {
    const { N, o, any, B } = M,
      nn = N * N,
      T = (M.t5 ||= table(M, 5)),
      s1 = { road: thin(S.road, 90), inner: thin(S.inner, 60), mid: thin(S.mid, 50) },
      C = [],
      st = 3,
      rots = free ? [-4, 0, 4] : [-6, -3, 0, 3, 6],
      ks = [0.84, 0.92, 1, 1.08],
      scs = free ? ks.flatMap(x => ks.filter(y => y !== x).map(y => [x, y])) : ks.map(k => [k, k]);
    let last = performance.now();
    const rest = async f => {
      if (performance.now() - last > 40) {
        tick?.(f);
        await new Promise(z => setTimeout(z));
        last = performance.now();
      }
    };
    let n = 0,
      best = 0;
    const nr = s1.road.length,
      ni = s1.inner.length,
      nm = s1.mid.length,
      W = s1.road.reduce((a, p) => a + p[3], 0) * 255 || 1,
      wt = Float32Array.from(s1.road, p => p[3] / W),
      h1 = nr >> 1,
      left = wt.slice(h1).reduce((a, v) => a + v, 0) * 255,
      or = new Int32Array(nr),
      oi = new Int32Array(ni),
      om = new Int32Array(nm);
    for (const r of rots)
      for (const [kx, ky] of scs) {
        const t = (r * Math.PI) / 180,
          c = Math.cos(t),
          z = Math.sin(t);
        let e = 0;
        const at = p => {
          const x = Math.round(c * kx * p[0] - z * ky * p[1]),
            y = Math.round(z * kx * p[0] + c * ky * p[1]);
          e = Math.max(e, Math.abs(x), Math.abs(y));
          return y * N + x;
        };
        s1.road.forEach((p, i) => {
          const th = Math.atan2(ky * Math.sin(p[2]), kx * Math.cos(p[2])) + t;
          or[i] = at(p) + (Math.round(((((th / Math.PI) * NB) % NB) + NB) % NB) % NB) * nn;
        });
        s1.inner.forEach((p, i) => {
          oi[i] = at(p);
        });
        s1.mid.forEach((p, i) => {
          om[i] = at(p);
        });
        const m = Math.min(R, Math.floor((o - e - 1) / st) * st);
        for (let y = -m; y <= m; y += st) {
          for (let x = -m; x <= m; x += st) {
            if (R0 && Math.abs(x) <= R0 && Math.abs(y) <= R0) {
              x = Math.max(x, Math.floor(R0 / st) * st);
              continue;
            }
            const q = (y + o) * N + x + o,
              low = Math.max(0.08, best * 0.5);
            let a = 0,
              i = 0;
            for (; i < h1; i++) a += wt[i] * T[or[i] + q];
            if (a + left < low) continue;
            for (; i < nr; i++) a += wt[i] * T[or[i] + q];
            if (a < low) continue;
            let bad = 0,
              cut = 0;
            for (i = 0; i < ni; i++) bad += B[oi[i] + q];
            for (i = 0; i < nm; i++) cut += any[om[i] + q];
            const v = a - (0.9 * bad) / (ni || 1) - (0.9 * cut) / (nm || 1);
            if (v > low) {
              C.push([v, x, y, t, kx, ky]);
              if (v > best) best = v;
            }
          }
          await rest(((n + (y + m) / (2 * m + 1)) / (rots.length * scs.length)) * 0.75);
        }
        n++;
      }
    C.sort((a, b) => b[0] - a[0]);
    const top = [];
    for (const q of C) {
      if (top.length >= (free ? 110 : 60)) break;
      if (
        !top.some(
          t =>
            Math.hypot(t[1] - q[1], t[2] - q[2]) < 7 && Math.abs(t[3] - q[3]) < 0.06 && Math.abs(t[4] - q[4]) < 0.09 && Math.abs(t[5] - q[5]) < 0.09
        )
      )
        top.push(q);
    }
    const s2 = { road: thin(S.road, 420), inner: thin(S.inner, 260), mid: thin(S.mid, 200) };
    let L = top.map(q => [0, q.slice(1)]),
      i = 0;
    for (const [dt, dr, dk, tau, keep] of [
      [2, 1.5, 0.03, 4, 34],
      [1, 0.7, 0.015, 3, 16],
      [0.5, 0.3, 0.006, 2.5, 16]
    ]) {
      const mv = [
        [dt, 0, 0, 0, 0],
        [-dt, 0, 0, 0, 0],
        [0, dt, 0, 0, 0],
        [0, -dt, 0, 0, 0],
        [0, 0, dr, 0, 0],
        [0, 0, -dr, 0, 0],
        [0, 0, 0, dk, dk],
        [0, 0, 0, -dk, -dk],
        [dt, dt, 0, 0, 0],
        [-dt, -dt, 0, 0, 0],
        [dt, -dt, 0, 0, 0],
        [-dt, dt, 0, 0, 0],
        ...(free
          ? [
              [0, 0, 0, dk, 0],
              [0, 0, 0, -dk, 0],
              [0, 0, 0, 0, dk],
              [0, 0, 0, 0, -dk]
            ]
          : [])
      ];
      for (const E of L) {
        let q = E[1],
          v = Fit.score(M, s2, q, tau);
        for (let it = 0; it < 16; it++) {
          let bq = null;
          for (const d of mv) {
            const z = [q[0] + d[0], q[1] + d[1], q[2] + (d[2] * Math.PI) / 180, q[3] + d[3], q[4] + d[4]],
              e = Fit.score(M, s2, z, tau);
            if (e > v + 1e-6) {
              v = e;
              bq = z;
            }
          }
          if (!bq) break;
          q = bq;
        }
        E[0] = v;
        E[1] = q;
        await rest(0.75 + 0.25 * Math.min(1, ++i / (top.length * 1.6)));
      }
      L.sort((a, b) => b[0] - a[0]);
      const K = [];
      for (const e of L)
        if (
          K.length < keep &&
          !K.some(
            t => Math.hypot(t[1][0] - e[1][0], t[1][1] - e[1][1]) < 2 && Math.abs(t[1][3] - e[1][3]) < 0.02 && Math.abs(t[1][4] - e[1][4]) < 0.02
          )
        )
          K.push(e);
      L = K;
    }
    const res = [];
    for (const [v, q] of L) if (!res.some(t => Math.hypot(t.q[0] - q[0], t.q[1] - q[1]) < 8)) res.push({ v, q });
    return res.slice(0, 5);
  };
  /** 仕上げ： 申請地に近い辺ほど重く見て、縦横の縮みも少しだけ直す */
  Fit.polish = (M, S, q0) => {
    const W = S.road.map(p => [p[0], p[1], p[2], p[3] * Math.exp(-((p[0] * p[0] + p[1] * p[1]) / 1400))]),
      near = A => A.filter(p => p[0] * p[0] + p[1] * p[1] < 2500),
      s = { road: W, inner: thin(near(S.inner), 300), mid: thin(near(S.mid), 160) };
    let q = q0.slice(),
      v = 0;
    const f = (z, tau) => Fit.score(M, s, z, tau) - 1.2 * Math.abs(Math.log(z[3] / z[4])) - 0.5 * (Math.abs(z[3] - q0[3]) + Math.abs(z[4] - q0[4]));
    for (const [dt, dr, dk, tau] of [
      [1.5, 1, 0.02, 4],
      [0.7, 0.5, 0.01, 3],
      [0.3, 0.2, 0.004, 2.2]
    ]) {
      v = f(q, tau);
      for (let it = 0; it < 30; it++) {
        let b = null;
        for (const d of [
          [dt, 0, 0, 0, 0],
          [-dt, 0, 0, 0, 0],
          [0, dt, 0, 0, 0],
          [0, -dt, 0, 0, 0],
          [0, 0, dr, 0, 0],
          [0, 0, -dr, 0, 0],
          [0, 0, 0, dk, 0],
          [0, 0, 0, -dk, 0],
          [0, 0, 0, 0, dk],
          [0, 0, 0, 0, -dk],
          [0, 0, 0, dk, dk],
          [0, 0, 0, -dk, -dk],
          [dt, dt, 0, 0, 0],
          [-dt, -dt, 0, 0, 0],
          [dt, -dt, 0, 0, 0],
          [-dt, dt, 0, 0, 0]
        ]) {
          const z = [q[0] + d[0], q[1] + d[1], q[2] + (d[2] * Math.PI) / 180, q[3] + d[3], q[4] + d[4]],
            e = f(z, tau);
          if (e > v + 1e-6) {
            v = e;
            b = z;
          }
        }
        if (!b) break;
        q = b;
      }
    }
    return q;
  };
  /** 全部やる： 近い範囲でさがす → 決まらなければ縦横べつにもさがす → いくつかの範囲で採点し直して順位を決める。 old=前にせまい範囲(R0)で見つけた候補 */
  Fit.auto = async (M, lots, c, { R = 150, R0 = 0, old = [], tick } = {}) => {
    const S = [45, 55, 70].map(r => Fit.samples(lots, c, r)),
      all = old.slice();
    if (S[2].road.length < 20) return { list: [], trust: 0 };
    const r1 = await Fit.search(M, S[1], { R, R0, tick: v => tick?.(v * 0.3) });
    all.push(...r1.map(e => e.q));
    if (Fit.trust(r1) < 2) {
      all.push(...(await Fit.search(M, S[0], { R, R0, tick: v => tick?.(0.3 + v * 0.2) })).map(e => e.q));
      all.push(...(await Fit.search(M, S[0], { R, R0, free: true, tick: v => tick?.(0.5 + v * 0.5) })).map(e => e.q));
    }
    const val = q => S.reduce((s, x) => s + Fit.score(M, x, q, 2.5), 0) / S.length - 0.04 * Math.min(1, Math.hypot(q[0], q[1]) / 300),
      L = all.map(q => ({ q, v: val(q) })).sort((a, b) => b.v - a.v),
      out = [];
    for (const e of L) if (!out.some(t => Math.hypot(t.q[0] - e.q[0], t.q[1] - e.q[1]) < 8)) out.push(e);
    const list = out.slice(0, 5).map(e => ({ v: e.v, q: Fit.polish(M, S[1], e.q) }));
    return { list, all: out.slice(0, 5).map(e => e.q), trust: Fit.trust(list) };
  };
  /** 点数から、どれくらい信じてよいか。 2=たぶん合っている, 1=あやしい, 0=合わせられない */
  Fit.trust = r => (!r.length || r[0].v < 0.3 ? 0 : r[0].v >= 0.5 && r[0].v - (r[1]?.v ?? 0) >= 0.15 ? 2 : 1);
  /** q → 図面の座標[E',N'] を 地図の座標[E,N] に直す行列。 c=図面での中心, at=地図での中心 */
  Fit.matrix = (q, c, at) => {
    const C = Math.cos(q[2]),
      Z = Math.sin(q[2]),
      a = C * q[3],
      b = Z * q[3],
      d = -Z * q[4],
      e = C * q[4];
    return [a, b, d, e, at[0] + q[0] - a * c[0] - d * c[1], at[1] + q[1] - b * c[0] - e * c[1]];
  };
})();
if (typeof module !== 'undefined') module.exports = Fit;
