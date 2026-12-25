/* 計算の土台：平面直角座標と緯度経度、面積、位置合わせ。
   座標の約束： 測量の X=北, Y=東。 地図では [E,N]=[Y,X] の順で持つ。 */
const G = {};
(() => {
  // 平面直角座標系 1〜19系の原点 [緯度, 経度]
  G.ZONES = [
    null,
    [33, 129.5],
    [33, 131],
    [36, 132 + 1 / 6],
    [33, 133.5],
    [36, 134 + 1 / 3],
    [36, 136],
    [36, 137 + 1 / 6],
    [36, 138.5],
    [36, 139 + 5 / 6],
    [40, 140 + 5 / 6],
    [44, 140.25],
    [44, 142.25],
    [44, 144.25],
    [26, 142],
    [26, 127.5],
    [26, 124],
    [26, 131],
    [20, 136],
    [26, 154]
  ];
  const a = 6378137,
    F = 298.257222101,
    m0 = 0.9999,
    n = 1 / (2 * F - 1),
    rad = Math.PI / 180;
  const n2 = n * n,
    n3 = n2 * n,
    n4 = n3 * n,
    n5 = n4 * n,
    n6 = n5 * n;
  const A = [
    1 + n2 / 4 + n4 / 64,
    (-3 / 2) * (n - n3 / 8 - n5 / 64),
    (15 / 16) * (n2 - n4 / 4),
    (-35 / 48) * (n3 - (5 / 16) * n5),
    (315 / 512) * n4,
    (-693 / 1280) * n5
  ];
  const al = [
    0,
    n / 2 - (2 / 3) * n2 + (5 / 16) * n3 + (41 / 180) * n4 - (127 / 288) * n5,
    (13 / 48) * n2 - (3 / 5) * n3 + (557 / 1440) * n4 + (281 / 630) * n5,
    (61 / 240) * n3 - (103 / 140) * n4 + (15061 / 26880) * n5,
    (49561 / 161280) * n4 - (179 / 168) * n5,
    (34729 / 80640) * n5
  ];
  const be = [
    0,
    n / 2 - (2 / 3) * n2 + (37 / 96) * n3 - n4 / 360 - (81 / 512) * n5,
    n2 / 48 + n3 / 15 - (437 / 1440) * n4 + (46 / 105) * n5,
    (17 / 480) * n3 - (37 / 840) * n4 - (209 / 4480) * n5,
    (4397 / 161280) * n4 - (11 / 504) * n5,
    (4583 / 161280) * n5
  ];
  const de = [
    0,
    2 * n - (2 / 3) * n2 - 2 * n3 + (116 / 45) * n4 + (26 / 45) * n5 - (2854 / 675) * n6,
    (7 / 3) * n2 - (8 / 5) * n3 - (227 / 45) * n4 + (2704 / 315) * n5 + (2323 / 945) * n6,
    (56 / 15) * n3 - (136 / 35) * n4 - (1262 / 105) * n5 + (73814 / 2835) * n6,
    (4279 / 630) * n4 - (332 / 35) * n5 - (399572 / 14175) * n6,
    (4174 / 315) * n5 - (144838 / 6237) * n6,
    (601676 / 22275) * n6
  ];
  const Ab = ((m0 * a) / (1 + n)) * A[0];
  const Sb = p0 => {
    let s = A[0] * p0;
    for (let j = 1; j < 6; j++) s += A[j] * Math.sin(2 * j * p0);
    return ((m0 * a) / (1 + n)) * s;
  };

  /** 平面直角(X=北,Y=東) → [緯度,経度]（河瀬の式） */
  G.xy2ll = (X, Y, zone) => {
    const [p0, l0] = G.ZONES[zone],
      xi = (X + Sb(p0 * rad)) / Ab,
      et = Y / Ab;
    let x2 = xi,
      e2 = et;
    for (let j = 1; j < 6; j++) {
      x2 -= be[j] * Math.sin(2 * j * xi) * Math.cosh(2 * j * et);
      e2 -= be[j] * Math.cos(2 * j * xi) * Math.sinh(2 * j * et);
    }
    const chi = Math.asin(Math.sin(x2) / Math.cosh(e2));
    let phi = chi;
    for (let j = 1; j < 7; j++) phi += de[j] * Math.sin(2 * j * chi);
    return [phi / rad, l0 + Math.atan2(Math.sinh(e2), Math.cos(x2)) / rad];
  };
  /** 緯度経度 → [X=北,Y=東] */
  G.ll2xy = (lat, lon, zone) => {
    const [p0, l0] = G.ZONES[zone],
      p = lat * rad,
      dl = (lon - l0) * rad,
      k = (2 * Math.sqrt(n)) / (1 + n);
    const t = Math.sinh(Math.atanh(Math.sin(p)) - k * Math.atanh(k * Math.sin(p))),
      tb = Math.sqrt(1 + t * t);
    const xi = Math.atan2(t, Math.cos(dl)),
      et = Math.atanh(Math.sin(dl) / tb);
    let x = xi,
      y = et;
    for (let j = 1; j < 6; j++) {
      x += al[j] * Math.sin(2 * j * xi) * Math.cosh(2 * j * et);
      y += al[j] * Math.cos(2 * j * xi) * Math.sinh(2 * j * et);
    }
    return [Ab * x - Sb(p0 * rad), Ab * y];
  };
  /** 標準地域メッシュ（2次）。基盤地図情報を選ぶときの番号 */
  G.mesh2 = (lat, lon) => {
    const p = Math.floor(lat * 1.5),
      u = Math.floor(lon - 100);
    return `${p}${u}${Math.floor((lat * 1.5 - p) * 8)}${Math.floor((lon - 100 - u) * 8)}`;
  };

  /* ---- 図形。点は [x,y]、面は点の配列（閉じない） ---- */
  G.sarea = r => {
    let s = 0;
    if (!r.length) return 0;
    const [ox, oy] = r[0];
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] - ox) * (r[i][1] - oy) - (r[i][0] - ox) * (r[j][1] - oy);
    return s / 2;
  };
  G.area = (r, holes) => Math.abs(G.sarea(r)) - (holes || []).reduce((s, h) => s + Math.abs(G.sarea(h)), 0);
  G.perim = r => r.reduce((s, p, i) => s + G.dist(p, r[(i + 1) % r.length]), 0);
  G.dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  G.centroid = r => {
    const [ox, oy] = r[0];
    let s = 0,
      x = 0,
      y = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const ax = r[j][0] - ox,
        ay = r[j][1] - oy,
        bx = r[i][0] - ox,
        by = r[i][1] - oy,
        c = ax * by - bx * ay;
      s += c;
      x += (ax + bx) * c;
      y += (ay + by) * c;
    }
    return Math.abs(s) < 1e-9
      ? [r.reduce((q, p) => q + p[0], 0) / r.length, r.reduce((q, p) => q + p[1], 0) / r.length]
      : [ox + x / (3 * s), oy + y / (3 * s)];
  };
  G.bbox = pts => {
    let a = Infinity,
      b = Infinity,
      c = -Infinity,
      d = -Infinity;
    for (const [x, y] of pts) {
      if (x < a) a = x;
      if (x > c) c = x;
      if (y < b) b = y;
      if (y > d) d = y;
    }
    return [a, b, c, d];
  };
  G.inside = (p, r) => {
    let c = false;
    const [x, y] = p;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i],
        [xj, yj] = r[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  G.inPoly = (p, r, holes) => G.inside(p, r) && !(holes || []).some(h => G.inside(p, h));
  /** 点と線分の距離 */
  G.segDist = (p, a, b) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      L = dx * dx + dy * dy,
      t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  G.ringDist = (p, r) => {
    let d = Infinity;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, G.segDist(p, r[j], r[i]));
    return d;
  };
  G.crossing = (a, b, c, d) => {
    const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const s1 = o(a, b, c),
      s2 = o(a, b, d),
      s3 = o(c, d, a),
      s4 = o(c, d, b);
    return s1 * s2 < 0 && s3 * s4 < 0;
  };
  /** 線分どうし・面どうしの最短距離 */
  G.segseg = (a, b, c, d) => (G.crossing(a, b, c, d) ? 0 : Math.min(G.segDist(a, c, d), G.segDist(b, c, d), G.segDist(c, a, b), G.segDist(d, a, b)));
  G.polyDist = (P, Q) => {
    if (G.inside(P[0], Q) || G.inside(Q[0], P)) return 0;
    let m = Infinity;
    for (let i = 0; i < P.length; i++)
      for (let j = 0; j < Q.length; j++) {
        const d = G.segseg(P[i], P[(i + 1) % P.length], Q[j], Q[(j + 1) % Q.length]);
        if (d < m) m = d;
        if (!m) return 0;
      }
    return m;
  };
  /** 穴のある面どうしの距離。 P,Q=[外側, 穴…]。街区を囲む道の、穴の中にある筆は「道の中」ではない */
  G.lotDist = (P, Q) => {
    if (P.length === 1 && Q.length === 1) return G.polyDist(P[0], Q[0]);
    if (G.inPoly(P[0][0], Q[0], Q.slice(1)) || G.inPoly(Q[0][0], P[0], P.slice(1))) return 0;
    let m = Infinity;
    for (const a of P)
      for (const b of Q)
        for (let i = 0; i < a.length; i++)
          for (let j = 0; j < b.length; j++) {
            const d = G.segseg(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length]);
            if (d < m) m = d;
            if (!m) return 0;
          }
    return m;
  };
  G.lotPt = (p, Q) => (G.inPoly(p, Q[0], Q.slice(1)) ? 0 : Math.min(...Q.map(r => G.ringDist(p, r))));
  /** 面の内側で、線からいちばん遠い点（ラベルの置き場所）と、その距離 */
  G.pole = (r, holes) => {
    const [x0, y0, x1, y1] = G.bbox(r),
      all = [r, ...(holes || [])],
      D = p => {
        const d = Math.min(...all.map(q => G.ringDist(p, q)));
        return G.inPoly(p, r, holes) ? d : -d;
      };
    let best = G.centroid(r),
      bd = D(best),
      w = x1 - x0,
      h = y1 - y0,
      cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2;
    for (let it = 0; it < 5; it++) {
      const k = it ? 4 : 9;
      for (let i = 0; i <= k; i++)
        for (let j = 0; j <= k; j++) {
          const p = [cx - w / 2 + (w * i) / k, cy - h / 2 + (h * j) / k],
            d = D(p);
          if (d > bd) {
            bd = d;
            best = p;
          }
        }
      [cx, cy] = best;
      w /= it ? 2.2 : 4.5;
      h /= it ? 2.2 : 4.5;
    }
    return { p: best, d: Math.max(bd, 0) };
  };
  /** 2つの面が線で接している長さ（同じ座標どうし） */
  /** PとQが線で接している長さ。segs を渡すと、接している所を [Pの辺の番号, 始まりの割合, 終わりの割合] で入れる */
  G.contact = (P, Q, tol = 0.004, segs = null) => {
    let sum = 0;
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        L = G.dist(a, b);
      if (L < 1e-6) continue;
      const ux = (b[0] - a[0]) / L,
        uy = (b[1] - a[1]) / L,
        iv = [];
      for (let j = 0; j < Q.length; j++) {
        const c = Q[j],
          d = Q[(j + 1) % Q.length],
          h = p => (p[0] - a[0]) * uy - (p[1] - a[1]) * ux,
          s = p => (p[0] - a[0]) * ux + (p[1] - a[1]) * uy;
        if (Math.abs(h(c)) > tol || Math.abs(h(d)) > tol) continue;
        const u = Math.max(0, Math.min(s(c), s(d))),
          v = Math.min(L, Math.max(s(c), s(d)));
        if (v - u > 1e-4) iv.push([u, v]);
      }
      iv.sort((x, y) => x[0] - y[0]);
      let e = 0;
      for (const [u, v] of iv) {
        if (v > e) {
          sum += v - Math.max(u, e);
          segs?.push([i, Math.max(u, e) / L, v / L]);
          e = v;
        }
      }
    }
    return sum;
  };

  /* ---- 平行移動・回転・拡大の行列 T=[a,b,c,d,e,f] : x'=a*x+c*y+e, y'=b*x+d*y+f ---- */
  G.I = [1, 0, 0, 1, 0, 0];
  G.ap = (T, p) => [T[0] * p[0] + T[2] * p[1] + T[4], T[1] * p[0] + T[3] * p[1] + T[5]];
  G.mul = (S, T) => [
    S[0] * T[0] + S[2] * T[1],
    S[1] * T[0] + S[3] * T[1],
    S[0] * T[2] + S[2] * T[3],
    S[1] * T[2] + S[3] * T[3],
    S[0] * T[4] + S[2] * T[5] + S[4],
    S[1] * T[4] + S[3] * T[5] + S[5]
  ];
  G.inv = T => {
    const D = T[0] * T[3] - T[1] * T[2],
      a = T[3] / D,
      b = -T[1] / D,
      c = -T[2] / D,
      d = T[0] / D;
    return [a, b, c, d, -(a * T[4] + c * T[5]), -(b * T[4] + d * T[5])];
  };
  G.scaleOf = T => Math.sqrt(Math.abs(T[0] * T[3] - T[1] * T[2]));
  G.rotOf = T => Math.atan2(T[1], T[0]) / rad;
  /** 中心 c のまわりに 角度(度)・倍率・移動 */
  G.about = (c, deg, k, dx = 0, dy = 0) => {
    const s = Math.sin(deg * rad) * k,
      q = Math.cos(deg * rad) * k;
    return [q, s, -s, q, c[0] + dx - q * c[0] + s * c[1], c[1] + dy - s * c[0] - q * c[1]];
  };
  /** 対応する点の組 [[元,先],…] から変換を求める。
      1組=移動だけ, 2組以上=移動+回転(+倍率), affine=true かつ3組以上=伸び縮みも */
  G.fit = (pairs, { scale = true, affine = false } = {}) => {
    const N = pairs.length;
    if (!N) return G.I;
    const m = k => [0, 1].map(i => pairs.reduce((s, p) => s + p[k][i], 0) / N),
      [cx, cy] = m(0),
      [dx, dy] = m(1);
    if (N === 1) return [1, 0, 0, 1, dx - cx, dy - cy];
    if (affine && N >= 3) {
      let xx = 0,
        xy = 0,
        yy = 0,
        ux = 0,
        uy = 0,
        vx = 0,
        vy = 0;
      for (const [p, q] of pairs) {
        const x = p[0] - cx,
          y = p[1] - cy,
          u = q[0] - dx,
          v = q[1] - dy;
        xx += x * x;
        xy += x * y;
        yy += y * y;
        ux += u * x;
        uy += u * y;
        vx += v * x;
        vy += v * y;
      }
      const D = xx * yy - xy * xy;
      if (Math.abs(D) > 1e-6 * (xx + yy) ** 2) {
        const a = (ux * yy - uy * xy) / D,
          c = (uy * xx - ux * xy) / D,
          b = (vx * yy - vy * xy) / D,
          d = (vy * xx - vx * xy) / D;
        return [a, b, c, d, dx - a * cx - c * cy, dy - b * cx - d * cy];
      }
    }
    let s = 0,
      t = 0,
      w = 0;
    for (const [p, q] of pairs) {
      const x = p[0] - cx,
        y = p[1] - cy,
        u = q[0] - dx,
        v = q[1] - dy;
      s += x * u + y * v;
      t += x * v - y * u;
      w += x * x + y * y;
    }
    const L = Math.hypot(s, t) || 1,
      k = scale ? L / (w || 1) : 1,
      q = (s / L) * k,
      r = (t / L) * k;
    return [q, r, -r, q, dx - q * cx + r * cy, dy - r * cx - q * cy];
  };

  /* ---- 数字の見せ方 ---- */
  G.floor2 = v => Math.floor(v * 100 + 1e-6) / 100;
  G.fmt = (v, d = 2) => v.toLocaleString('ja-JP', { minimumFractionDigits: d, maximumFractionDigits: d });
  G.m2 = v => G.fmt(G.floor2(v)); // 小数2位未満切捨て
  G.tsubo = v => G.fmt(G.floor2(v * 0.3025));
  /** 地積の公差（国土調査法施行令 別表第四）。k=精度区分, F=地積㎡ */
  G.TOL = { 甲一: [0.025, 0.003], 甲二: [0.05, 0.01], 甲三: [0.1, 0.02], 乙一: [0.1, 0.04], 乙二: [0.25, 0.07], 乙三: [0.5, 0.14] };
  G.tol = (k, F) => (G.TOL[k][0] + G.TOL[k][1] * F ** 0.25) * Math.sqrt(F);
  G.z2h = s =>
    String(s)
      .replace(/[０-９Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/[－―ー−‐–](?=\d)/g, '-')
      .replace(/　/g, ' ');
  /** 地番の自然な並び */
  G.nkey = s => (String(s).match(/\d+|\D+/g) || []).map(t => (/\d/.test(t) ? [0, +t, ''] : [1, 0, t]));
  G.ncmp = (x, y) => {
    const p = G.nkey(x),
      q = G.nkey(y);
    for (let i = 0; i < Math.min(p.length, q.length); i++) {
      const [a, b, c] = p[i],
        [d, e, f] = q[i];
      if (a !== d) return a - d;
      if (b !== e) return b - e;
      if (c !== f) return c < f ? -1 : 1;
    }
    return p.length - q.length;
  };
  /** 筆の種類（道・水路・ふつうの筆） */
  G.kind = nm => (/^水|水路|河川/.test(nm) ? 'water' : /^(道|長狭)/.test(nm) ? 'road' : 'lot');
  G.short = s => s.replace('長狭物不明', '長狭');
})();
if (typeof module !== 'undefined') module.exports = G;
