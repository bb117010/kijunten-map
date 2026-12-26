/* 見るだけリンク： 1か所の形（申請地と隣接）を、そのままリンクの文字にする。サーバーには何も置かない。
   入れるのは、地番・形・場所・道路の名前だけ。所有者・住所・メモ・写真・まわりの筆・自分で付けた現場名は入れない。
   並び： [見出しの長さ][見出し（JSON）][座標… mmの差を、7ビットずつの数にしたもの] → deflate → base64url */
const Link = (() => {
  const K = {},
    KD = ['lot', 'road', 'water'],
    RK = ['', '国道', '県道', '市道', '町道', '村道', '区道', '里道', '私道', '農道', '林道', 'その他'],
    b64 = u => {
      let s = '';
      for (const b of u) s += String.fromCharCode(b);
      return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    un = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const r = (v, d) => {
    const k = 10 ** d;
    return Math.round(v * k) / k;
  };
  K.make = s => {
    const t = Site.target(s),
      L = [t, ...s.adj.map(i => s.by.get(i)).filter(Boolean)],
      o = [],
      num = n => {
        do {
          const b = n % 128;
          n = Math.floor(n / 128);
          o.push(n ? b | 128 : b);
        } while (n);
      },
      sgn = n => num(n < 0 ? -n * 2 - 1 : n * 2);
    const O = t.raw[0].map(Math.round),
      world = l => l.ring.map(p => [p[0] + s.c[0], p[1] + s.c[1]]),
      exact = s.fit === 'exact' && s.T === G.I,
      geo = !!(s.geo && s.zone);
    let T = null;
    if (!exact && geo) {
      const W = world(t),
        pr = t.raw.map((p, i) => [[p[1] - O[1], p[0] - O[0]], W[i]]);
      T = G.fit(pr, { affine: pr.length > 3 }).map((v, i) => r(v, i < 4 ? 7 : 3));
    }
    let x = 0,
      y = 0;
    const put = (P, k) => {
      for (const p of P) {
        const a = Math.round((p[0] - k[0]) * 1000),
          b = Math.round((p[1] - k[1]) * 1000);
        sgn(a - x);
        sgn(b - y);
        x = a;
        y = b;
      }
    };
    for (const l of L) {
      const W = T && world(l),
        own = !!T && l.raw.some((p, i) => G.dist(G.ap(T, [p[1] - O[1], p[0] - O[0]]), W[i]) > 0.03),
        H = l.rawH || [];
      num(l.raw.length * 4 + (H.length ? 1 : 0) + (own ? 2 : 0));
      put(l.raw, O);
      if (H.length) {
        num(H.length);
        for (const q of H) {
          num(q.length);
          put(q, O);
        }
      }
      if (own) {
        const e = G.ap(T, [0, 0]);
        let u = 0,
          v = 0;
        for (const p of W) {
          const a = Math.round((p[0] - e[0]) * 100),
            b = Math.round((p[1] - e[1]) * 100);
          sgn(a - u);
          sgn(b - v);
          u = a;
          v = b;
        }
      }
    }
    const c = Site.tc(s),
      rd = geo
        ? (s.rd || [])
            .filter(q => String(q.n || '').trim() && G.dist(q.q, c) < 70)
            .sort((a, b) => G.dist(a.q, c) - G.dist(b.q, c))
            .slice(0, 4)
            .map(q => [r(q.q[0] + s.c[0], 1), r(q.q[1] + s.c[1], 1), Math.round(q.ra), RK.indexOf(q.k), q.n, q.w || 0])
        : 0,
      head = [
        1,
        0,
        s.city,
        s.town,
        s.lot,
        geo ? s.zone : 0,
        exact ? 0 : [T || 0, s.cs],
        O,
        L.map(l => l.n).join(),
        L.map(l => (l.k === G.kind(l.n) ? '' : KD.indexOf(l.k))).join('').length ? L.map(l => KD.indexOf(l.k)).join('') : 0,
        s.pn ? [s.pn.h ?? 'K', s.pn.d === -1 ? -1 : 1, s.pn.n ?? 1] : 0,
        rd?.length ? rd : 0
      ];
    while (!head[head.length - 1]) head.pop();
    const hb = new TextEncoder().encode(JSON.stringify(head)),
      pre = [];
    {
      const keep = o.splice(0);
      num(hb.length);
      pre.push(...o.splice(0));
      o.push(...keep);
    }
    return b64(fflate.deflateSync(new Uint8Array([...pre, ...hb, ...o]), { level: 9 }));
  };
  /** リンクの文字 → 現場のデータ */
  K.read = t => {
    if (t.length > 30000) throw new Error('長すぎる');
    const u = fflate.inflateSync(un(t));
    let p = 0;
    const num = () => {
        let v = 0,
          k = 1,
          b;
        do {
          if (p >= u.length) throw new Error('短い');
          b = u[p++];
          v += (b & 127) * k;
          k *= 128;
        } while (b & 128);
        return v;
      },
      sgn = () => {
        const n = num();
        return n % 2 ? -(n + 1) / 2 : n / 2;
      },
      n0 = num(),
      [ver, title, city, town, lot, zone, ar, O, names, kinds, pn, rd] = JSON.parse(new TextDecoder().decode(u.subarray(p, (p += n0))));
    if (ver !== 1) throw new Error('新しい形');
    const T = ar ? ar[0] : null,
      N = String(names).split(','),
      geo = !!zone;
    let x = 0,
      y = 0;
    const get = n => {
        const P = [];
        for (let i = 0; i < n; i++) {
          x += sgn();
          y += sgn();
          P.push([r(x / 1000 + O[0], 3), r(y / 1000 + O[1], 3)]);
        }
        return P;
      },
      W = P => P.flatMap(q => G.ap(T, [q[1] - O[1], q[0] - O[0]]).map(v => r(v, 3)));
    const lots = N.map((n, i) => {
      const f = num(),
        P = get(f >> 2),
        H = f & 1 ? Array.from({ length: num() }, () => get(num())) : [],
        l = { i: i ? 'a' + i : 't', n, k: kinds ? KD[+kinds[i]] : G.kind(n), r: P.flat(), p: [] };
      if (H.length) l.h = H.map(q => q.flat());
      if (T) {
        l.w = W(P);
        if (H.length) l.wh = H.map(W);
      }
      if (f & 2) {
        const e = G.ap(T, [0, 0]);
        let a = 0,
          b = 0;
        l.w = [];
        for (let k = 0; k < P.length; k++) {
          a += sgn();
          b += sgn();
          l.w.push(r(e[0] + a / 100, 3), r(e[1] + b / 100, 3));
        }
      }
      return l;
    });
    const q = lots[0],
      M = [];
    for (let i = 0; i < q.r.length; i += 2) M.push(q.w ? [q.w[i], q.w[i + 1]] : [q.r[i + 1], q.r[i]]);
    const c = G.centroid(M).map(v => r(v, 2));
    return {
      title: `${town} ${lot}`,
      name: title || undefined,
      city,
      town,
      lot,
      zone: zone || undefined,
      cs: ar ? ar[1] : `公共座標${zone}系`,
      fit: !ar ? 'exact' : T ? 'estimated' : 'none',
      fitNote: ar ? '任意座標の図面なので、地図に合わせて置いた推定位置。' : '',
      c,
      target: 't',
      adj: lots.slice(1).map(l => l.i),
      near: [],
      lots,
      kp: [],
      src: '見るだけリンク',
      roads: (rd || []).map(([a, b, d, k, n, w], i) => ({ i: 'r' + i, x: a, y: b, a: d, k: RK[k] || '', n, w: w || '' })),
      pn: pn ? { h: pn[0], d: pn[1], n: pn[2], i: 0 } : undefined
    };
  };
  return K;
})();
/** 見るだけで開いている現場（この端末には残さない） */
const isView = id => /^v_/.test(id || '');
/** リンクから開く。開けたら、その現場のIDを返す */
const linkIn = async () => {
  const t = /^#v=([A-Za-z0-9_-]+)$/.exec(location.hash)?.[1];
  if (!t) return null;
  try {
    const j = Link.read(t);
    let q = 5381;
    for (const c of t) q = ((q * 33) ^ c.charCodeAt(0)) >>> 0;
    const id = 'v_' + q.toString(36),
      { name, ...geom } = j,
      d = { title: j.title, ...(name ? { name } : {}), geom: Store.zip(geom), made: new Date().toISOString() };
    cache.delete(id);
    putLocal(id, d);
    await Store.save(`sites/${id}`, d, true);
    return id;
  } catch (e) {
    console.warn(e);
    history.replaceState(null, '', location.pathname);
    setTimeout(() => dlg('リンクが開けない', [h('p', {}, 'リンクが途中で切れているみたい。送った人に、もう一度送ってもらって。')]), 300);
    return null;
  }
};
const viewKeep = async () => {
  const v = A.sid,
    d = A.sites.get(v),
    id = 'u' + Date.now().toString(36);
  if (!d) return;
  const q = { ...d, made: new Date().toISOString() };
  putLocal(id, q);
  await Store.save(`sites/${id}`, q, true);
  await openSite(id);
  await dropSite(v);
  $('#toast').classList.remove('on');
  toast('この端末に残した');
};
const viewBar = () =>
  h(
    'div',
    { class: 'smp' },
    h('b', {}, '送られてきたリンクを見ているところ'),
    h('p', { style: 'font-size:13.5px' }, 'この端末には、まだ残していない。'),
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn sm', onclick: viewKeep }, ic('down'), 'この端末に残す'),
      h('button', { class: 'btn sm', onclick: () => dropSite(A.sid) }, ic('x'), '閉じる')
    )
  );
