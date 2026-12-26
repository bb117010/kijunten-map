/* 逆打ち表： 器械点に据えて後視点を見たときの、各点への水平角（右回り）と水平距離。境界標をさがすときの当たり用。
   計算は、元の図面の座標のまま（公共座標の図面なら公共座標、任意座標の図面なら任意座標の中だけ） */
const Stake = (() => {
  const S = { sel: new Map() },
    deg = 180 / Math.PI,
    key = p => p[0].toFixed(3) + ',' + p[1].toFixed(3),
    dist = (a, b) => Math.hypot(a.X - b.X, a.Y - b.Y);
  /** 度 → 度分秒の文字 */
  S.dms = a => {
    const s = Math.round((((a % 360) + 360) % 360) * 3600) % 1296000,
      z = v => String(v).padStart(2, '0');
    return `${Math.floor(s / 3600)}°${z(Math.floor((s % 3600) / 60))}'${z(s % 60)}"`;
  };
  /** 方向角（北=0、右回り） */
  S.dir = (a, b) => (Math.atan2(b.Y - a.Y, b.X - a.X) * deg + 360) % 360;
  /** 使える点： 近い基準点、申請地の点、隣接の点（同じ図面のものだけ） */
  S.pts = s => {
    const t = Site.target(s),
      seen = new Set(),
      C = G.centroid(t.raw),
      c = { X: C[0], Y: C[1] },
      own = t.raw.map((p, i) => {
        seen.add(key(p));
        return { id: 't' + i, n: t.p[i] || `点${i + 1}`, X: p[0], Y: p[1] };
      }),
      adj = [];
    for (const i of s.adj) {
      const l = s.by.get(i);
      if (!l || Site.far(s, l)) continue;
      l.raw.forEach((p, k) => {
        if (seen.has(key(p))) return;
        seen.add(key(p));
        adj.push({ id: `a${i}_${k}`, n: l.p[k] || `${G.short(l.n)}の点${k + 1}`, X: p[0], Y: p[1], l: G.short(l.n) });
      });
    }
    const kp = s.kp
      .map(([n, X, Y], i) => ({ id: 'k' + i, n, X, Y }))
      .map(q => ({ ...q, d: dist(q, c) }))
      .filter(q => q.d < 400)
      .sort((a, b) => a.d - b.d)
      .slice(0, 40);
    return { kp, own, adj };
  };
  /** はじめの器械点と後視点 */
  S.first = P => {
    const L = P.kp.length > 1 ? P.kp : P.own,
      a = L[0],
      R = L.filter(q => q !== a).sort((p, q) => dist(a, p) - dist(a, q));
    return [a, P.kp.length > 1 ? R.find(q => dist(a, q) >= 25) || R.at(-1) : R.at(-1)];
  };
  S.calc = (a, b, L) => {
    const z = S.dir(a, b);
    return L.filter(p => dist(p, a) > 0.0005).map(p => {
      const t = S.dir(a, p);
      return { p, h: (t - z + 360) % 360, t, d: dist(a, p) };
    });
  };
  /** 縮尺係数（平面直角座標の距離 ÷ 地上の距離） */
  S.scale = s => (s.fit === 'exact' ? 0.9999 * (1 + (Site.target(s).raw[0][1] / (6370000 * 0.9999)) ** 2 / 2) : null);
  /** 図。 (x,y,w,h) の枠の中に描く */
  S.fig = (pp, s, a, b, R, x, y, w, h, north) => {
    const K = Pdf.kit,
      xy = p => [p.Y, p.X],
      P = [a, ...R.map(r => r.p)].map(xy),
      SC = [100, 200, 250, 300, 500, 600, 1000, 1200, 2500, 5000, 10000],
      fit = Q => {
        const e = G.bbox(Q);
        return [
          SC.find(k => ((e[2] - e[0]) * 1000) / k + 34 <= w && ((e[3] - e[1]) * 1000) / k + 26 <= h) || SC.at(-1),
          [(e[0] + e[2]) / 2, (e[1] + e[3]) / 2]
        ];
      };
    let [sc, C] = fit(P);
    const [s2, c2] = fit([...P, xy(b)]);
    if (s2 <= sc * 2.1) [sc, C] = [s2, c2];
    const V = K.view(x, y, w, h, C, sc),
      A = V.X(xy(a)),
      B0 = V.X(xy(b)),
      t = Site.target(s),
      inB = B0[0] > x + 4 && B0[0] < x + w - 4 && B0[1] > y + 5 && B0[1] < y + h - 4;
    pp.clip(x, y, w, h);
    for (const { l } of Site.rows(s)) if (l !== t && !Site.far(s, l)) pp.path([l.raw.map(p => V.X([p[1], p[0]]))], { s: '#b3bcc6', w: 0.45 });
    pp.path([t.raw.map(p => V.X([p[1], p[0]]))], { f: '#ffd9a8', s: K.OR, w: 1.4, j: 0, a: 0.75 });
    let B = B0;
    if (!inB) {
      const d = [B0[0] - A[0], B0[1] - A[1]],
        f = Math.min(
          ...[
            [d[0], x + 6, x + w - 6, A[0]],
            [d[1], y + 8, y + h - 8, A[1]]
          ].map(([v, lo, hi, o]) => (v > 0 ? (hi - o) / v : v < 0 ? (lo - o) / v : 9))
        );
      B = [A[0] + d[0] * f, A[1] + d[1] * f];
    }
    for (const r of R) pp.path([[A, V.X(xy(r.p))]], { s: K.BL, w: 0.4 }, false);
    pp.path([[A, B]], { s: '#c2255c', w: 1, d: [4, 2.2] }, false);
    // 右回りの向き
    const r0 = R.reduce((m, r) => (r.h > 18 && (!m || r.h < m.h) ? r : m), null);
    if (r0) {
      const z = S.dir(a, b),
        n = Math.max(2, Math.ceil(r0.h / 4)),
        q = 9,
        L = Array.from({ length: n + 1 }, (_, i) => {
          const g = (z + (r0.h * i) / n) / deg;
          return [A[0] + Math.sin(g) * q, A[1] - Math.cos(g) * q];
        }),
        e = L[n],
        g = (z + r0.h) / deg,
        u = [Math.cos(g), Math.sin(g)],
        v = [Math.sin(g), -Math.cos(g)];
      pp.path([L], { s: '#c2255c', w: 0.7 }, false);
      pp.path(
        [[e, [e[0] - u[0] * 2.6 + v[0] * 1.1, e[1] - u[1] * 2.6 + v[1] * 1.1], [e[0] - u[0] * 2.6 - v[0] * 1.1, e[1] - u[1] * 2.6 - v[1] * 1.1]]],
        { f: '#c2255c' }
      );
    }
    const box = [],
      put = (n, p, z, c, b1) => {
        const W2 = pp.em(n, b1) * z * K.PT,
          H2 = z * K.PT;
        for (const d of [2.4, 4.4, 7, 10, 14])
          for (let k = 0; k < 16; k++) {
            const g = (k * Math.PI) / 8,
              X = p[0] + Math.cos(g) * (d + W2 / 2),
              Y = p[1] - Math.sin(g) * (d + H2 * 0.2),
              q = [X - W2 / 2 - 0.5, Y - H2 / 2 - 0.3, X + W2 / 2 + 0.5, Y + H2 / 2 + 0.3];
            if (
              q[0] < x + 1 ||
              q[2] > x + w - 1 ||
              q[1] < y + 1 ||
              q[3] > y + h - 1 ||
              box.some(o => q[0] < o[2] && q[2] > o[0] && q[1] < o[3] && q[3] > o[1])
            )
              continue;
            box.push(q);
            if (d > 5) pp.path([[p, [X, Y]]], { s: '#8895a3', w: 0.3 }, false);
            pp.text(n, X, Y, z, { al: 'c', b: b1, c, halo: '#ffffff', hw: 2 });
            return;
          }
      };
    for (const p of [A, B, ...R.map(r => V.X(xy(r.p)))]) box.push([p[0] - 1.3, p[1] - 1.3, p[0] + 1.3, p[1] + 1.3]);
    if (north) box.push([x + w - 18, y, x + w, y + 38]);
    box.push([x + w - 48, y + h - 9, x + w, y + h]);
    pp.path(
      [
        [
          [A[0], A[1] - 2.6],
          [A[0] + 2.3, A[1] + 1.6],
          [A[0] - 2.3, A[1] + 1.6]
        ]
      ],
      { f: '#ffffff', s: K.INK, w: 1.2, j: 0 }
    );
    pp.circle(A[0], A[1], 0.5, { f: K.INK });
    pp.circle(B[0], B[1], 1.3, { f: '#ffffff', s: '#c2255c', w: 1.1 });
    for (const r of R) {
      const p = V.X(xy(r.p));
      pp.circle(p[0], p[1], 0.8, { f: '#ffffff', s: K.INK, w: 0.9 });
    }
    put(`器械 ${a.n}`, A, 9.5, K.INK, true);
    put(`後視 ${b.n}${inB ? '' : `（${dist(a, b).toFixed(1)}m先）`}`, B, 9, '#a61e4d', true);
    for (const r of R) put(r.p.n, V.X(xy(r.p)), R.length > 24 ? 6.5 : 8.5, K.NAVY, true);
    if (north) K.north(pp, x + w - 9, y + 33, 0.85);
    const bm = [1, 2, 5, 10, 20, 50, 100, 200, 500].findLast(m => m * V.k <= 42) || 1;
    K.scalebar(pp, x + w - 5, y + h - 3, bm * V.k, bm);
    pp.unclip();
    K.frame(pp, x, y, w, h);
    return sc;
  };
  S.note = s =>
    s.fit === 'exact'
      ? 'この座標は、図面から読み取ったもの（図上測量）。境界標の本当の位置とは、数cm〜数十cmちがうことがある。さがすときの当たり用。'
      : '任意座標の図面なので、図面の中の点どうしだけで使える。現地で2点見つけたら、その2点を器械点と後視点にする。境界標の本当の位置とは、ずれることがある。';
  /** A4たて。点が多ければ続きの紙に */
  S.pdf = (s, a, b, R, set) =>
    Pdf.doc(`${s.title} 逆打ち表`, async pp => {
      const K = Pdf.kit,
        k = S.scale(s),
        N1 = 13,
        N2 = 32;
      for (let from = 0, pg = 0; !pg || from < R.length; pg++) {
        pp.page(210, 297);
        pp.path(
          [
            [
              [12, 9],
              [14.2, 9],
              [14.2, 23],
              [12, 23]
            ]
          ],
          { f: K.OR }
        );
        pp.text(Site.full(s, Site.target(s)), 17, 13, 15, { b: 1 });
        pp.text(pg ? '逆打ち表（続き）' : '逆打ち表', 17, 21, 10.5, { c: K.NAVY });
        const who = [set?.office, set?.author].filter(Boolean).join('　');
        pp.text([who && '作成：' + who, set?.date].filter(Boolean).join('　　'), 198, 13, 8.5, { al: 'r' });
        pp.text(s.cs, 198, 21, 8, { c: K.GR, al: 'r' });
        let y = 29;
        if (!pg) {
          y = K.table(
            pp,
            [
              ['器械点', a],
              ['後視点', b]
            ],
            12,
            y,
            7.4,
            10,
            [
              { h: '', w: 22, v: r => [r[0]], al: 'c' },
              { h: '点名', w: 48, v: r => [r[1].n], al: 'c' },
              { h: 'X', w: 36, v: r => r[1].X.toFixed(3), al: 'r' },
              { h: 'Y', w: 36, v: r => r[1].Y.toFixed(3), al: 'r' },
              { h: '後視の方向角', w: 26, v: r => (r[1] === b ? S.dms(S.dir(a, b)) : ''), al: 'c' },
              { h: '距離 m', w: 18, v: r => (r[1] === b ? dist(a, b).toFixed(3) : ''), al: 'r' }
            ],
            null,
            8
          );
          const z = S.fig(pp, s, a, b, R, 12, y + 5, 186, 112, true);
          pp.text(`縮尺 1/${z}`, 198, y + 120.6, 7.5, { al: 'r', c: K.GR });
          y += 126;
        }
        const Q = R.slice(from, from + (pg ? N2 : N1));
        from += Q.length;
        y = K.table(
          pp,
          Q,
          12,
          y,
          7.2,
          10.5,
          [
            { h: '点名', w: 34, v: r => [r.p.n], al: 'c' },
            { h: '水平角（右回り）', w: 38, v: r => S.dms(r.h), al: 'c' },
            { h: '水平距離 m', w: 26, v: r => r.d.toFixed(3), al: 'r' },
            { h: 'X', w: 32, v: r => r.p.X.toFixed(3), al: 'r' },
            { h: 'Y', w: 32, v: r => r.p.Y.toFixed(3), al: 'r' },
            { h: '確認・メモ', w: 24, v: () => '', al: 'c' }
          ],
          null,
          8.5
        );
        const T = [
          S.note(s),
          ...(k
            ? [
                `距離は平面直角座標の長さ。地上の長さは、縮尺係数 ${k.toFixed(6)} で割った値（50mで${Math.abs(50 / k - 50) < 0.001 ? '1mm未満の差' : `約${Math.round(Math.abs(50 / k - 50) * 1000)}mm${k < 1 ? '長い' : '短い'}`}）。`
              ]
            : []),
          '出典：登記所備付地図データ（法務省）を加工して作成'
        ].flatMap(t => {
          const o = [''];
          for (const ch of t) {
            if (pp.em(o.at(-1) + ch) * 7 * K.PT > 186) o.push('');
            o[o.length - 1] += ch;
          }
          return o;
        });
        T.forEach((t, i) => pp.text(t, 12, 291 - (T.length - 1 - i) * 3.9, 7, { c: K.GR }));
      }
    });
  return S;
})();
const stakeDlg = async s => {
  const P = Stake.pts(s),
    all = [...P.kp, ...P.own, ...P.adj],
    by = i => all.find(q => q.id === i),
    mem = Stake.sel.get(s.id) || {};
  let [a, b] = Stake.first(P);
  a = by(mem.a) || a;
  b = by(mem.b) && mem.b !== a.id ? by(mem.b) : b;
  let adj = !!mem.adj;
  const cv = h('canvas', { class: 'skf', role: 'img', 'aria-label': '器械点・後視点と、さがす点の図' }),
    tb = h('tbody'),
    sum = h('p', { class: 'note', role: 'status' }),
    box = h('div', { class: 'grid2' }),
    wh = h('div', { class: 'segs', role: 'group', 'aria-label': 'さがす点' });
  let R = [];
  const sel = (id, n, v, no, f) =>
    h(
      'label',
      { class: 'f' },
      n,
      h(
        'select',
        { id, onchange: e => f(by(e.target.value)) },
        [
          ['基準点（近い順）', P.kp, q => `${q.n}（${Math.round(q.d)}m）`],
          ['申請地の点', P.own, q => q.n],
          ['隣接の点', P.adj, q => `${q.n}（${q.l}）`]
        ]
          .filter(g => g[1].length)
          .map(([t, L, f2]) =>
            h(
              'optgroup',
              { label: t },
              L.filter(q => q !== no).map(q => h('option', { value: q.id, selected: q === v }, f2(q)))
            )
          )
      )
    );
  const draw = async () => {
    Stake.sel.set(s.id, { a: a.id, b: b.id, adj });
    R = Stake.calc(a, b, [...P.own, ...(adj ? P.adj : [])]);
    box.replaceChildren(
      sel('sk-a', '器械点（据える点）', a, null, q => {
        const o = a;
        a = q;
        if (b === q) b = o;
        draw();
      }),
      sel('sk-b', '後視点（0°に合わせる点）', b, a, q => {
        b = q;
        draw();
      })
    );
    wh.replaceChildren(
      ...[
        [false, '申請地の点'],
        [true, '隣接の点も']
      ].map(([v, n]) =>
        h(
          'button',
          {
            'aria-pressed': String(adj === v),
            disabled: v && !P.adj.length,
            onclick: () => {
              adj = v;
              draw();
            }
          },
          n
        )
      )
    );
    sum.replaceChildren(
      h('b', {}, `${a.n} に据えて、${b.n} を 0°00'00" に合わせる。`),
      `　後視までの距離 ${Math.hypot(a.X - b.X, a.Y - b.Y).toFixed(3)}m`
    );
    tb.replaceChildren(
      ...R.map(r => h('tr', {}, h('td', { class: 'l' }, h('b', {}, r.p.n)), h('td', {}, Stake.dms(r.h)), h('td', {}, r.d.toFixed(3))))
    );
    await document.fonts?.ready;
    if (!cv.isConnected) return;
    const px = cv.clientWidth || 600,
      W2 = Math.max(98, Math.min(186, px / 3.4)),
      H2 = W2 * 0.75;
    cv.width = Math.round(px * Math.min(3, Math.max(2, devicePixelRatio || 1)));
    cv.height = Math.round(cv.width * 0.75);
    const pp = new Pdf.CanvasPainter(() => cv.getContext('2d'));
    pp.page(W2, H2);
    Stake.fig(pp, s, a, b, R, 0.5, 0.5, W2 - 1, H2 - 1, true);
  };
  const rows = () => [
      ['器械点', '後視点', '点名', '水平角（右回り）', '度.分秒', '水平距離', '方向角', 'X', 'Y'],
      ...R.map(r => {
        const t = Stake.dms(r.h),
          [d, m, c] = t.match(/\d+/g);
        return [a.n, b.n, r.p.n, t, `${d}.${m}${c}`, r.d.toFixed(3), Stake.dms(r.t), r.p.X.toFixed(3), r.p.Y.toFixed(3)];
      })
    ],
    fn = x => `逆打ち表_${W.fname(`${s.city}${s.town}${s.lot}`)}_${W.fname(a.n)}.${x}`;
  dlg(
    '逆打ち表',
    [
      box,
      wh,
      sum,
      h(
        'div',
        { class: 'skw' },
        cv,
        h(
          'div',
          { class: 'scroll' },
          h(
            'table',
            { class: 'skt' },
            h('thead', {}, h('tr', {}, h('th', { class: 'l' }, '点'), h('th', {}, '水平角（右回り）'), h('th', {}, '水平距離 m'))),
            tb
          )
        )
      ),
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            class: 'btn go',
            onclick: e =>
              run(e.currentTarget, async say => saveFile(fn('pdf'), (await (say('文字のデータを読み込み中'), Stake.pdf(s, a, b, R, setOf()))).bytes))
          },
          ic('file'),
          'PDF（A4）'
        ),
        h('button', { class: 'btn', onclick: e => run(e.currentTarget, () => saveFile(fn('csv'), W.csv(rows()))) }, 'CSV'),
        h(
          'button',
          {
            class: 'btn',
            onclick: () =>
              copy(
                rows()
                  .slice(1)
                  .map(r => [r[2], r[3], r[5]].join('\t'))
                  .join('\n'),
                '角度と距離をコピーした'
              )
          },
          ic('copy'),
          'コピー'
        )
      ),
      h('p', { class: 'note' }, Stake.note(s)),
      Stake.scale(s) ? h('p', { class: 'note' }, `距離は平面直角座標の長さ。地上の長さは、縮尺係数 ${Stake.scale(s).toFixed(6)} で割った値。`) : null
    ],
    true
  );
  draw();
};
LOT_TOOLS.push({ o: 3, i: 'stake', n: '逆打ち表', f: stakeDlg });
