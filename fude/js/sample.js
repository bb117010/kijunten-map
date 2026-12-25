/* 見本の現場： 公園の上にならべた、架空の筆。はじめて使うときや、人に見せるとき用 */
const sampleGeom = () => {
  const [X0, Y0] = G.ll2xy(33.5852, 130.3806, 2),
    a = (-9 * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a),
    r3 = v => Math.round(v * 1000) / 1000,
    P = ([e, n]) => [r3(X0 + n * c + e * s), r3(Y0 + e * c - n * s)];
  const no = new Map(),
    nm = p => {
      const k = p.join();
      if (!no.has(k)) no.set(k, 'K' + (no.size + 1));
      return no.get(k);
    },
    lots = [],
    put = (n, p, k = 'lot', h) =>
      lots.push({
        i: 'L' + (lots.length + 1),
        n,
        o: '見本町',
        c: '１丁目',
        s: '',
        k,
        r: p.flatMap(P),
        p: p.map(nm),
        ...(h ? { h: h.map(q => q.flatMap(P)) } : {})
      });
  /** 東西にならぶ筆。under・over は、となりの列の境の位置（T字の点を入れる） */
  const row = (pre, i0, xs, y0, y1, under = [], over = []) => {
    for (let i = 0; i < xs.length - 1; i++) {
      const u = xs[i],
        v = xs[i + 1],
        in_ = q => q > u && q < v;
      put(`${pre}-${i0 + i}`, [
        [u, y0],
        ...under.filter(in_).map(x => [x, y0]),
        [v, y0],
        [v, y1],
        ...over
          .filter(in_)
          .reverse()
          .map(x => [x, y1]),
        [u, y1]
      ]);
    }
  };
  const col = (pre, ys, x0, x1) => {
    for (let i = 0; i < ys.length - 1; i++)
      put(`${pre}-${i + 1}`, [
        [x0, ys[i]],
        [x1, ys[i]],
        [x1, ys[i + 1]],
        [x0, ys[i + 1]]
      ]);
  };
  const N = [0, 11.2, 23.4, 34.3, 46.6, 58.5],
    S = [0, 13.1, 25.6, 37.2, 48.1, 58.5],
    A = [-5.2, 9, 22.4, 36.1, 50, 63.7],
    B = [-5.2, 8.3, 20.5, 33.4, 47.2, 63.7],
    W_ = [-21, -4, 12.5, 28.3, 53.6],
    E = [-21, -2.4, 15.2, 31.5, 53.6];
  row('12', 1, N, 16, 32.4, S);
  row('12', 6, S, 0, 16, [], N);
  row('10', 1, A, 37.6, 53.6);
  row('15', 1, B, -21, -5.2);
  col('8', W_, -23.5, -7.1);
  col('20', E, 63.7, 80.2);
  put(
    '道',
    [
      [-5.2, -5.2],
      ...B.slice(1, -1).map(x => [x, -5.2]),
      [63.7, -5.2],
      ...E.slice(1, -1).map(y => [63.7, y]),
      [63.7, 37.6],
      ...A.slice(1, -1)
        .reverse()
        .map(x => [x, 37.6]),
      [-5.2, 37.6]
    ],
    'road',
    [
      [
        ...S.map(x => [x, 0]),
        [58.5, 16],
        ...N.slice()
          .reverse()
          .map(x => [x, 32.4]),
        [0, 16]
      ]
    ]
  );
  put(
    '水',
    [
      [-7.1, -21],
      [-5.2, -21],
      [-5.2, -5.2],
      [-5.2, 37.6],
      [-5.2, 53.6],
      [-7.1, 53.6],
      ...W_.slice(1, -1)
        .reverse()
        .map(y => [-7.1, y])
    ],
    'water'
  );
  const q = P([28.9, 24.2]),
    t = 'L3',
    raw = l => Array.from({ length: l.r.length / 2 }, (_, i) => [l.r[i * 2], l.r[i * 2 + 1]]),
    T = raw(lots[2]),
    hs = l => (l.h || []).map(h => raw({ r: h })),
    adj = lots.filter(l => l.i !== t && G.lotDist([T], [raw(l), ...hs(l)]) < 0.01).map(l => l.i);
  return {
    title: '見本（架空の筆）',
    city: '見本市',
    town: '見本町1丁目',
    lot: '12-3',
    zone: 2,
    src: '見本',
    cs: '公共座標2系',
    fit: 'exact',
    fitNote: '見本のために作った架空の筆。',
    c: [q[1], q[0]],
    rad: 50,
    target: t,
    adj,
    near: lots.map(l => l.i),
    notes: ['見本のために作った架空の筆。実際の土地ではない。'],
    kp: [
      ['見本基準点1', ...P([-2.6, -2.6])],
      ['見本基準点2', ...P([61, 35])]
    ],
    lots
  };
};
/** 見本を現場の1つとして足して開く。書き込みの例も入れておく */
const openSample = async () => {
  const g = sampleGeom(),
    id = 'sample',
    day = n => {
      const d = new Date(),
        k = Math.sign(n),
        off = () => d.getDay() % 6 === 0 || (d.getMonth() === 11 && d.getDate() > 28) || (d.getMonth() === 0 && d.getDate() < 4);
      d.setDate(d.getDate() + n);
      while (off()) d.setDate(d.getDate() + k);
      return isoDay(d);
    },
    L = Object.fromEntries(g.lots.map(l => [l.n, l])),
    ar = n => {
      const r = L[n].r,
        p = Array.from({ length: r.length / 2 }, (_, i) => [r[i * 2 + 1], r[i * 2]]);
      return Math.abs(G.sarea(p));
    },
    f = (n, k) => String(Math.floor(ar(n) * k * 100) / 100),
    ad = n => `見本市見本町一丁目${n}`;
  const d = { title: g.title, geom: Store.zip(g), made: new Date().toISOString() };
  putLocal(id, d);
  cache.delete(id);
  await Store.save(`sites/${id}`, d, true).catch(() => toast('見本を保存できなかった'));
  const D0 = {
    '12-3': { chimoku: '宅地', toki: f('12-3', 0.998), jis: f('12-3', 1.003), owner: '見本 太郎', addr: ad('12番3号') },
    '12-2': { chimoku: '宅地', toki: f('12-2', 0.997), owner: '例田 一郎', addr: ad('12番2号'), tachi: 'done', date: day(-3), time: '10:00' },
    '12-4': {
      chimoku: '宅地',
      toki: f('12-4', 1.001),
      owner: '仮山 花子（2分の1）、仮山 次郎（2分の1）',
      addr: ad('12番4号'),
      tachi: 'set',
      date: day(6),
      time: '10:00',
      memo: '日曜は不在'
    },
    '12-7': { chimoku: '宅地', owner: '架空商事株式会社', addr: ad('12番7号'), tachi: 'set', date: day(6), time: '13:30' },
    '12-8': { chimoku: '雑種地', owner: '架空商事株式会社', addr: ad('12番7号'), tachi: 'req' },
    道: { chimoku: '公衆用道路', owner: '見本市' }
  };
  for (const [n, v] of Object.entries(D0)) await Store.save(`sites/${id}/lots/${L[n].i}`, v, true).catch(() => {});
  if ($('#dlg').open) $('#dlg').close();
  siteTabs();
  await openSite(id);
  A.tab = 'lot';
  render();
  toast('見本を開いた。架空の筆なので、好きにさわって大丈夫', 4500);
};
