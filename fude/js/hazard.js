/* ハザードマップを筆の下に敷く（公開版だけ）。
   国の「重ねるハザードマップ」のオープンデータ配信を、見ている所だけ読み込む。
   https://disaportal.gsi.go.jp/hazardmapportal/hazardmap/copyright/opendata.html
   きまり： 出典を出す・不動産の重要事項説明には使えない・最新と詳細は市町村のハザードマップで確かめる */
const HZ = (() => {
  const U = 'https://disaportaldata.gsi.go.jp/raster/',
    DEEP = [
      ['#dc7adc', '20m以上'],
      ['#f285c9', '10〜20m'],
      ['#ff9191', '5〜10m'],
      ['#ffb7b7', '3〜5m'],
      ['#ffd8c0', '0.5〜3m'],
      ['#f8e1a6', '0.5〜1m'],
      ['#f7f5a9', '0.5m未満'],
      ['#ffffb3', '0.3m未満']
    ],
    z2 = (r, y, r2, y2) => [
      [r, '特別警戒区域'],
      [y, '警戒区域'],
      [r2, '特別警戒区域（指定の予定）'],
      [y2, '警戒区域（指定の予定）']
    ];
  const H = {
      K: {
        flood: {
          n: '洪水',
          t: '川があふれたときの深さ（想定できる最大の雨）',
          L: [['01_flood_l2_shinsuishin_data', '', DEEP]],
          q: '浸水想定区域の外か、まだ公表されていない川',
          no: '都道府県の川は、国に提供している分だけ。'
        },
        rain: {
          n: '内水',
          t: '下水や水路があふれたときの深さ',
          L: [['02_naisui_data', '', DEEP]],
          q: '想定区域の外か、この市町村の分がまだのっていない',
          no: 'のっている市町村は、まだ一部だけ。10cm未満は出ない。'
        },
        tide: {
          n: '高潮',
          t: '高潮のときの深さ（想定できる最大）',
          L: [['03_hightide_l2_shinsuishin_data', '', DEEP]],
          q: '想定区域の外か、この県の分がまだのっていない',
          no: 'のっている都道府県は、まだ一部だけ。'
        },
        wave: { n: '津波', t: '津波のときの深さ（最大クラス）', L: [['04_tsunami_newlegend_data', '', DEEP]], q: '想定区域の外', no: '' },
        slide: {
          n: '土砂',
          t: '土砂災害警戒区域',
          L: [
            ['05_dosekiryukeikaikuiki', '土石流', z2('#a50021', '#e6c832', '#b7324d', '#ebd25b')],
            ['05_kyukeishakeikaikuiki', 'がけ崩れ', z2('#fa2800', '#fae600', '#fc5334', '#fbeb33')],
            ['05_jisuberikeikaikuiki', '地すべり', z2('#b40028', '#ff9900', '#c33354', '#ffad33')]
          ],
          q: '警戒区域の外',
          no: '点線の枠は、これから指定される予定の所。'
        }
      }
    },
    im = new Map(),
    rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
  /** 1枚読み込む。色のついていない所は、画像そのものが無い（404）ので、ng はふつうのこと */
  const get = (d, z, x, y) => {
    const u = `${U}${d}/${z}/${x}/${y}.png`;
    let i = im.get(u);
    if (i?.off && Date.now() - i.at > 15000) i = null;
    if (!i) {
      i = new Image();
      i.crossOrigin = 'anonymous';
      i.done = new Promise(r => {
        i.onload = () => {
          i.ok = true;
          map.redraw();
          r(i);
        };
        i.onerror = () => {
          i.ng = true;
          i.at = Date.now();
          i.off = !navigator.onLine;
          map.redraw();
          r(i);
        };
      });
      i.src = u;
      im.set(u, i);
      if (im.size > 260) im.delete(im.keys().next().value);
    }
    return i;
  };
  const mat = (s, z, x, y) => {
    const m = MC.T(s.zone, z, x, y);
    return [m[0] / 256, m[1] / 256, m[2] / 256, m[3] / 256, m[4] - s.c[0], m[5] - s.c[1]];
  };
  H.draw = (m, c) => {
    const s = m.site,
      k = H.K[m.hz];
    if (!k || !s?.geo || !s.zone) return;
    const a = m.toM([0, m.h]),
      b = m.toM([m.w, 0]),
      box = [a[0], a[1], b[0], b[1]],
      la = Site.ll(s, [m.v.x, m.v.y])[0];
    let z = Math.max(5, Math.min(17, Math.round(Math.log2(MC.mpp(la) * m.v.s * Math.min(2, m.dpr))))),
      T = MC.cover(s, box, z);
    while (T.length > 60 && z > 5) T = MC.cover(s, box, --z);
    m.world(c);
    c.save();
    c.globalAlpha = MapView.flat(m.base) ? 0.72 : 0.58;
    c.imageSmoothingEnabled = false;
    for (const [d] of k.L)
      for (const [x, y] of T) {
        const i = get(d, z, x, y);
        if (!i.ok) continue;
        c.save();
        c.transform(...mat(s, z, x, y));
        c.drawImage(i, 0, 0, 256.15, 256.15);
        c.restore();
      }
    c.restore();
    c.imageSmoothingEnabled = true;
  };
  /** 申請地にかかっている色を数える。 [{n:種類, c:区分, col, r:割合}] */
  H.look = async (s, key) => {
    const k = H.K[key],
      l = Site.target(s),
      out = [];
    let miss = 0,
      all = 0;
    for (const [d, nm, cls] of k.L) {
      const px = 2,
        W2 = Math.ceil((l.bb[2] - l.bb[0]) * px) + 2,
        H2 = Math.ceil((l.bb[3] - l.bb[1]) * px) + 2,
        cv = document.createElement('canvas');
      cv.width = Math.min(1500, W2);
      cv.height = Math.min(1500, H2);
      const c = cv.getContext('2d', { willReadFrequently: true });
      c.imageSmoothingEnabled = false;
      for (const [x, y] of MC.cover(s, l.bb, 17)) {
        const i = await Promise.race([get(d, 17, x, y).done, new Promise(r => setTimeout(() => r(null), 9000))]);
        all++;
        if (!i || i.off) miss++;
        if (!i?.ok) continue;
        const m = mat(s, 17, x, y);
        c.setTransform(px * m[0], -px * m[1], px * m[2], -px * m[3], px * (m[4] - l.bb[0]) + 1, px * (l.bb[3] - m[5]) + 1);
        c.drawImage(i, 0, 0);
      }
      const D2 = c.getImageData(0, 0, cv.width, cv.height).data,
        n = new Map(),
        C = cls.map(e => rgb(e[0]));
      let tot = 0;
      for (let y = 0; y < cv.height; y++)
        for (let x = 0; x < cv.width; x++) {
          const p = [l.bb[0] + (x - 0.5) / px, l.bb[3] - (y - 0.5) / px];
          if (!G.inPoly(p, l.ring, l.holes)) continue;
          tot++;
          const q = (y * cv.width + x) * 4;
          if (D2[q + 3] < 60) continue;
          let b = -1,
            bd = 3600;
          C.forEach((e, i) => {
            const v = (e[0] - D2[q]) ** 2 + (e[1] - D2[q + 1]) ** 2 + (e[2] - D2[q + 2]) ** 2;
            if (v < bd) {
              bd = v;
              b = i;
            }
          });
          if (b >= 0) n.set(b, (n.get(b) || 0) + 1);
        }
      for (const [i, v] of [...n].sort((a, b) => a[0] - b[0])) if (v / tot > 0.005) out.push({ n: nm, c: cls[i][1], col: cls[i][0], r: v / tot });
    }
    return { L: out, bad: miss === all && all > 0 };
  };
  /** 地図の右下の凡例。深さは、横に並べた色と、その境目の数字で */
  H.legend = key => {
    const k = H.K[key],
      b = c => h('i', { style: `background:${c}` });
    return key === 'slide'
      ? h(
          'div',
          { class: 'hzl' },
          h('b', {}, '土砂災害警戒区域'),
          ...[
            [0, '特別警戒区域'],
            [1, '警戒区域']
          ].map(([i, n]) => h('p', {}, ...k.L.map(e => b(e[2][i][0])), n))
        )
      : h(
          'div',
          { class: 'hzl' },
          h('b', {}, `${k.n}の深さ`),
          h('p', { class: 'bar' }, ['#f7f5a9', '#ffd8c0', '#ffb7b7', '#ff9191', '#f285c9', '#dc7adc'].map(b)),
          h(
            'p',
            { class: 'num' },
            ['0.5', '3', '5', '10', '20m'].map(t => h('span', {}, t))
          )
        );
  };
  /** 「重ねるハザードマップ」で、同じ場所を開く */
  H.url = ll => `https://disaportal.gsi.go.jp/maps/?ll=${ll[0].toFixed(6)},${ll[1].toFixed(6)}&z=17&base=pale&vs=c1j0l0u0t0h0z0`;
  H.credit = 'https://disaportal.gsi.go.jp/hazardmapportal/hazardmap/copyright/copyright.html';
  return H;
})();
/** 敷く種類を選ぶ。null で消す */
const hzSet = k => {
  map.hz = k;
  credit();
  legend();
  render();
};
{
  const O = PANEL.over;
  let seen = null;
  PANEL.over = s => {
    const L = O(s),
      k = HZ.K[map.hz],
      ll = Site.ll(s, Site.center(Site.target(s))),
      res = h('div', { class: 'hzr', role: 'status' }),
      key = `${s.id}|${s.ver}|${s.target}|${map.hz}`;
    const put = r => {
      if (!res.isConnected && !res.parentNode) return;
      res.replaceChildren(
        h('b', {}, `${Site.target(s).n} のところ`),
        ...(r.bad
          ? [h('p', {}, '読み込めなかった。電波を確認して、もう一度押して。')]
          : r.L.length
            ? r.L.map(e =>
                h(
                  'p',
                  {},
                  h('i', { style: `background:${e.col}` }),
                  `${e.n ? e.n + '： ' : ''}${e.c}`,
                  h('small', {}, e.r > 0.985 ? '　土地の全体' : `　土地の約${Math.max(1, Math.round(e.r * 100))}%`)
                )
              )
            : [h('p', {}, `色はついていない（${k.q}）`)])
      );
    };
    if (k && s.geo) {
      res.append(h('p', {}, '調べている…'));
      if (seen?.key === key && !seen.r?.bad) put(seen.r);
      else
        HZ.look(s, map.hz)
          .then(r => {
            seen = { key, r };
            if (key.startsWith(A.sid + '|')) put(r);
          })
          .catch(e => {
            console.warn(e);
            res.replaceChildren(h('p', {}, '土地にかかる割合は調べられなかった。色は地図の上で見て。'));
          });
    }
    L.unshift(
      h('h3', {}, 'ハザードマップを敷く'),
      s.geo && s.zone
        ? h(
            'div',
            { class: 'segs', role: 'group', 'aria-label': 'ハザードマップの種類' },
            h('button', { 'aria-pressed': String(!k), onclick: () => hzSet(null) }, 'なし'),
            Object.entries(HZ.K).map(([q, v]) => h('button', { 'aria-pressed': String(map.hz === q), onclick: () => hzSet(q) }, v.n))
          )
        : h('p', { class: 'note' }, '場所を決めると出せる。'),
      k && s.geo
        ? h(
            'div',
            { class: 'hz' },
            h('p', { class: 'note' }, h('b', {}, k.t)),
            res,
            h(
              'p',
              { class: 'note' },
              `${k.no}${s.fit === 'exact' ? '' : '筆の位置は推定なので、境目では当てにならない。'}国の「重ねるハザードマップ」を重ねたもの。最新の内容は、市町村のハザードマップでたしかめて。不動産の重要事項説明には使えない。`
            ),
            h(
              'div',
              { class: 'row' },
              h('a', { class: 'btn sm', href: HZ.url(ll), target: '_blank', rel: 'noopener' }, '国の地図で開く'),
              h(
                'a',
                {
                  class: 'btn sm',
                  href: `https://www.google.com/search?q=${encodeURIComponent(s.city + ' ハザードマップ')}`,
                  target: '_blank',
                  rel: 'noopener'
                },
                `${s.city}のハザードマップ`
              )
            )
          )
        : null
    );
    return L;
  };
}