/** 見るだけのときの「筆」。書き込む欄は出さない */
const viewLot = s => {
  const l = s.by.get(A.sel) || Site.target(s),
    R = Site.rows(s),
    k = R.findIndex(q => q.l === l),
    go = n => pick(R[(k + n + R.length) % R.length].l.i, true),
    ll = Site.ll(s, Site.center(l)),
    r = Site.role(s, l);
  return [
    h(
      'div',
      { class: 'lead' },
      h('h2', {}, l.n),
      h('p', { class: 'm2' }, G.m2(l.area), h('small', {}, ' ㎡')),
      h('p', {}, h('span', { class: 'pill ' + r }, r === 't' ? 'この土地' : 'となり'), ' ', `${s.city}${s.town}`),
      h('p', {}, G.tsubo(l.area) + ' 坪')
    ),
    R.length > 1
      ? h(
          'div',
          { class: 'step' },
          h('button', { 'aria-label': '前の筆', onclick: () => go(-1) }, ic('prev')),
          h('span', {}, r === 't' ? `この土地（となり ${R.length - 1}筆）` : `となり ${k} / ${R.length - 1}`),
          h('button', { 'aria-label': '次の筆', onclick: () => go(1) }, ic('next'))
        )
      : null,
    ll
      ? h(
          'div',
          { class: 'row' },
          h('a', { class: 'btn go', href: Site.gurl(ll), target: '_blank', rel: 'noopener' }, ic('pin'), 'Googleマップで開く')
        )
      : null,
    h('div', { class: 'facts' }, h('span', {}, 'まわりの長さ', h('b', {}, G.fmt(l.per) + ' m')), h('span', {}, '角の数', h('b', {}, l.raw.length))),
    h('h3', {}, '辺の長さ'),
    h(
      'div',
      { class: 'scroll' },
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, h('th', { class: 'l' }, '点'), h('th', { class: 'l' }, '次の点'), h('th', {}, '長さ（m）'))),
        h(
          'tbody',
          {},
          l.raw.map((p, q) => {
            const n = (q + 1) % l.raw.length;
            return h(
              'tr',
              {},
              h('td', { class: 'l' }, l.p[q] || q + 1),
              h('td', { class: 'l' }, l.p[n] || n + 1),
              h('td', {}, G.dist(p, l.raw[n]).toFixed(2))
            );
          })
        )
      )
    ),
    viewBar(),
    s.fit !== 'exact' && ll ? h('p', { class: 'note' }, s.fitNote) : null,
    h(
      'p',
      { class: 'note' },
      '面積と長さは、法務省の登記所備付地図データ（図上測量）から計算した値。登記簿や実測の値ではない。地図の上のボタンで、写真や昔の写真に切りかえられる。'
    )
  ];
};
/** リンクとQRを作る */
const linkDlg = async () => {
  const s = A.site,
    u = `${PUB}#v=${Link.make(s)}`,
    cv = h('canvas', { class: 'qr', role: 'img', 'aria-label': 'リンクのQRコード' }),
    can = LIVE && !!navigator.share,
    st = h('p', { class: 'note', role: 'status' }),
    t = `${s.town} ${s.lot}（筆マップ）`;
  dlg('見るだけリンク', [
    h('p', {}, `「${nameOf(A.sid)}」の形・面積・場所を、筆マップを入れていない人にも見せられる。開いた人は、見るだけ。`),
    h(
      'div',
      { class: 'row' },
      can
        ? h(
            'button',
            {
              class: 'btn go',
              onclick: async () => {
                try {
                  await navigator.share({ title: t, text: t, url: u });
                } catch (e) {
                  if (e?.name !== 'AbortError') copy(u, 'リンクをコピーした');
                }
              }
            },
            ic('link'),
            'LINEなどで送る'
          )
        : null,
      h('button', { class: 'btn' + (can ? '' : ' go'), onclick: () => copy(u, 'リンクをコピーした') }, ic('copy'), 'リンクをコピー'),
      h('a', { class: 'btn', href: u, target: '_blank', rel: 'noopener' }, 'ためしに開く')
    ),
    st,
    cv,
    h(
      'p',
      { class: 'note' },
      h('b', {}, '入るもの　'),
      '申請地と隣接の地番・形・場所、道路の名前。',
      h('br'),
      h('b', {}, '入らないもの　'),
      '所有者・住所・メモ・立会・写真・まわりの筆・自分で付けた現場名。'
    ),
    h('p', { class: 'note' }, 'リンクやQRを持っている人は、だれでも見られる。あとから取り消すことはできない。')
  ]);
  await Pdf.kit.script('lib/qrcode.js');
  if (!cv.isConnected) return;
  const q = qrcode(0, 'L');
  q.addData(u);
  q.make();
  const n = q.getModuleCount(),
    z = 4,
    d = Math.max(2, devicePixelRatio || 1),
    k = Math.max(2, Math.floor((Math.min(340, cv.parentElement.clientWidth - 30) * d) / (n + z * 2))),
    c = cv.getContext('2d');
  cv.width = cv.height = (n + z * 2) * k;
  cv.style.width = cv.width / d + 'px';
  c.fillStyle = '#fff';
  c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = '#000';
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (q.isDark(a, b)) c.fillRect((b + z) * k, (a + z) * k, k, k);
  st.textContent = `リンクは${G.fmt(u.length, 0)}文字。`;
};
LOT_TOOLS.push({ o: 2, i: 'link', n: 'リンク・QR', f: linkDlg });
{
  const O = PANEL.lot;
  PANEL.lot = s => (isView(A.sid) ? viewLot(s) : O(s));
}
if (LIVE)
  addEventListener('hashchange', async () => {
    const id = await linkIn();
    if (id) openSite(id);
  });
