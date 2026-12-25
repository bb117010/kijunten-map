/* 現場をならべて1枚にしたPDF（コレクション）。形は全部同じ縮尺で描くので、大きさがそのままくらべられる */
const cardsPages = async (pp, J, { title, set, orthoOf, say }) => {
  const K = Pdf.kit,
    n = J.length,
    cols = n <= 3 ? n : n <= 6 ? 3 : 4,
    rowsN = n <= 3 ? 1 : 2,
    per = cols * rowsN,
    gap = 8,
    W0 = (396 - gap * (cols - 1)) / cols,
    H0 = n <= 3 ? 160 : 124,
    T = J.map(j => Site.target(j.s)),
    sum = T.reduce((q, t) => q + G.floor2(t.area), 0);
  // 任意座標の図面は、向きだけ地図にそろえる（大きさは元の座標のまま）
  const RT = T.map((t, i) => {
    const E = t.raw.map(p => [p[1], p[0]]),
      M =
        J[i].s.fit === 'exact' || !J[i].s.geo
          ? G.I
          : G.fit(
              E.map((p, k) => [p, t.ring[k]]),
              { scale: false }
            );
    return r => r.map(p => G.ap(M, [p[1], p[0]]));
  });
  const pw = Math.min(62, W0 * 0.5 - 2),
    bw = W0 - pw - 4,
    dim = T.map((t, i) => {
      const b = G.bbox(RT[i](t.raw));
      return [b[2] - b[0], b[3] - b[1]];
    }),
    sc =
      [50, 100, 200, 250, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 5000, 10000, 20000].find(q =>
        dim.every(d => (d[0] * 1000) / q <= bw - 7 && (d[1] * 1000) / q <= pw - 12)
      ) || 50000;
  const frameHead = p => {
    pp.page();
    pp.path(
      [
        [
          [12, 7],
          [14.2, 7],
          [14.2, 21],
          [12, 21]
        ]
      ],
      { f: K.OR }
    );
    pp.text(title, 17, 11, 17, { b: 1 });
    pp.text(`${n}か所・合計 ${G.m2(sum)} ㎡（${G.tsubo(sum)}坪）${n > per ? `　${p + 1} / ${Math.ceil(n / per)}` : ''}`, 17, 19, 10.5, { c: K.NAVY });
    const w = [set?.office, set?.author].filter(Boolean).join('　');
    if (w || set?.date) pp.text([w && '作成：' + w, set?.date].filter(Boolean).join('　　'), 408, 11, 9, { al: 'r' });
    pp.text(`オレンジの形は、どれも同じ縮尺 1/${G.fmt(sc, 0)}`, 408, 19, 8.5, { al: 'r', c: K.GR });
  };
  for (let i = 0; i < n; i++) {
    if (i % per === 0) frameHead(i / per);
    say?.(`${i + 1} / ${n} か所目を作成中`);
    await new Promise(r => setTimeout(r));
    const { s, data } = J[i],
      t = T[i],
      q = i % per,
      x = 12 + (q % cols) * (W0 + gap),
      y = 28 + Math.floor(q / cols) * (H0 + gap),
      d = data?.(t.i) || {},
      C = Site.center(t),
      ll = Site.ll(s, C),
      nm = J[i].name || `${s.town} ${t.n}`,
      zt = Math.min(13.5, (13.5 * (W0 - 2)) / Math.max(1, pp.em(nm, 1) * 13.5 * K.PT));
    pp.path(
      [
        [
          [x, y + 12.6],
          [x + W0, y + 12.6]
        ]
      ],
      { s: K.NAVY, w: 0.8 },
      false
    );
    pp.text(nm, x, y + 3.4, zt, { b: 1 });
    pp.text([s.city, J[i].name ? `${s.town} ${t.n}` : '', `${s.cs}`].filter(Boolean).join('・'), x, y + 9.4, 8, { c: K.GR });
    const b = G.bbox(t.ring),
      big = Math.max(b[2] - b[0], b[3] - b[1]),
      ps = [200, 250, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 5000, 10000].find(k => (big * 1000) / k <= pw * 0.52) || 20000,
      V = K.view(x, y + 15.5, pw, pw, [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], ps),
      im = s.geo && s.zone && (s.img || Pdf.live) ? await orthoOf(s, 'photo', V, 620).catch(() => null) : null;
    pp.clip(V.x, V.y, V.w, V.h);
    if (im) await pp.image(im, V.x, V.y, V.w, V.h);
    else {
      pp.path(
        [
          [
            [V.x, V.y],
            [V.x + V.w, V.y],
            [V.x + V.w, V.y + V.h],
            [V.x, V.y + V.h]
          ]
        ],
        { f: '#f4f1e8' }
      );
      K.basemap(pp, s, V);
    }
    for (const l of s.list) if (l !== t && K.vis(V, l.bb)) pp.path([l.ring.map(V.X)], { s: im ? '#ffffff' : '#9aa5b0', w: 0.4, a: im ? 0.7 : 1 });
    pp.path(
      [t.ring, ...t.holes].map(r => r.map(V.X)),
      { s: im ? '#3a1500' : '#ffffff', w: 3 }
    );
    pp.path(
      [t.ring, ...t.holes].map(r => r.map(V.X)),
      { s: im ? '#ff8a1f' : K.OR, w: 1.8 }
    );
    pp.unclip();
    K.frame(pp, V.x, V.y, V.w, V.h, K.INK, 0.6);
    const bx = x + pw + 4,
      by = y + 15.5,
      k = 1000 / sc,
      R0 = RT[i](t.raw),
      e = G.bbox(R0),
      mx = (e[0] + e[2]) / 2,
      my = (e[1] + e[3]) / 2,
      X = p => [bx + bw / 2 + (p[0] - mx) * k, by + (pw - 5) / 2 - (p[1] - my) * k],
      P = R0.map(X);
    pp.path(
      [
        [
          [bx, by],
          [bx + bw, by],
          [bx + bw, by + pw],
          [bx, by + pw]
        ]
      ],
      { f: '#faf8f2' }
    );
    pp.path([P, ...t.rawH.map(r => RT[i](r).map(X))], { f: '#ffd9a8', s: K.OR, w: 1.4, j: 0 });
    const m = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter(v => v * k <= bw * 0.4).pop() || 1,
      sx = bx + bw - 4 - m * k,
      sy = by + pw - 3;
    pp.path(
      [
        [
          [sx, sy - 1.2],
          [sx, sy],
          [sx + m * k, sy],
          [sx + m * k, sy - 1.2]
        ]
      ],
      { s: K.INK, w: 0.7 },
      false
    );
    pp.text(`${m}m`, sx + (m * k) / 2, sy - 2.7, 6.6, { al: 'c' });
    let yy = y + 15.5 + pw + 8.2;
    pp.text(`${G.m2(t.area)} ㎡`, x, yy, 19, { b: 1, c: '#9a3200' });
    pp.text(`${G.tsubo(t.area)} 坪`, x + pp.em(`${G.m2(t.area)} ㎡`, 1) * 19 * K.PT + 4, yy + 0.9, 12, {});
    yy += 8.6;
    const rd = [...new Set((s.rd || []).map(r => Site.roadText(r, true)).filter(Boolean))],
      L = [
        ['周長・角', `${G.fmt(t.per)} m・${t.raw.length}点`],
        ['まわり', `隣接 ${s.adj.length}筆`],
        ...(d.chimoku || d.toki ? [['登記', [d.chimoku, d.toki && `${d.toki} ㎡`].filter(Boolean).join('　')]] : []),
        ...(d.owner ? [['所有者', d.owner]] : []),
        ...(rd.length ? [['道路', rd.slice(0, 3).join('、')]] : []),
        ...(ll ? [['緯度・経度', `${ll[0].toFixed(6)}, ${ll[1].toFixed(6)}${s.fit === 'exact' ? '' : '（推定）'}`]] : [])
      ],
      qw = ll ? 21 : 0;
    for (const [a, v] of L.slice(0, n <= 3 ? 9 : 5)) {
      const z = Math.min(9, (9 * (W0 - 24 - qw)) / Math.max(1, pp.em(v) * 9 * K.PT));
      pp.text(a, x, yy, 7.6, { c: K.GR });
      pp.text(v, x + 20, yy, z);
      yy += 5.3;
    }
    if (ll) {
      K.qr(pp, Site.gurl(ll), x + W0 - 19, y + 15.5 + pw + 4.4, 19);
      pp.text('地図を開く', x + W0 - 9.5, y + 15.5 + pw + 25.6, 6.4, { al: 'c', c: K.GR });
    }
  }
  // あいた所に、大きさくらべ
  const used = n % per || per,
    S = J.map((j, i) => ({ n: j.name || `${j.s.town} ${T[i].n}`, a: T[i].area })).sort((a, b) => b.a - a.a),
    free = per - used;
  if (n > 1 && (free > 0 || n <= 3)) {
    const x = n <= 3 ? 12 : 12 + (used % cols) * (W0 + gap),
      y = n <= 3 ? 28 + H0 + 4 : 28 + Math.floor(used / cols) * (H0 + gap),
      w = n <= 3 ? 396 : W0,
      h = n <= 3 ? 90 : H0,
      rh = Math.min(15, (h - 20) / S.length),
      mx = S[0].a;
    pp.path(
      [
        [
          [x, y + 12.6],
          [x + w, y + 12.6]
        ]
      ],
      { s: K.NAVY, w: 0.8 },
      false
    );
    pp.text('大きさくらべ', x, y + 3.4, 13.5, { b: 1 });
    pp.text(`いちばん大きいのは ${S[0].n}。いちばん小さい所の ${G.fmt(S[0].a / S[S.length - 1].a, 1)}倍`, x, y + 9.4, 8, { c: K.GR });
    S.forEach((e, i) => {
      const yy = y + 18 + i * rh,
        z = Math.min(9, rh * 0.62);
      pp.text(e.n, x, yy, z);
      pp.path(
        [
          [
            [x, yy + rh * 0.28],
            [x + ((w - 34) * e.a) / mx, yy + rh * 0.28],
            [x + ((w - 34) * e.a) / mx, yy + rh * 0.62],
            [x, yy + rh * 0.62]
          ]
        ],
        { f: K.ORF, s: K.OR, w: 0.6, j: 0 }
      );
      pp.text(`${G.m2(e.a)} ㎡`, x + ((w - 34) * e.a) / mx + 2, yy + rh * 0.46, z, { b: 1 });
    });
  }
  pp.text(
    '面積・周長は、図上測量の座標から計算した値で、登記簿の地積や実測値ではない。　出典：登記所備付地図データ（法務省）、地理院タイル（国土地理院）を加工して作成',
    12,
    289.5,
    7,
    { c: K.GR }
  );
};
/** 現場の集まりを読みこむ */
const cardsJobs = async ids => {
  const out = [];
  for (const i of ids) {
    const s = i === A.sid && A.site ? A.site : buildSite(await rawSite(i), i),
      m = i === A.sid && A.ready ? A.data : await Store.list(`sites/${i}/lots`);
    out.push({ s, name: A.sites.get(i)?.name || '', data: q => m.get(q) || {} });
  }
  return out;
};
const cardsDlg = (ids, y) => {
  const t = h('input', { id: 'cd-t', value: Store.pref('cards') || `${y}年の現場`, autocomplete: 'off', maxlength: 40 });
  let r = null;
  const go = h(
    'button',
    {
      class: 'btn go',
      onclick: e =>
        run(e.currentTarget, async say => {
          const v = t.value.trim() || `${y}年の現場`;
          Store.pref('cards', v);
          const J = await cardsJobs(ids);
          r = await Pdf.doc(v, pp => cardsPages(pp, J, { title: v, set: setOf(), orthoOf: ortho, say }), say);
          await saveFile(`${W.fname(v)}_${ids.length}か所.pdf`, r.bytes);
          if (r.bad.length) dlg('PDFの確認', [h('p', {}, `PDFの字体にない字は〓にした：${r.bad.join('、')}`)]);
        })
    },
    'PDFを作る'
  );
  dlg('ならべて1枚のPDFにする', [
    h('p', {}, `${ids.length}か所の土地を、写真・形・面積のカードにしてならべる（A3）。形は全部同じ縮尺なので、大きさがそのままくらべられる。`),
    h('label', { class: 'f' }, '題名', t),
    h('div', { class: 'row' }, go)
  ]);
};
