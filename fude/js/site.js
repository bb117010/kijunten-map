/* 現場データの組み立てと、いろいろな形での取り出し。
   筆 L = { i:ID, n:地番, o,c:大字・丁目, s:図面番号, k:種類, raw:[[X,Y]…]元の座標, p:[点名…],
            ring:[[x,y]…] 地図の座標（現場の中心からのm、x=東 y=北）, holes, area, per } */
const Site = {};
(() => {
  const pairs = f => {
    const o = [];
    for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]);
    return o;
  };
  const swap = r => r.map(p => [p[1], p[0]]);
  /** 保存してある形 → 使う形 */
  Site.build = j => {
    const s = {
      ...j,
      adj: [...j.adj],
      near: [...j.near],
      geo: j.fit !== 'none',
      T: j.T || G.I,
      notes: j.notes || [],
      kp: j.kp || [],
      over0: j.over || [],
      roads: j.roads || []
    };
    s.list = j.lots.map(r => {
      const raw = pairs(r.r),
        L = { i: r.i, n: r.n, o: r.o || '', c: r.c || '', s: r.s || '', k: r.k || 'lot', raw, p: r.p || [], rawH: (r.h || []).map(pairs) };
      L.en = r.w ? pairs(r.w) : swap(raw);
      L.enH = r.wh ? r.wh.map(pairs) : L.rawH.map(swap);
      if (r.j) {
        L.join = pairs(r.j);
        L.jp = r.jp;
      }
      if (r.b !== undefined) L.b = r.b;
      if (r.u) L.u = r.u;
      L.area = G.area(swap(raw), L.rawH.map(swap));
      L.per = G.perim(raw);
      return L;
    });
    delete s.lots;
    s.by = new Map(s.list.map(l => [l.i, l]));
    Site.names(s);
    Site.place(s);
    return s;
  };
  /* ---------- 申請地の点名（K1、K2…） ----------
     s.pn = { h:頭の文字, d:1 左回り / -1 右回り, n:はじめの番号, i:始まりの点（元の並びで何番目か。なければ左上の点） }。なければ元の点名のまま。
     付け直すときは、申請地の並びもその順にそろえる（求積表やSIMAが K1、K2… と続くように）。同じ場所の点は、となりの筆でも同じ名前にする */
  const ptKey = p => p[0].toFixed(3) + ',' + p[1].toFixed(3);
  Site.pnText = (pn, k) => `${pn.h ?? 'K'}${(pn.n ?? 1) + k}`;
  Site.names = s => {
    const t = s.by.get(s.target),
      N = t?.raw.length,
      pn = s.pn;
    if (!N) return;
    t.oi = t.raw.map((_, i) => i);
    if (!pn) return;
    let i0 = pn.i;
    if (!(i0 >= 0 && i0 < N)) {
      i0 = 0;
      t.en.forEach((p, i) => {
        const q = t.en[i0];
        if (p[1] - p[0] > q[1] - q[0]) i0 = i;
      });
    }
    const st = (G.sarea(t.en) > 0 ? 1 : -1) * (pn.d === -1 ? -1 : 1),
      od = t.raw.map((_, k) => (((i0 + st * k) % N) + N) % N),
      re = a => a && od.map(i => a[i]);
    Object.assign(t, { oi: od, raw: re(t.raw), en: re(t.en), p0: re(t.p) });
    if (t.join) {
      t.join = re(t.join);
      t.jp = re(t.jp);
    }
    const M = new Map(t.raw.map((p, k) => [ptKey(p), Site.pnText(pn, k)])),
      put = (xy, p) => {
        let q = p;
        xy.forEach((c, i) => {
          const n = M.get(ptKey(c));
          if (n) {
            if (q === p) q = [...p];
            q[i] = n;
          }
        });
        return q;
      };
    // まわりの筆に、もとから同じ名前の別の点があれば控えておく（画面で知らせる）
    const nm = new Set(M.values()),
      dup = new Set();
    for (const i of [...s.adj, ...s.near]) {
      const l = s.by.get(i);
      if (l && l !== t)
        l.raw.forEach((c, k) => {
          if (nm.has(l.p[k]) && !M.has(ptKey(c))) dup.add(l.p[k]);
        });
    }
    for (const [n] of s.kp) if (nm.has(n)) dup.add(n);
    s.pnDup = [...dup].sort(G.ncmp);
    t.p = t.raw.map(p => M.get(ptKey(p)));
    for (const l of s.list) {
      if (l === t) continue;
      if (!Site.far(s, l)) l.p = put(l.raw, l.p);
      if (l.join) l.jp = put(l.join, l.jp);
    }
  };
  /** 筆の位置合わせ T を反映して、地図上の座標を作り直す */
  Site.place = s => {
    const [ox, oy] = s.c,
      f = r =>
        r.map(p => {
          const q = s.T === G.I ? p : G.ap(s.T, p);
          return [q[0] - ox, q[1] - oy];
        });
    for (const l of s.list) {
      l.ring = f(l.en);
      l.holes = l.enH.map(f);
      l.bb = G.bbox(l.ring);
      l.lab = null;
      l.path = null;
    }
    s.kpl = s.kp.map(([n, x, y]) => {
      const q = G.ap(s.T, [y, x]);
      return { n, x: q[0] - ox, y: q[1] - oy, X: x, Y: y };
    });
    Site.putRoads(s);
    s.ver = (s.ver || 0) + 1;
  };

  /* ---------- 道路の路線名 ----------
     保存する形 { i, x, y, a, k:種別, n:路線名, w:幅員, s:出どころ }。x,y は [E,N]、a は東から左まわりの度。筆の位置合わせをすると一緒に動く */
  const half = a => ((((a + 90) % 180) + 180) % 180) - 90;
  Site.putRoads = s => {
    const t = (Math.atan2(s.T[1], s.T[0]) * 180) / Math.PI;
    s.rd = (s.roads || []).map(r => {
      const q = G.ap(s.T, [r.x, r.y]);
      return { ...r, q: [q[0] - s.c[0], q[1] - s.c[1]], ra: half((r.a || 0) + t) };
    });
  };
  /** 図に出す文字。short なら幅員なし。路線名がまだなら空 */
  Site.roadText = (r, short) => {
    const n = String(r.n || '').trim(),
      w = String(r.w || '').trim();
    if (!n) return '';
    const k = r.k && r.k !== 'その他' && !n.includes(r.k) ? r.k + (/^[\d０-９]/.test(n) ? '' : ' ') : '';
    return k + n + (w && !short ? `（幅員${w}${/[\d０-９]$/.test(w) ? 'm' : ''}）` : '');
  };
  /** その筆の上に置いた路線名 */
  Site.roadOf = (s, l) => {
    const r = (s.rd || []).find(r => r.n && G.inPoly(r.q, l.ring, l.holes));
    return r ? Site.roadText(r, true) : '';
  };
  /** 申請地から見た向きと距離 */
  Site.roadSide = (s, r) => {
    const T = Site.target(s),
      c = Site.center(T),
      d = [r.q[0] - c[0], r.q[1] - c[1]],
      a = (Math.atan2(d[0], d[1]) * 180) / Math.PI;
    return ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(((a + 360) % 360) / 45) % 8];
  };
  /** 今の地図の建物が、この筆にかかっている面積から見た現況 */
  Site.bldg = l => (l.b === undefined ? '' : l.b < 5 ? '建物なし' : l.b < 15 ? '' : `建物あり（約${l.b}㎡）`);
  Site.label = l => (l.lab ||= G.pole(l.ring, l.holes));
  Site.target = s => s.by.get(s.target);
  Site.isAdj = (s, l) => s.adj.includes(l.i);
  Site.role = (s, l) => (l.i === s.target ? 't' : s.adj.includes(l.i) ? 'a' : 'o');
  /** 申請地と隣接 → 周辺、の順に並べた一覧（番号つき） */
  Site.rows = s => {
    const t = [],
      a = [],
      o = [],
      seen = new Set();
    for (const i of [s.target, ...s.adj, ...s.near]) {
      const l = s.by.get(i);
      if (!l || seen.has(i)) continue;
      seen.add(i);
      (i === s.target ? t : s.adj.includes(i) ? a : o).push(l);
    }
    return [...t, ...a, ...o].map((l, k) => ({ no: k + 1, l, role: Site.role(s, l) }));
  };
  Site.far = (s, l) => {
    const t = Site.target(s);
    if (s.fit === 'exact' || !t.s || !l.s || l.s === t.s) return false;
    const a = t.s.split('・');
    return !l.s.split('・').some(q => a.includes(q));
  };
  /** 申請地と接する長さの見せ方 */
  Site.touch = (s, l) => {
    const t = Site.target(s);
    if (l === t) return null;
    if (Site.far(s, l)) return { m: 0, t: '道・水路ごし' };
    const P = [t.raw, ...t.rawH],
      Q = [l.raw, ...l.rawH];
    let m = 0;
    for (const a of P) for (const b of Q) m += G.contact(a, b);
    return m > 0.005 ? { m, t: m.toFixed(2) + ' m' } : G.lotDist(P, Q) < 0.01 ? { m: 0, t: '角の点だけ' } : { m: 0, t: '接していない' };
  };
  /** 申請地と接している線（地図の座標） */
  Site.seam = (s, l) => {
    const t = Site.target(s);
    if (l === t || Site.far(s, l)) return [];
    const g = [],
      R = t.ring;
    for (const b of [l.raw, ...l.rawH]) G.contact(t.raw, b, 0.004, g);
    return g.map(([i, u, v]) => {
      const a = R[i],
        b = R[(i + 1) % R.length],
        f = k => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      return [f(u), f(v)];
    });
  };
  /** 地図の座標（中心からのm） → 緯度経度 */
  Site.ll = (s, p) => (s.geo && s.zone ? G.xy2ll(p[1] + s.c[1], p[0] + s.c[0], s.zone) : null);
  Site.gurl = ll => `https://www.google.com/maps/search/?api=1&query=${ll[0].toFixed(6)},${ll[1].toFixed(6)}`;
  Site.center = l => {
    const c = G.centroid(l.ring);
    return G.inPoly(c, l.ring, l.holes) ? c : Site.label(l).p;
  };
  /** 申請地の中心（円の中心） */
  Site.tc = s => G.centroid(Site.target(s).ring);
  Site.full = (s, l) => `${s.city}${s.town} ${l.n}`;

  /* ---------- ファイルに書き出す ---------- */
  Site.sima = (s, mode) => {
    const rows = Site.rows(s).map(r => r.l),
      t = Site.target(s),
      use = mode === 'raw' ? rows.filter(l => !Site.far(s, l)) : rows,
      L = mode === 'raw' ? W.simaSort(use, s.target) : use;
    const lots = L.map(l =>
      mode === 'map'
        ? { n: l.n, p: l.p, xy: l.ring.map(p => [p[1] + s.c[1], p[0] + s.c[0]]) }
        : mode === 'join' && l.join
          ? { n: l.n, p: l.jp, xy: l.join }
          : { n: l.n, p: l.p, xy: l.raw }
    );
    const C = G.centroid(swap(t.raw)),
      town = t.o + t.c || s.town,
      R0 = s.rad || 50,
      tail = { join: ' 別図面も合成(推定位置)', map: ` 公共座標${s.zone}系に合わせた推定` }[mode] || '';
    const kp =
      mode === 'join'
        ? []
        : mode === 'map'
          ? s.kpl.filter(k => G.dist([k.x, k.y], Site.tc(s)) <= R0).map(k => [k.n, k.y + s.c[1], k.x + s.c[0]])
          : s.kp.filter(([, x, y]) => Math.hypot(y - C[0], x - C[1]) <= R0);
    return W.sima({ title: `${s.city}${town} ${t.n}${tail}`, town, lots, kp: kp.sort((a, b) => G.ncmp(a[0], b[0])) });
  };
  /** いまの位置が、どうやって決まったものか */
  Site.pos = s => (s.rough ? 'おおよその場所に置いただけで、位置合わせはまだ。' : s.T !== G.I ? '位置合わせで決めた推定位置。' : s.fitNote || '');
  Site.simaFiles = s => {
    const b = W.fname(`${s.city}${s.town}${s.lot}`),
      t = Site.target(s),
      far = Site.rows(s).some(r => Site.far(s, r.l)),
      out = [];
    out.push({ k: 'raw', name: b + '.sim', label: far ? `元の座標（${t.n}と同じ図面の筆）` : '元の座標', data: () => Site.sima(s, 'raw') });
    if (s.list.some(l => l.join))
      out.push({
        k: 'join',
        name: b + '_別図面も合成.sim',
        label: '元の座標（別図面の筆もくっつけた版・位置は推定）',
        data: () => Site.sima(s, 'join')
      });
    if (s.geo && !s.rough && (s.fit !== 'exact' || s.T !== G.I))
      out.push({
        k: 'map',
        name: `${b}_公共座標${s.zone}系に合わせた推定.sim`,
        label: `公共座標${s.zone}系に合わせた推定（CADで1/2500に重ねる用）`,
        data: () => Site.sima(s, 'map')
      });
    return out;
  };
  const memo = (d, l) => d?.(l.i) || {};
  Site.kml = (sites, info) =>
    W.kml(
      sites
        .filter(s => s.geo && s.zone)
        .map(s => ({
          title: s.title,
          note: `${s.city}${s.town} ${s.lot}\n${Site.pos(s)}\n出典：登記所備付地図データ（法務省）を加工して作成`,
          ll: Site.ll(s, Site.center(Site.target(s))),
          lots: Site.rows(s).map(({ l, role }) => {
            const m = memo(info?.(s), l),
              f = r => r.map(p => Site.ll(s, p));
            return {
              n: G.short(l.n),
              role: role === 'o' && l.k !== 'lot' ? 'r' : role,
              rings: [f(l.ring), ...l.holes.map(f)],
              label: Site.ll(s, Site.label(l).p),
              desc: [
                `面積 ${G.m2(l.area)}㎡（${G.tsubo(l.area)}坪）`,
                m.chimoku && `地目 ${m.chimoku}`,
                m.owner && `所有者 ${m.owner}`,
                '図上測量の座標から計算した値'
              ]
                .filter(Boolean)
                .join('\n')
            };
          }),
          kp: s.kpl.filter(k => G.dist([k.x, k.y], Site.tc(s)) < 110).map(k => ({ n: k.n, ll: Site.ll(s, [k.x, k.y]) })),
          rd: s.rd.map(r => ({ n: Site.roadText(r), ll: Site.ll(s, r.q) })).filter(r => r.n)
        })),
      sites.length > 1 ? '筆マップ' : sites[0].title
    );
  Site.dxf = s => {
    const [ox, oy] = s.c,
      f = r => r.map(p => [p[0] + ox, p[1] + oy]),
      it = [],
      La = [
        ['申請地', 30],
        ['隣接', 5],
        ['周辺筆', 8],
        ['地番', 7],
        ['筆界点', 1],
        ['点番名', 1],
        ['基準点', 4],
        ['道路名', 3],
        ['地図_建物', 33],
        ['地図_道路', 9],
        ['地図_水路', 150]
      ];
    for (const { l, role } of Site.rows(s)) {
      const y = { t: '申請地', a: '隣接', o: '周辺筆' }[role];
      it.push({ layer: y, poly: f(l.ring), closed: true });
      for (const h of l.holes) it.push({ layer: y, poly: f(h), closed: true });
      const p = f([Site.label(l).p])[0];
      it.push({ layer: '地番', text: l.n, x: p[0], y: p[1], h: role === 't' ? 1.8 : 1.2 });
    }
    const seen = new Set();
    for (const { l } of Site.rows(s))
      f(l.ring).forEach((p, i) => {
        const k = p.map(v => v.toFixed(3)).join();
        if (seen.has(k)) return;
        seen.add(k);
        it.push({ layer: '筆界点', point: p });
        if (l.p[i]) it.push({ layer: '点番名', text: l.p[i], x: p[0], y: p[1] + 0.45, h: 0.4 });
      });
    for (const k of s.kpl)
      if (G.dist([k.x, k.y], Site.tc(s)) < 110) {
        it.push({ layer: '基準点', point: [k.x + ox, k.y + oy] }, { layer: '基準点', text: k.n, x: k.x + ox, y: k.y + oy + 1, h: 0.8 });
      }
    for (const r of s.rd) {
      const t = Site.roadText(r);
      if (t) it.push({ layer: '道路名', text: t, x: r.q[0] + ox, y: r.q[1] + oy, h: 1.2, rot: r.ra });
    }
    if (s.base) {
      const near = r => r.some(p => G.dist([p[0] - ox, p[1] - oy], Site.tc(s)) < 160);
      for (const [k, y, c] of [
        ['bldg', '地図_建物', 1],
        ['shed', '地図_建物', 1],
        ['road', '地図_道路', 0],
        ['water', '地図_水路', 0]
      ])
        for (const b of s.base[k])
          for (const r of Array.isArray(b[0]) ? b : [b]) {
            const q = pairs(r);
            if (near(q)) it.push({ layer: y, poly: q, closed: !!c });
          }
    }
    return W.dxf(La, it);
  };
  const TACHI = { req: '依頼中', set: '日程決定', done: '済', na: '不要' };
  Site.TACHI = TACHI;
  Site.csv = s =>
    W.csv([
      [
        '番号',
        '区分',
        '地番',
        '点順',
        '点名',
        'X',
        'Y',
        '次の点までの長さ',
        ...(s.geo && s.zone ? [`地図X(${s.zone}系)`, `地図Y(${s.zone}系)`, '緯度', '経度'] : [])
      ],
      ...Site.rows(s).flatMap(({ no, l, role }) =>
        l.raw.map((p, i) => {
          const q = l.raw[(i + 1) % l.raw.length],
            g = l.ring[i],
            ll = Site.ll(s, g);
          return [
            no,
            { t: '申請地', a: '隣接', o: '周辺' }[role],
            l.n,
            i + 1,
            l.p[i] || '',
            p[0].toFixed(3),
            p[1].toFixed(3),
            Math.hypot(q[0] - p[0], q[1] - p[1]).toFixed(3),
            ...(ll ? [(g[1] + s.c[1]).toFixed(3), (g[0] + s.c[0]).toFixed(3), ll[0].toFixed(8), ll[1].toFixed(8)] : [])
          ];
        })
      )
    ]);
  /** Excel： 筆一覧・求積表・座標 */
  Site.xlsx = (s, info) => {
    const d = info || (() => ({})),
      R_ = Site.rows(s),
      t = Site.target(s),
      a1 = [],
      h = [
        '番号',
        '区分',
        '地番',
        '地目',
        '所有者',
        '面積（㎡）',
        '坪',
        '登記地積（㎡）',
        '差（㎡）',
        '接する長さ（m）',
        '立会',
        '立会日',
        'メモ',
        '今の地図の建物',
        '所有者の住所',
        '実測（㎡）',
        '実測と登記の差（㎡）',
        `公差 ${s.tol || '甲二'}（±㎡）`,
        '判定'
      ].map(v => ({ v, s: 'h' })),
      [ta, tb] = G.TOL[s.tol || '甲二'];
    a1.push(
      [{ v: `${s.city}${s.town} ${s.lot}　筆一覧`, s: 'title' }],
      [{ v: '面積は図上測量の座標から計算した値（小数2位未満切捨て）。登記簿の地積ではない。黄色の欄は手入力。', s: 'note' }],
      h
    );
    for (const { no, l, role } of R_) {
      const m = memo(d, l),
        q = role === 't' ? '1' : role === 'a' ? '2' : '',
        r = a1.length + 1,
        tc = role === 'a' ? Site.touch(s, l) : null,
        [tk, js] = [m.toki, m.jis].map(v => parseFloat(G.z2h(v ?? '').replace(/,/g, ''))),
        A = G.floor2(l.area);
      a1.push([
        { v: no, s: 'int' + q },
        { v: { t: '申請地', a: '隣接', o: '周辺' }[role], s: 'c' + q },
        { v: l.n, s: 'text' + q },
        { v: m.chimoku || '', s: 'textin' },
        { v: m.owner || '', s: 'textin' },
        { v: A, s: 'n2' + q },
        { v: G.floor2(l.area * 0.3025), s: 'n2' + q, f: `ROUNDDOWN(F${r}*0.3025,2)` },
        { v: isNaN(tk) ? '' : tk, s: 'n2in' },
        { v: isNaN(tk) ? '' : Math.round((A - tk) * 100) / 100, s: 'n2' + q, f: `IF(H${r}="","",F${r}-H${r})` },
        tc ? (tc.m ? { v: Math.round(tc.m * 100) / 100, s: 'n2' + q } : { v: tc.t, s: 'text' + q }) : { v: '', s: 'text' + q },
        { v: TACHI[m.tachi] || '', s: 'cin' },
        { v: [m.date, m.time].filter(Boolean).join(' '), s: 'cin' },
        { v: m.memo || '', s: 'textin' },
        { v: Site.bldg(l), s: 'text' + q },
        { v: m.addr || '', s: 'textin' },
        { v: isNaN(js) ? '' : js, s: 'n2in' },
        { v: isNaN(js) || isNaN(tk) ? '' : Math.round((js - tk) * 100) / 100, s: 'n2' + q, f: `IF(OR(P${r}="",H${r}=""),"",P${r}-H${r})` },
        {
          v: tk > 0 ? Math.floor(G.tol(s.tol || '甲二', tk) * 100) / 100 : '',
          s: 'n2' + q,
          f: `IF(H${r}="","",ROUNDDOWN((${ta}+${tb}*H${r}^0.25)*SQRT(H${r}),2))`
        },
        {
          v: isNaN(js) || !(tk > 0) ? '' : Math.abs(js - tk) <= G.tol(s.tol || '甲二', tk) ? '公差の中' : '公差の外',
          s: 'c' + q,
          f: `IF(OR(P${r}="",H${r}=""),"",IF(ABS(Q${r})<=R${r},"公差の中","公差の外"))`
        }
      ]);
    }
    const b = [
        [{ v: `座標求積表　${t.n}`, s: 'title' }],
        [{ v: `${s.cs}　図上測量`, s: 'note' }],
        ['点', '点名', 'X', 'Y', '辺長（m）', 'Yn+1 − Yn-1', 'X ×（Yn+1 − Yn-1）', ...(s.pn ? ['元の点名'] : [])].map(v => ({ v, s: 'h' }))
      ],
      n = t.raw.length,
      z = 4;
    let tot = 0;
    t.raw.forEach((p, i) => {
      const q = t.raw[(i + 1) % n],
        o = t.raw[(i - 1 + n) % n],
        dy = Math.round((q[1] - o[1]) * 1000) / 1000,
        r = z + i,
        nx = z + ((i + 1) % n),
        pv = z + ((i - 1 + n) % n),
        pr = Math.round(p[0] * dy * 1e6) / 1e6;
      tot += pr;
      b.push([
        { v: i + 1, s: 'int' },
        { v: t.p[i] || '', s: 'c' },
        { v: p[0], s: 'n3' },
        { v: p[1], s: 'n3' },
        { v: Math.hypot(q[0] - p[0], q[1] - p[1]), s: 'n3', f: `SQRT((C${nx}-C${r})^2+(D${nx}-D${r})^2)` },
        { v: dy, s: 'n3', f: `ROUND(D${nx}-D${pv},3)` },
        { v: pr, s: 'n6', f: `ROUND(C${r}*F${r},6)` },
        ...(s.pn ? [{ v: t.p0[i] || '', s: 'c' }] : [])
      ]);
    });
    const e = z + n;
    const foot = (lab, f, v, st) => b.push([null, null, null, null, null, { v: lab, s: 'text1' }, { v, s: st, f }]);
    foot('合計（倍面積）', `SUM(G${z}:G${e - 1})`, tot, 'n61');
    foot('面積（合計÷2）', `ABS(G${e})/2`, Math.abs(tot) / 2, 'n61');
    foot('面積（㎡・切捨て）', `ROUNDDOWN(G${e + 1},2)`, G.floor2(Math.abs(tot) / 2), 'n21');
    const c = [
      [{ v: '全部の筆の座標', s: 'title' }],
      [{ v: s.geo && s.fit !== 'exact' ? `X・Yは元の座標。地図X・Yは、地図に合わせた推定（公共座標${s.zone}系）。` : 'X・Yは元の座標。', s: 'note' }],
      ['番号', '地番', '点順', '点名', 'X', 'Y', '次の点まで（m）', ...(s.geo && s.fit !== 'exact' ? ['地図X（推定）', '地図Y（推定）'] : [])].map(
        v => ({ v, s: 'h' })
      )
    ];
    for (const { no, l, role } of R_)
      l.raw.forEach((p, i) => {
        const q = l.raw[(i + 1) % l.raw.length],
          k = role === 't' ? '1' : role === 'a' ? '2' : '';
        c.push([
          { v: no, s: 'int' + k },
          { v: l.n, s: 'text' + k },
          { v: i + 1, s: 'int' + k },
          { v: l.p[i] || '', s: 'c' + k },
          { v: p[0], s: 'n3' + k },
          { v: p[1], s: 'n3' + k },
          { v: Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) * 1000) / 1000, s: 'n3' + k },
          ...(s.geo && s.fit !== 'exact'
            ? [
                { v: Math.round((l.ring[i][1] + s.c[1]) * 1000) / 1000, s: 'n3' + k },
                { v: Math.round((l.ring[i][0] + s.c[0]) * 1000) / 1000, s: 'n3' + k }
              ]
            : [])
        ]);
      });
    const e2 = [
      [{ v: '道路', s: 'title' }],
      [{ v: '路線名と幅員は、各道路管理者の地図などを見て手で入れたもの。申請などに使うときは、管理者に確かめる。', s: 'note' }],
      ['種別', '路線名', '幅員', '申請地から見て', 'X', 'Y', '出どころ'].map(v => ({ v, s: 'h' })),
      ...s.rd.map(r => [
        { v: r.k || '', s: 'cin' },
        { v: r.n || '', s: 'textin' },
        { v: r.w || '', s: 'cin' },
        { v: Site.roadSide(s, r) + '側', s: 'c' },
        { v: Math.round((r.q[1] + s.c[1]) * 1000) / 1000, s: 'n3' },
        { v: Math.round((r.q[0] + s.c[0]) * 1000) / 1000, s: 'n3' },
        { v: r.s || '', s: 'textin' }
      ])
    ];
    return W.xlsx([
      {
        name: '筆一覧',
        rows: a1,
        cols: [7, 9, 20, 13, 26, 13, 11, 15, 11, 15, 10, 16, 28, 20, 40, 12, 17, 16, 11],
        area: 14,
        head: 3,
        filter: a1.length,
        land: true,
        h: { 0: 28, 2: 24 }
      },
      { name: '求積表', rows: b, cols: [6, 14, 15, 15, 12, 22, 24, 14], h: { 0: 28, 2: 24 } },
      { name: '座標', rows: c, cols: [7, 20, 7, 14, 14, 14, 15, 15, 15], head: 3, filter: c.length, h: { 0: 28, 2: 24 } },
      ...(s.rd.length ? [{ name: '道路', rows: e2, cols: [10, 34, 14, 16, 14, 14, 44], h: { 0: 28, 2: 24 } }] : [])
    ]);
  };
})();
if (typeof module !== 'undefined') module.exports = Site;
