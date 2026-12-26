/* 分筆の案： 申請地を「半分に」「120㎡ずつ」などで割る線を引いて、新しい点と面積を出す。SIMAとPDFに出せる。
   計算は、元の図面の座標のまま。新しい点は 1mm に丸めてから、丸めた座標で面積を計算し直す。
   保存する形 s.split = { i:申請地のID, m:'n'等しく/'a'面積で/'p'2点で, n:いくつに, a:面積, one:はじめの1つだけ, e:もとにする辺, k:'v'直角/'h'平行, r:反対側から, p:[[辺,はじめの点からのm],[…]] } */
const Split = (() => {
  const S = {},
    KANA = 'イロハニホヘトチリヌルヲワカヨタレソツネ',
    r3 = v => Math.round(v * 1000) / 1000,
    ar = P => {
      let a = 0;
      for (let i = 0; i < P.length; i++) {
        const p = P[i],
          q = P[(i + 1) % P.length];
        a += (p.Y - P[0].Y) * (q.X - P[0].X) - (q.Y - P[0].Y) * (p.X - P[0].X);
      }
      return Math.abs(a) / 2;
    },
    dist = (a, b) => Math.hypot(a.X - b.X, a.Y - b.Y);
  /** 申請地の点 */
  S.pts = s => {
    const t = Site.target(s);
    return t.raw.map((p, i) => ({ X: p[0], Y: p[1], q: t.ring[i], n: t.p[i] || `点${i + 1}` }));
  };
  S.edge = (s, i) => {
    const P = S.pts(s),
      a = P[i],
      b = P[(i + 1) % P.length];
    return a && { a, b, L: dist(a, b), n: `${a.n}–${b.n}` };
  };
  /** 辺が道に面しているか（見当）。 辺の番号 → true/false */
  S.road = s => {
    const m = new Map();
    for (const d of Sim.sides(s)) for (const e of d.E) m.set(e.a, e.hit > 0.3);
    return Site.target(s).ring.map(p => !!m.get(p));
  };
  /** はじめに使う辺： 道に面したいちばん長い辺。なければ、いちばん長い辺 */
  S.base = s => {
    const P = S.pts(s),
      R = S.road(s),
      L = P.map((p, i) => dist(p, P[(i + 1) % P.length]));
    let b = 0;
    L.forEach((v, i) => {
      if (v * (R[i] ? 100 : 1) > L[b] * (R[b] ? 100 : 1)) b = i;
    });
    return b;
  };
  S.def = s => ({ i: s.target, m: 'n', n: 2, a: 100, one: false, e: S.base(s), k: 'v', r: false });
  /** 辺 (a→b) の上の点。角に近ければ、その角を使う */
  const on = (a, b, f) => {
    const L = dist(a, b);
    if (f * L < 0.005) return a;
    if ((1 - f) * L < 0.005) return b;
    return {
      X: r3(a.X + (b.X - a.X) * f),
      Y: r3(a.Y + (b.Y - a.Y) * f),
      q: [a.q[0] + (b.q[0] - a.q[0]) * f, a.q[1] + (b.q[1] - a.q[1]) * f],
      n: '',
      at: [a, r3(L * f), b]
    };
  };
  /** 多角形（[{p:点, e:もとの辺の番号}…]）を、辺 i の上の点 A と、辺 j の上の点 B を結ぶ線で2つに分ける。e=-1 は、分ける線 */
  const join = L => {
    const o = [];
    for (const v of L)
      if (o.length && o[o.length - 1].p === v.p) o[o.length - 1] = v;
      else o.push(v);
    return o;
  };
  const divide = (V, i, A, j, B) => {
    if (i > j) [i, A, j, B] = [j, B, i, A];
    return [
      join([{ p: A, e: V[i].e }, ...V.slice(i + 1, j + 1), { p: B, e: -1 }]),
      join([{ p: B, e: V[j].e }, ...V.slice(j + 1), ...V.slice(0, i + 1), { p: A, e: -1 }])
    ];
  };
  const area = V => ar(V.map(v => v.p));
  /** 線 u=c（u は線に直角な向きの長さ）で切る。線が土地を2か所だけで横切るとき。 lo=手前 hi=むこう。新しい点は、もとの土地 P の辺の上にとる */
  const cutAt = (P, V, u, c) => {
    const X = [];
    V.forEach((v, i) => {
      const a = u(v.p) - c,
        w = V[(i + 1) % V.length],
        b = u(w.p) - c;
      if (a < 0 !== b < 0) {
        const p = P[v.e] || v.p,
          q = v.e >= 0 ? P[(v.e + 1) % P.length] : w.p,
          d = u(p) - c,
          g = u(q) - c,
          z = on(p, q, Math.max(0, Math.min(1, d / (d - g))));
        X.push([i, z]);
      }
    });
    if (X.length !== 2) return X.length > 2 ? 'many' : null;
    const [[i, A], [j, B]] = X;
    if (A === B) return null;
    const D2 = divide(V, i, A, j, B);
    if (D2.some(q => q.length < 3)) return null;
    D2.sort((p, q) => p.reduce((s, v) => s + u(v.p) - c, 0) - q.reduce((s, v) => s + u(v.p) - c, 0));
    return { lo: D2[0], hi: D2[1], A, B };
  };
  const half = (P, u, c) => {
    const o = [];
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length],
        a = u(p) - c,
        b = u(q) - c;
      if (a <= 0) o.push(p);
      if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
        const f = a / (a - b);
        o.push({ X: p.X + (q.X - p.X) * f, Y: p.Y + (q.Y - p.Y) * f });
      }
    });
    return o.length > 2 ? ar(o) : 0;
  };
  /** 案を計算する。 { L:[{n:イロハ, P:[点…], a:面積, per:まわりの長さ, rd:道に接する長さ}], N:[新しい点], X:[[点,点]…], T:もとの面積, err } */
  S.run = (s, o) => {
    const t = Site.target(s),
      P = S.pts(s),
      n0 = P.length,
      V0 = P.map((p, e) => ({ p, e })),
      T = ar(P),
      out = { L: [], N: [], X: [], T, err: '' },
      no = err => ({ ...out, err }),
      parts = [],
      f = q => [q.Y, q.X];
    if (t.rawH?.length) return no('まん中に別の筆がある土地は、分けられない');
    if (o.i !== s.target) return no('申請地が変わったので、作り直して');
    if (o.m === 'p') {
      const [[i, d1], [j, d2]] = o.p || [
          [0, 0],
          [1, 0]
        ],
        E = [S.edge(s, i), S.edge(s, j)];
      if (!E[0] || !E[1] || i === j) return no('2つの点は、ちがう辺の上にとって');
      if (!(d1 >= 0 && d2 >= 0 && d1 <= E[0].L + 0.001 && d2 <= E[1].L + 0.001))
        return no(`長さが辺より長い（${E[0].n} は ${E[0].L.toFixed(2)}m、${E[1].n} は ${E[1].L.toFixed(2)}m）`);
      const A = on(P[i], P[(i + 1) % n0], Math.min(1, d1 / E[0].L)),
        B = on(P[j], P[(j + 1) % n0], Math.min(1, d2 / E[1].L));
      if (A === B || dist(A, B) < 0.01) return no('2つの点が同じ場所になっている');
      if (
        !G.inside([(A.Y + B.Y) / 2, (A.X + B.X) / 2], P.map(f)) ||
        P.some((p, k) => {
          const q = P[(k + 1) % n0];
          return k !== i && k !== j && ![p, q].some(v => v === A || v === B) && G.crossing(f(A), f(B), f(p), f(q));
        })
      )
        return no('線が土地の外に出てしまう');
      const D2 = divide(V0, i, A, j, B);
      if (D2.some(q => q.length < 3 || area(q) < 0.01)) return no('この2点では分けられない');
      parts.push(...D2);
      out.X.push([A, B]);
    } else {
      const E = S.edge(s, o.e) || S.edge(s, 0),
        d = [(E.b.X - E.a.X) / E.L, (E.b.Y - E.a.Y) / E.L],
        w = o.k === 'h' ? [-d[1], d[0]] : d,
        sg = o.r ? -1 : 1,
        u = p => ((p.X - P[0].X) * w[0] + (p.Y - P[0].Y) * w[1]) * sg,
        U = P.map(u),
        lo = Math.min(...U),
        hi = Math.max(...U),
        want = o.m === 'a' ? +o.a : 0;
      let goal = [];
      if (o.m === 'a') {
        if (!(want > 0)) return no('面積を入れて');
        if (want >= T - 0.01) return no(`土地の面積（${G.m2(T)}㎡）より小さくして`);
        if (!o.one && T / want > 20) return no('細かすぎる。20個までにして');
        goal = Array.from({ length: o.one ? 1 : Math.floor(T / want + 1e-9) }, (_, k) => want * (k + 1)).filter(g => g < T - 0.01);
      } else {
        const n = Math.max(2, Math.min(20, Math.round(+o.n) || 2));
        goal = Array.from({ length: n - 1 }, (_, k) => (T * (k + 1)) / n);
      }
      let rest = V0;
      for (const g of goal) {
        let a = lo,
          b = hi;
        for (let k = 0; k < 60; k++) {
          const m = (a + b) / 2;
          if (half(P, u, m) < g) a = m;
          else b = m;
        }
        let c = (a + b) / 2,
          x = null;
        for (let k = 0; k < 60; k++) {
          x = cutAt(P, rest, u, c);
          if (!x || x === 'many' || !want || area(x.lo) >= want - 1e-7) break;
          c += 0.0004;
        } // 1mmに丸めても、頼んだ面積を下回らないように、少しずつ動かす
        if (x === 'many') return no('この向きだと、1本の線で土地が3つ以上に分かれてしまう。辺か向きを変えて');
        if (!x) return no('この向きでは分けられない。辺か向きを変えて');
        parts.push(x.lo);
        rest = x.hi;
        out.X.push([x.A, x.B]);
      }
      parts.push(rest);
    }
    // 新しい点の名前（P1、P2…）。もとの点に同じ形の名前があれば、別の頭文字にする
    const hd = ['P', 'N', 'B', 'Q'].find(c => !P.some(p => new RegExp(`^${c}\\d+$`).test(p.n))) || 'P',
      ref = S.edge(s, o.m === 'p' ? o.p[0][0] : o.e) || S.edge(s, 0),
      far = p => G.segDist(f(p), f(ref.a), f(ref.b));
    for (const l of out.X)
      for (const p of [...l].sort((a, b) => far(a) - far(b)))
        if (p.at && !p.n) {
          out.N.push(p);
          p.n = hd + out.N.length;
        }
    const rd = S.road(s);
    out.road = rd.some(Boolean);
    out.L = parts.map((V, i) => {
      const L = V.map((v, k) => dist(v.p, V[(k + 1) % V.length].p));
      return {
        n: KANA[i] || String(i + 1),
        P: V.map(v => v.p),
        a: area(V),
        per: L.reduce((x, y) => x + y, 0),
        rd: L.reduce((x, y, k) => x + (V[k].e >= 0 && rd[V[k].e] ? y : 0), 0)
      };
    });
    return out;
  };
  /** 新しい点が、どの辺のどこか */
  S.where = p => `${p.at[0].n}–${p.at[2].n} の線の上、${p.at[0].n} から ${p.at[1].toFixed(3)}m`;
  S.name = (s, l) => `${Site.target(s).n}(${l.n})`;
  const sname = (s, l) => {
    const n = Site.target(s).n;
    return `${/^[\d-]+$/.test(n) ? (n.includes('-') ? n.replace('-', '番') : n + '番') : n}(${l.n})`;
  };
  /** SIMA： 分けた筆と、同じ図面の隣接・まわりの筆 */
  S.sima = (s, R) => {
    const t = Site.target(s),
      rows = Site.rows(s)
        .map(r => r.l)
        .filter(l => l !== t && !Site.far(s, l)),
      C = G.centroid(t.raw),
      R0 = s.rad || 50;
    return W.sima({
      title: `${s.city}${t.o + t.c || s.town} ${t.n} 分筆案`,
      town: t.o + t.c || s.town,
      lots: [
        ...R.L.map(l => ({ n: sname(s, l), p: l.P.map(p => p.n), xy: l.P.map(p => [p.X, p.Y]) })),
        ...W.simaSort(rows, s.target).map(l => ({ n: l.n, p: l.p, xy: l.raw }))
      ],
      kp: s.kp.filter(([, x, y]) => Math.hypot(x - C[0], y - C[1]) <= R0).sort((a, b) => G.ncmp(a[0], b[0]))
    });
  };
  const COL = ['#ffd9a8', '#cfe3f7', '#d3efd9', '#f3d3e6', '#e6dcf7', '#f7efc3'];
  S.col = i => COL[i % COL.length];
  /* ---------- 地図に重ねる ---------- */
  S.draw = (m, c) => {
    const R = m.split;
    if (!R?.L.length) return;
    const ph = !MapView.flat(m.base),
      k = 1 / m.v.s,
      path = P => {
        c.beginPath();
        P.forEach((p, i) => (i ? c.lineTo(...p.q) : c.moveTo(...p.q)));
        c.closePath();
      };
    m.world(c);
    c.lineJoin = c.lineCap = 'round';
    R.L.forEach((l, i) => {
      path(l.P);
      c.globalAlpha = ph ? 0.5 : m.P === PAL.dark ? 0.34 : 0.8;
      c.fillStyle = S.col(i);
      c.fill();
    });
    c.globalAlpha = 1;
    for (const [w, col] of [
      [5, 'rgba(255,255,255,.95)'],
      [2.6, '#c2255c']
    ]) {
      c.strokeStyle = col;
      c.lineWidth = w * k;
      c.beginPath();
      for (const [a, b] of R.X) {
        c.moveTo(...a.q);
        c.lineTo(...b.q);
      }
      c.stroke();
    }
    m.px(c);
    const box = m.obox; // ここに置いた文字は、あとから出す地番や点名がよける
    for (const p of R.N) {
      const q = m.toPx(p.q);
      c.beginPath();
      c.arc(q[0], q[1], 4.2, 0, 7);
      c.fillStyle = '#fff';
      c.fill();
      c.strokeStyle = '#c2255c';
      c.lineWidth = 2;
      c.stroke();
      box.push([q[0] - 5, q[1] - 5, q[0] + 5, q[1] + 5]);
    }
    R.L.forEach((l, i) => {
      const g = G.pole(
          l.P.map(p => p.q),
          []
        ),
        q = m.toPx(g.p),
        big = g.d * m.v.s > 26;
      m.text(c, l.n, q[0], q[1] - (big ? 9 : 0), big ? 18 : 14, '#1d2733', 'rgba(255,255,255,.94)', true);
      if (big) m.text(c, `${G.m2(l.a)}㎡`, q[0], q[1] + 10, 13, '#1d2733', 'rgba(255,255,255,.94)', false);
      box.push(big ? [q[0] - 32, q[1] - 20, q[0] + 32, q[1] + 19] : [q[0] - 10, q[1] - 9, q[0] + 10, q[1] + 9]);
    });
    if (m.v.s > 2.4)
      for (const p of R.N) {
        const q = m.toPx(p.q),
          w = m.tw10(p.n, true) * 13;
        for (const [dx, dy] of [
          [w / 2 + 9, 0],
          [-w / 2 - 9, 0],
          [0, -14],
          [0, 15],
          [w / 2 + 6, -12],
          [-w / 2 - 6, -12],
          [w / 2 + 6, 13],
          [-w / 2 - 6, 13],
          [0, -24],
          [0, 25]
        ]) {
          const r = [q[0] + dx - w / 2, q[1] + dy - 7, q[0] + dx + w / 2, q[1] + dy + 7];
          if (box.some(b => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1])) continue;
          box.push(r);
          m.text(c, p.n, q[0] + dx, q[1] + dy, 13, ph ? '#ffd3e2' : '#a61e4d', ph ? 'rgba(8,16,24,.88)' : m.P.halo, true, 0, 3.4);
          break;
        }
      }
  };
  return S;
})();
/* ---------- 「分筆」のタブ（使っているときだけ出る） ---------- */
const splitOpen = s => {
  if (!A.ready) return;
  if (!s.split || s.split.i !== s.target) {
    s.split = Split.def(s);
    saveSite({ split: s.split });
  }
  A.tab = 'split';
  $('#body').scrollTop = 0;
  pick(s.target, false);
  if (A.tab !== 'split') A.tab = 'split';
  render();
  if (phone.matches) sheet('half');
  const b = G.bbox(Site.target(s).ring),
    m = Math.max(b[2] - b[0], b[3] - b[1]) * 0.13 + 1.2;
  map.fit([b[0] - m, b[1] - m, b[2] + m, b[3] + m], 6, 60);
};
PANEL.split = s => {
  const o = s.split,
    R = (Split.cur = Split.run(s, o)),
    E = Split.pts(s).map((_, i) => Split.edge(s, i)),
    rd = Split.road(s),
    t = Site.target(s),
    ng = !A.ready,
    set = p => {
      s.split = { ...s.split, ...p };
      saveSite({ split: s.split });
      render();
    },
    num = v => {
      const n = parseFloat(G.z2h(v ?? '').replace(/,/g, ''));
      return n >= 0 ? n : 0;
    };
  const seg = (label, L, cur, f) =>
      h(
        'div',
        { class: 'segs', role: 'group', 'aria-label': label },
        L.map(([k, n]) => h('button', { 'aria-pressed': String(cur === k), disabled: ng, onclick: () => f(k) }, n))
      ),
    edge = (id, cur, f, n) =>
      h(
        'label',
        { class: 'f' },
        n,
        h(
          'select',
          { id, disabled: ng, onchange: e => f(+e.target.value) },
          E.map((e, i) => h('option', { value: i, selected: i === cur }, `${e.n}　${e.L.toFixed(2)}m${rd[i] ? '　道の側' : ''}`))
        )
      ),
    inp = (id, v, f, n) =>
      h(
        'label',
        { class: 'f' },
        n,
        h('input', { id, inputmode: 'decimal', autocomplete: 'off', disabled: ng, value: v, onchange: e => f(num(e.target.value)) })
      );
  const p2 = o.p || [
    [o.e, r2(E[o.e].L / 2)],
    [far(o.e), r2(E[far(o.e)].L / 2)]
  ];
  function r2(v) {
    return Math.round(v * 100) / 100;
  }
  function far(i) {
    const c = e => [(e.a.X + e.b.X) / 2, (e.a.Y + e.b.Y) / 2];
    let b = 0,
      d = -1;
    E.forEach((e, k) => {
      const q = G.dist(c(e), c(E[i])) * Math.min(1, e.L / 3);
      if (k !== i && q > d) {
        d = q;
        b = k;
      }
    });
    return b;
  }
  const file = x => `分筆の案_${W.fname(`${s.city}${s.town}${s.lot}`)}.${x}`;
  return [
    h(
      'div',
      { class: 'lead' },
      h('h2', {}, '分筆の案'),
      h('p', { class: 'm2' }, G.m2(R.T), h('small', {}, ' ㎡')),
      h('p', {}, h('span', { class: 'pill t' }, '申請地'), ' ', t.n),
      h('p', {}, R.L.length ? `${R.L.length}つに分ける` : '')
    ),
    seg(
      '分け方',
      [
        ['n', '等しく'],
        ['a', '面積で'],
        ['p', '2点で']
      ],
      o.m,
      m => set({ m, ...(m === 'p' && !o.p ? { p: p2 } : {}) })
    ),
    o.m === 'n'
      ? h(
          'div',
          { class: 'step' },
          h('button', { 'aria-label': '1つ減らす', disabled: ng || o.n <= 2, onclick: () => set({ n: o.n - 1 }) }, ic('minus')),
          h('span', {}, o.n === 2 ? '半分に' : `${o.n}つに`),
          h('button', { 'aria-label': '1つ増やす', disabled: ng || o.n >= 20, onclick: () => set({ n: o.n + 1 }) }, ic('plus'))
        )
      : o.m === 'a'
        ? h(
            'div',
            { class: 'grid2', style: 'align-items:end' },
            inp('sp-a', o.a || '', a => set({ a }), '1つの面積 ㎡'),
            seg(
              'いくつ取るか',
              [
                [false, 'ずつ'],
                [true, '1つだけ']
              ],
              !!o.one,
              one => set({ one })
            )
          )
        : h(
            'div',
            { class: 'grid2' },
            ...[0, 1].flatMap(k => [
              edge('sp-e' + k, p2[k][0], e => set({ p: p2.map((q, i) => (i === k ? [e, r2(E[e].L / 2)] : q)) }), `${k ? 'むこう' : 'こちら'}の辺`),
              inp('sp-d' + k, p2[k][1], d => set({ p: p2.map((q, i) => (i === k ? [q[0], d] : q)) }), `${E[p2[k][0]].a.n} からの長さ m`)
            ])
          ),
    o.m === 'p'
      ? null
      : h(
          'div',
          { class: 'grid2', style: 'align-items:end' },
          edge('sp-e', o.e, e => set({ e }), 'もとにする辺'),
          seg(
            '線の向き',
            [
              ['v', '直角'],
              ['h', '平行']
            ],
            o.k,
            k => set({ k })
          )
        ),
    o.m === 'p'
      ? null
      : h(
          'label',
          { class: 'chk' },
          h('input', { type: 'checkbox', checked: !!o.r, disabled: ng, onchange: e => set({ r: e.target.checked }) }),
          '反対の端から取る'
        ),
    R.err ? h('p', { class: 'note', role: 'alert', style: 'border-left:4px solid var(--or);padding-left:11px;color:var(--ink)' }, R.err) : null,
    R.L.length
      ? h(
          'div',
          { class: 'scroll' },
          h(
            'table',
            {},
            h(
              'thead',
              {},
              h('tr', {}, h('th', { class: 'l' }, ''), h('th', {}, '面積 ㎡'), h('th', {}, '坪'), R.road ? h('th', {}, '道に接する') : null)
            ),
            h(
              'tbody',
              {},
              R.L.map((l, i) =>
                h(
                  'tr',
                  {},
                  h('td', { class: 'l' }, h('i', { class: 'cp', style: `background:${Split.col(i)}` }), h('b', {}, l.n)),
                  h('td', {}, h('b', {}, G.m2(l.a))),
                  h('td', {}, G.tsubo(l.a)),
                  R.road
                    ? h('td', {}, l.rd > 0.05 ? l.rd.toFixed(2) + 'm' : h('span', { style: 'color:var(--or);font-weight:700' }, '接しない'))
                    : null
                )
              )
            )
          )
        )
      : null,
    R.N.length ? h('h3', {}, '新しい点') : null,
    R.N.length
      ? h(
          'div',
          { class: 'scroll' },
          h(
            'table',
            {},
            h('thead', {}, h('tr', {}, h('th', { class: 'l' }, '点'), h('th', {}, 'X'), h('th', {}, 'Y'), h('th', { class: 'l' }, '場所'))),
            h(
              'tbody',
              {},
              R.N.map(p =>
                h(
                  'tr',
                  {},
                  h('td', { class: 'l' }, h('b', {}, p.n)),
                  h('td', {}, p.X.toFixed(3)),
                  h('td', {}, p.Y.toFixed(3)),
                  h('td', { class: 'l', style: 'white-space:nowrap' }, `${p.at[0].n}から${p.at[1].toFixed(3)}m（${p.at[2].n}へ）`)
                )
              )
            )
          )
        )
      : null,
    R.L.length
      ? h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn go',
              onclick: e =>
                run(e.currentTarget, () => {
                  const d = Split.sima(s, Split.run(s, s.split));
                  return LIVE ? saveFile(file('sim'), d) : saveFile(file('zip'), W.zip({ [file('sim')]: d }));
                })
            },
            ic('down'),
            'SIMA'
          ),
          h(
            'button',
            {
              class: 'btn',
              onclick: e =>
                run(e.currentTarget, async say => {
                  const r = await Pdf.make([{ s, data: D, over: [] }], ['split'], { set: setOf(), ortho, prog: say });
                  await saveFile(file('pdf'), r.bytes);
                })
            },
            ic('file'),
            'PDF'
          ),
          h(
            'button',
            {
              class: 'btn',
              onclick: () => copy(R.N.map(p => [p.n, p.X.toFixed(3), p.Y.toFixed(3)].join('\t')).join('\n'), '新しい点をコピーした'),
              disabled: !R.N.length
            },
            ic('copy'),
            '点をコピー'
          )
        )
      : null,
    h(
      'p',
      { class: 'note' },
      `図面の座標（図上測量）の上での案。新しい点は1mmに丸めて、丸めた座標で面積を計算している。${R.road ? '道に接する長さは、地図から見た見当。' : ''}`
    ),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          class: 'btn sm',
          disabled: ng,
          onclick: () => {
            s.split = null;
            Split.cur = null;
            saveSite({ split: null });
            A.tab = 'lot';
            render();
            toast('分筆の案を消した');
          }
        },
        ic('trash'),
        'この案を消す'
      )
    )
  ];
};
LOT_TOOLS.push({ o: 4, i: 'cut', n: '分筆の案', f: splitOpen });
/* ---------- PDFのページ ---------- */
{
  const can = Pdf.can;
  Pdf.can = (s, k) => (k === 'split' ? !!s.split && s.split.i === s.target && !Split.run(s, s.split).err : can(s, k));
  A.pages.add('split');
  Pdf.PAGES.split = [
    '分筆の案',
    async (pp, s, X) => {
      const K = Pdf.kit,
        R = Split.run(s, s.split),
        t = Site.target(s),
        xy = p => [p.Y, p.X],
        b = G.bbox(t.raw.map(p => [p[1], p[0]])),
        x = 12,
        y = 26,
        w = 256,
        H = 256,
        SC = [50, 100, 150, 200, 250, 300, 400, 500, 600, 1000, 1200, 2500, 5000],
        sc = SC.find(q => ((b[2] - b[0]) * 1000) / q + 44 <= w && ((b[3] - b[1]) * 1000) / q + 34 <= H) || 10000,
        V = K.view(x, y, w, H, [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], sc),
        XY = p => V.X(xy(p));
      pp.page();
      K.head(pp, s, '分筆の案', `縮尺 1/${sc}（A3・等倍で印刷）　${K.csT(s)}`, X.set);
      pp.clip(x, y, w, H);
      for (const { l } of Site.rows(s))
        if (l !== t && !Site.far(s, l)) {
          const r = l.raw.map(p => [p[1], p[0]]);
          if (K.vis(V, G.bbox(r))) {
            pp.path([r.map(V.X)], { s: '#9aa6b2', w: 0.5 });
            const g = G.pole(r, []),
              q = V.X(g.p);
            if (q[0] > x + 9 && q[0] < x + w - 9 && q[1] > y + 6 && q[1] < y + H - 6 && g.d * V.k > 3)
              pp.text(G.short(l.n), q[0], q[1], 9, { al: 'c', c: K.GR, halo: '#ffffff', hw: 1.8 });
          }
        }
      R.L.forEach((l, i) => pp.path([l.P.map(XY)], { f: Split.col(i), s: '#33414f', w: 0.4 }));
      pp.path([Split.pts(s).map(XY)], { s: K.OR, w: 1.9, j: 0 });
      for (const [a, c] of R.X) pp.path([[XY(a), XY(c)]], { s: '#c2255c', w: 1.6 }, false);
      const box = [],
        hit = q => box.some(o => q[0] < o[2] && q[2] > o[0] && q[1] < o[3] && q[3] > o[1]),
        put = (T, px, py, z, q) => {
          const W2 = pp.em(T, q.b) * z * K.PT,
            h2 = z * K.PT,
            r = [px - W2 / 2 - 0.4, py - h2 / 2 - 0.2, px + W2 / 2 + 0.4, py + h2 / 2 + 0.2];
          if (hit(r) || r[0] < x + 1 || r[2] > x + w - 1 || r[1] < y + 1 || r[3] > y + H - 1) return false;
          box.push(r);
          pp.text(T, px, py, z, { al: 'c', halo: '#ffffff', hw: 2, ...q });
          return true;
        };
      R.L.forEach((l, i) => {
        const g = G.pole(l.P.map(XY), []),
          z = Math.max(9, Math.min(20, g.d * 1.5));
        box.push([g.p[0] - z * 1.1, g.p[1] - z * 0.75, g.p[0] + z * 1.1, g.p[1] + z * 0.75]);
        pp.text(l.n, g.p[0], g.p[1] - z * 0.26, z, { b: 1, al: 'c' });
        pp.text(`${G.m2(l.a)}㎡`, g.p[0], g.p[1] + z * 0.3, z * 0.62, { al: 'c' });
      });
      if (Pdf.fig.north !== 'none') box.push([x + w - 19, y, x + w, y + 38]);
      box.push([x + w - 52, y + H - 10, x + w, y + H]);
      const all = [...new Map(R.L.flatMap(l => l.P).map(p => [p.X + ',' + p.Y, p])).values()];
      for (const p of all) {
        const q = XY(p);
        box.push([q[0] - 1, q[1] - 1, q[0] + 1, q[1] + 1]);
      }
      const C = G.centroid(t.raw.map(p => V.X([p[1], p[0]]))),
        seen = new Set();
      for (const p of [...R.N, ...all.filter(p => !p.at)]) {
        const q = XY(p),
          d = [q[0] - C[0], q[1] - C[1]],
          L = Math.hypot(...d) || 1,
          a0 = Math.atan2(d[1], d[0]),
          z = p.at ? 11 : 8.5;
        ok: for (const r of [4, 6, 9, 13])
          for (const g of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, 3.1]) {
            const e = (pp.em(p.n, 1) * z * K.PT) / 2,
              u = [Math.cos(a0 + g), Math.sin(a0 + g)];
            if (put(p.n, q[0] + u[0] * (r + e * Math.abs(u[0])), q[1] + u[1] * r, z, { b: 1, c: p.at ? '#a61e4d' : K.NAVY })) break ok;
          }
      }
      for (const l of R.L)
        l.P.forEach((p, k) => {
          const q = l.P[(k + 1) % l.P.length],
            id = [p, q]
              .map(e => e.X + ',' + e.Y)
              .sort()
              .join('|');
          if (seen.has(id)) return;
          seen.add(id);
          const a = XY(p),
            c = XY(q),
            L = G.dist(a, c),
            tx = Math.hypot(p.X - q.X, p.Y - q.Y).toFixed(2),
            wd = pp.em(tx) * 9 * K.PT;
          if (L < wd + 3) return;
          const an = (((((-Math.atan2(c[1] - a[1], c[0] - a[0]) * 180) / Math.PI + 90) % 180) + 180) % 180) - 90,
            n = [-(c[1] - a[1]) / L, (c[0] - a[0]) / L];
          for (const [f, sg] of [
            [0.5, 1],
            [0.5, -1],
            [0.35, 1],
            [0.65, 1],
            [0.35, -1],
            [0.65, -1]
          ]) {
            const m = [a[0] + (c[0] - a[0]) * f + n[0] * 2.4 * sg, a[1] + (c[1] - a[1]) * f + n[1] * 2.4 * sg],
              ca = Math.abs(Math.cos((an * Math.PI) / 180)),
              sa = Math.abs(Math.sin((an * Math.PI) / 180)),
              hw = (wd * ca + 3.2 * sa) / 2,
              hh = (wd * sa + 3.2 * ca) / 2,
              r = [m[0] - hw, m[1] - hh, m[0] + hw, m[1] + hh];
            if (hit(r)) continue;
            box.push(r);
            pp.text(tx, m[0], m[1], 9, { al: 'c', rot: an, halo: '#ffffff', hw: 1.7 });
            return;
          }
        });
      for (const p of all) {
        const q = XY(p);
        pp.circle(q[0], q[1], p.at ? 1 : 0.65, { f: '#ffffff', s: p.at ? '#c2255c' : K.INK, w: p.at ? 1.2 : 0.8 });
      }
      K.north(pp, x + w - 9, y + 33);
      const bm = [1, 2, 5, 10, 20, 50, 100, 200].findLast(m => m * V.k <= 46) || 1;
      K.scalebar(pp, x + w - 5, y + H - 3.4, bm * V.k, bm);
      pp.unclip();
      K.frame(pp, x, y, w, H);
      const x0 = 276;
      pp.text(`${t.n}　${G.m2(R.T)} ㎡ を ${R.L.length}つに`, x0, 29, 14, { b: 1 });
      let ye = K.table(
        pp,
        R.L,
        x0,
        34,
        8,
        11,
        [
          { h: '', w: 18, v: l => [l.n], al: 'c' },
          { h: '面積', w: 38, v: l => [G.m2(l.a) + ' ㎡'], al: 'r' },
          { h: '坪', w: 24, v: l => G.tsubo(l.a), al: 'r' },
          { h: 'まわり', w: 24, v: l => G.fmt(l.per) + ' m', al: 'r' },
          { h: '道に接する', w: 28, v: l => (!R.road ? '' : l.rd > 0.05 ? l.rd.toFixed(2) + ' m' : '接しない'), al: 'r' }
        ],
        l => Split.col(R.L.indexOf(l)),
        8.6
      );
      pp.text(
        `合計 ${G.fmt(
          R.L.reduce((q, l) => q + l.a, 0),
          4
        )} ㎡（分ける前 ${G.fmt(R.T, 4)} ㎡）`,
        x0,
        ye + 4,
        7.4,
        { c: K.GR }
      );
      ye += 13;
      if (R.N.length) {
        pp.text('新しい点', x0, ye, 11.5, { b: 1 });
        ye = K.table(
          pp,
          R.N.slice(0, 20),
          x0,
          ye + 4.6,
          7.4,
          9.6,
          [
            { h: '点名', w: 18, v: p => [p.n], al: 'c' },
            { h: 'X', w: 30, v: p => p.X.toFixed(3), al: 'r' },
            { h: 'Y', w: 30, v: p => p.Y.toFixed(3), al: 'r' },
            { h: '場所', w: 54, v: p => `${p.at[0].n}→${p.at[2].n}　${p.at[0].n}から${p.at[1].toFixed(3)}m`, al: 'l' }
          ],
          null,
          8.4
        );
      }
      const nt = [
        '図上での検討用の案。境界の確認・測量・登記の前のもの。',
        `座標は${s.cs}（図上測量）。新しい点は1mmに丸めて、その座標で面積を計算。`,
        ...(R.road ? ['「道に接する」は、筆の種類と今の地図から見た見当。'] : []),
        K.SRC(s, 'none')
      ];
      nt.forEach((q, i) => pp.text(q, x0, 282 - (nt.length - 1 - i) * 4.4, 7.4, { c: K.GR }));
      // 続き： 1つずつの求積表
      let cx = 12,
        cy = 0;
      const WD = 188,
        spec = [
          { h: '点', w: 10, v: r => [r.i], al: 'c' },
          { h: '点名', w: 26, v: r => r.p.n, al: 'c' },
          { h: 'X', w: 30, v: r => r.p.X.toFixed(3), al: 'r' },
          { h: 'Y', w: 30, v: r => r.p.Y.toFixed(3), al: 'r' },
          { h: '辺長 m', w: 20, v: r => r.L.toFixed(3), al: 'r' },
          { h: 'Yn+1−Yn-1', w: 28, v: r => r.dy.toFixed(3), al: 'r' },
          { h: 'Xn×(Yn+1−Yn-1)', w: 44, v: r => G.fmt(r.pr, 6), al: 'r' }
        ];
      const next = () => {
        pp.page();
        K.head(pp, s, '分筆の案　座標求積表', K.csT(s), X.set);
        cx = 12;
        cy = 29;
      };
      next();
      for (const l of R.L) {
        const n = l.P.length,
          Q = l.P.map((p, i) => {
            const a = l.P[(i - 1 + n) % n],
              c = l.P[(i + 1) % n],
              dy = Math.round((c.Y - a.Y) * 1000) / 1000;
            return { i: i + 1, p, L: Math.hypot(c.X - p.X, c.Y - p.Y), dy, pr: Math.round(p.X * dy * 1e6) / 1e6 };
          }),
          tot = Q.reduce((q, r) => q + r.pr, 0),
          rh = Math.min(7.4, 220 / (n + 1)),
          need = 4.6 + rh * (n + 1) + 12 + 8;
        if (cy + need > 284 && cy > 30) {
          if (cx < 100) {
            cx = 208;
            cy = 29;
          } else next();
        }
        pp.text(`${Split.name(s, l)}`, cx, cy, 11.5, { b: 1 });
        let e = K.table(pp, Q, cx, cy + 4.6, rh, Math.min(9.4, rh * 1.27), spec, null, 7.8);
        for (const [a, c, k] of [
          ['合計（倍面積）の半分', G.fmt(Math.abs(tot) / 2, 6) + ' ㎡', 0],
          ['面積（小数2位未満切捨て）', G.m2(Math.abs(tot) / 2) + ' ㎡', 1]
        ]) {
          pp.path(
            [
              [
                [cx, e],
                [cx + WD, e],
                [cx + WD, e + 6.4],
                [cx, e + 6.4]
              ]
            ],
            { f: k ? '#ffe8cc' : '#f5f7fa', s: '#aab4c0', w: 0.4, j: 0 }
          );
          pp.text(a, cx + WD - 50, e + 3.3, 8.6, { al: 'r', b: k });
          pp.text(c, cx + WD - 1.8, e + 3.3, k ? 10 : 8.6, { al: 'r', b: k });
          e += 6.4;
        }
        cy = e + 12;
      }
    }
  ];
}
