/* 立会の書類： お願い文（A4のPDF・文のコピー）、日程表、カレンダー（.ics） */
const LET = {
  ask: {
    n: 'お願い',
    title: '土地の境界の立会いについて（お願い）',
    body: '拝啓　時下ますますご清祥のこととお喜び申し上げます。\n　このたび、下記の土地について、境界を確かめるための測量をすることになりました。つきましては、お隣の土地をお持ちの方に、境界の位置を現地でご確認いただきたく、ご案内いたします。\n　お忙しいところ恐れ入りますが、お立会いくださいますようお願い申し上げます。ご都合がつかないときは日時を変更いたしますので、下記の連絡先までお知らせください。',
    end: '敬具'
  },
  out: {
    n: '留守だったとき',
    title: '土地の境界の立会いについて（お願い）',
    body: '　突然のお手紙で失礼いたします。\n　下記の土地の測量をしており、お隣の土地との境界を一緒にご確認いただきたく、本日うかがいましたが、お留守でしたので、お手紙を置かせていただきます。\n　お手数ですが、ご都合のよい日時を、下記の連絡先までお知らせいただけないでしょうか。立会いは、現地で境界の位置を見ていただくもので、短い時間で終わります。どうぞよろしくお願いいたします。',
    end: ''
  }
};
const LDEF = { place: '現地（下の図のオレンジ色の土地）', bring: '認印。境界の資料をお持ちでしたら、あわせてお持ちください。' };
const LX = { kind: 'ask', cur: 0, list: [], mark: true, map: true };
const wa = d => {
    if (!d) return '';
    const [y, m, q] = d.split('-').map(Number),
      r = y - 2018;
    return `${r > 0 ? '令和' + (r === 1 ? '元' : r) : y}年${m}月${q}日（${'日月火水木金土'[new Date(y, m - 1, q).getDay()]}）`;
  },
  ji = t => {
    if (!t) return '';
    const [a, b] = t.split(':').map(Number);
    return a === 12 && !b ? '正午' : `${a < 12 ? '午前' : '午後'}${a % 12}時${b ? b + '分' : ''}`;
  };
const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** 12-3 → 12番3 */
const banchi = n => {
  const m = /^(\d+)((?:-\d+)*)$/.exec(n);
  return m ? m[1] + '番' + m[2].slice(1).replace(/-/g, 'の') : n;
};
const sama = n =>
  /(株式|有限|合同|合資|合名)会社|法人|組合|銀行|協会|公社|公団|機構|[都道府県市区町村]$|^国$|省$|庁$|局$|寺$|神社$|宮$|教会|学校|会$/.test(n)
    ? '御中'
    : '様';
/** 「A（2分の1）、B（2分の1）」と「住所／住所」を、人ごとに分ける */
const owners = d => {
  const N = String(d.owner || '')
      .split('、')
      .map(t => t.replace(/（[^（）]*分の[^（）]*）\s*$/, '').trim())
      .filter(Boolean),
    Q = String(d.addr || '')
      .split('／')
      .map(t => t.trim())
      .map(t => (/住所なし/.test(t) ? '' : t));
  return N.length
    ? N.map((name, i) => ({ name, addr: Q.length === N.length ? Q[i] : Q.length === 1 ? Q[0] : '' }))
    : [{ name: '', addr: Q[0] || '' }];
};
/** 隣接の筆から、手紙のあて先を作る。同じ人の筆は1通にまとめる */
const letterList = s => {
  const m = new Map();
  for (const { l, role } of Site.rows(s)) {
    if (role !== 'a') continue;
    const d = D(l.i);
    for (const o of owners(d)) {
      const k = o.name ? o.name + '|' + o.addr : 'lot|' + l.i;
      if (!m.has(k)) m.set(k, { ...o, lots: [], date: '', time: '' });
      const e = m.get(k);
      e.lots.push(l);
      e.date ||= d.date || '';
      e.time ||= d.time || '';
    }
  }
  return [...m.values()].map(e => ({ ...e, on: e.lots.some(l => l.k === 'lot' && !['done', 'na'].includes(D(l.i).tachi || '')) }));
};
const wrapText = (pp, t, z, w, b) => {
  const out = [],
    NG = /[、。，．・：；？！）」』】〕ー々ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/,
    HEAD = /[（「『【〔]/,
    em = c => pp.em(c, b) * z * 0.3528;
  for (const p of String(t).split('\n')) {
    let l = '',
      x = 0;
    for (const c of p) {
      const q = em(c);
      if (l && x + q > w && !(NG.test(c) && x + q < w + z * 0.3528 * 1.6)) {
        let c0 = '';
        if (HEAD.test(l.at(-1))) {
          c0 = l.at(-1);
          l = l.slice(0, -1);
        }
        out.push(l);
        l = c0;
        x = c0 ? em(c0) : 0;
      }
      l += c;
      x += q;
    }
    out.push(l);
  }
  return out;
};
const letSet = () => {
  const q = A.set.letter || {},
    k = LET[LX.kind];
  return {
    ...LDEF,
    ...q,
    title: q[LX.kind + 'T'] ?? k.title,
    body: q[LX.kind + 'B'] ?? k.body,
    end: k.end,
    office: A.set.office || '',
    author: A.set.author || '',
    tel: A.set.tel || '',
    oaddr: A.set.oaddr || ''
  };
};
const letPut = p => {
  A.set.letter = { ...(A.set.letter || {}), ...p };
  return Store.save('app/settings', { letter: A.set.letter }).catch(() => toast('保存できなかった'));
};
const fullLot = (s, l) => `${s.city}${l.o + G.z2h(l.c) || s.town} ${banchi(l.n)}`;
/** 手紙の項目（PDFと文のコピーで同じもの） */
const letItems = (s, L, q) => {
  const f = fullLot(s, L.lots[0]),
    more = L.lots.slice(1).map(l => banchi(l.n)),
    blank = '令和　　年　　月　　日（　）　午前・午後　　時　　分';
  return [
    ['測量する土地', fullLot(s, Site.target(s))],
    ['お立会いいただく土地', [f, ...more].join('、')],
    ...(LX.kind === 'ask'
      ? [
          ['日時', L.date ? `${wa(L.date)}　${L.time ? ji(L.time) + 'から' : ''}`.trim() : blank],
          ['集合場所', q.place],
          ['お持ちいただくもの', q.bring]
        ]
      : []),
    ['連絡先', [q.office, q.author && `担当 ${q.author}`, q.tel && `電話 ${q.tel}`].filter(Boolean).join('　') || '　']
  ].filter(e => e[1]);
};
const letText = (s, L) => {
  const q = letSet();
  return [
    L.name ? `${L.name} ${sama(L.name)}` : '',
    '',
    q.title,
    '',
    q.body,
    q.end,
    '',
    '記',
    ...letItems(s, L, q).map(([a, b]) => `・${a}：${b}`),
    '',
    q.office,
    q.author
  ]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};
const letPage = async (pp, s, L, orthoOf) => {
  const K = Pdf.kit,
    q = letSet(),
    x0 = 22,
    x1 = 188,
    W0 = x1 - x0;
  pp.page(210, 297);
  pp.text(wa(q.day && q.day > '2000' ? q.day : isoDay()).replace(/（.）$/, ''), x1, 19, 10.5, { al: 'r' });
  let y = 27;
  if (L.addr)
    for (const a of wrapText(pp, L.addr, 10, 92).slice(0, 3)) {
      pp.text(a, x0, y, 10);
      y += 5.2;
    }
  y = Math.max(y, 31) + 2;
  const nm = L.name ? `${L.name}　${sama(L.name)}` : '';
  if (nm) {
    const z = Math.min(15, (15 * 96) / Math.max(1, pp.em(nm, 1) * 15 * K.PT));
    pp.text(nm, x0, y, z, { b: 1 });
  } else {
    pp.text('様', x0 + 78, y, 15, { b: 1 });
    pp.path(
      [
        [
          [x0, y + 4],
          [x0 + 84, y + 4]
        ]
      ],
      { s: K.GR, w: 0.6 },
      false
    );
  }
  let r = Math.max(y + 10, 44);
  for (const [t, z] of [
    [q.oaddr, 9.5],
    [q.office, 12],
    [q.author && `担当　${q.author}`, 10.5],
    [q.tel && `電話　${q.tel}`, 10.5]
  ])
    if (t) {
      pp.text(t, x1, r, z, { al: 'r', b: z === 12 });
      r += z * 0.55 + 0.6;
    }
  y = Math.max(r + 5, 66);
  pp.text(q.title, 105, y, 14.5, { al: 'c', b: 1 });
  y += 11;
  for (const t of wrapText(pp, q.body, 10.5, W0)) {
    pp.text(t, x0, y, 10.5);
    y += 6.3;
  }
  if (q.end) {
    pp.text(q.end, x1, y, 10.5, { al: 'r' });
    y += 6.3;
  }
  y += 2.4;
  pp.text('記', 105, y, 11, { al: 'c' });
  y += 8;
  const ll = LX.map ? Site.ll(s, Site.center(Site.target(s))) : null,
    y0 = y;
  for (const [a, b] of letItems(s, L, q)) {
    const V = wrapText(pp, b, 10.5, W0 - 44 - (ll && y < y0 + 27 ? 27 : 0));
    pp.text(a, x0, y, 10, { b: 1, c: K.NAVY });
    V.forEach((t, i) => pp.text(t, x0 + 44, y + i * 5.6, 10.5));
    y += V.length * 5.6 + 1.7;
  }
  if (ll) {
    K.qr(pp, Site.gurl(ll), x1 - 22, y0 - 4, 22);
    pp.text('地図を開く', x1 - 11, y0 + 20.4, 7, { al: 'c', c: K.GR });
    y = Math.max(y, y0 + 25);
  }
  if (!LX.map) {
    pp.text('以上', x1, y + 3, 10.5, { al: 'r' });
    return;
  }
  let h = 280 - y;
  if (h < 62) {
    pp.text('（図は次のページ）', x1, y + 3, 9, { al: 'r', c: K.GR });
    pp.page(210, 297);
    pp.text(`${q.title}　案内図`, x0, 18, 11, { b: 1 });
    y = 24;
    h = 200;
  }
  const t = Site.target(s),
    bx = G.bbox(
      [t, ...L.lots]
        .flatMap(l => {
          const b = G.bbox(l.ring),
            c = Site.center(t),
            m = Math.hypot(b[2] - b[0], b[3] - b[1]) > 160;
          return m
            ? [c]
            : [
                [b[0], b[1]],
                [b[2], b[3]]
              ];
        })
        .concat(t.ring)
    ),
    C = [(bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2],
    sc =
      [250, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 5000].find(
        k => ((bx[2] - bx[0]) * 1000) / k <= W0 - 34 && ((bx[3] - bx[1]) * 1000) / k <= h - 26
      ) || 10000,
    V = K.view(x0, y, W0, h, C, sc),
    full = l => [l.ring, ...l.holes].map(e => e.map(V.X));
  pp.clip(x0, y, W0, h);
  if (Pdf.live && s.geo && !s.base && !Pdf.ready?.(s)) {
    const im = await orthoOf('map', V, 1000).catch(() => null);
    if (im) await pp.image(im, x0, y, W0, h, 0.6);
  }
  K.lotFills(pp, s, V);
  K.basemap(pp, s, V);
  pp.path(full(t), { f: K.ORF, a: 0.75 });
  for (const l of L.lots) pp.path(full(l), { f: K.BLF, a: 0.75 });
  K.lots(pp, s, V);
  for (const l of L.lots) for (const g of Site.seam(s, l)) pp.path([g.map(V.X)], { s: '#d6001c', w: 3.4 }, false);
  K.labels(pp, s, V, false, [...K.nBox(x1 - 8, y + 15, 15, 32), K.rr(x1 - 24, y + h - 5.5, 48, 11)], []);
  pp.unclip();
  K.frame(pp, x0, y, W0, h, K.INK, 0.7);
  K.north(pp, x1 - 8, y + 28, 0.85);
  const bm = sc <= 300 ? 10 : sc <= 600 ? 20 : sc <= 1500 ? 50 : 100;
  K.scalebar(pp, x1 - 5, y + h - 3.2, bm * V.k, bm);
  y += h + 3.4;
  let x = x0;
  for (const [f, n] of [
    [
      () =>
        pp.path(
          [
            [
              [x, y - 1.7],
              [x + 5, y - 1.7],
              [x + 5, y + 1.7],
              [x, y + 1.7]
            ]
          ],
          { f: K.ORF, s: K.OR, w: 1.1, j: 0 }
        ),
      '測量する土地'
    ],
    [
      () =>
        pp.path(
          [
            [
              [x, y - 1.7],
              [x + 5, y - 1.7],
              [x + 5, y + 1.7],
              [x, y + 1.7]
            ]
          ],
          { f: K.BLF, s: K.BL, w: 0.9, j: 0 }
        ),
      'お立会いいただく土地'
    ],
    ...(L.lots.some(l => Site.seam(s, l).length)
      ? [
          [
            () =>
              pp.path(
                [
                  [
                    [x, y],
                    [x + 6, y]
                  ]
                ],
                { s: '#d6001c', w: 3 },
                false
              ),
            'ご確認いただく境'
          ]
        ]
      : [])
  ]) {
    f();
    pp.text(n, x + 7.4, y, 8.5);
    x += 7.4 + pp.em(n) * 8.5 * K.PT + 6;
  }
  pp.text(K.SRC(s) + (s.fit === 'exact' ? '' : '。図の位置は推定'), x0, y + 5.4, 6.4, { c: K.GR });
  pp.text('図は法務局の地図をもとにした参考のもので、境界を確定するものではありません。', x0, y + 9, 6.8, { c: K.GR });
};
let ltN = 0;
const letPreview = async () => {
  const s = A.site,
    cv = $('#lt-pv'),
    L = LX.list[LX.cur];
  if (!cv || !L) return;
  const n = ++ltN;
  await Pdf.kit.script('lib/qrcode.js');
  await Pdf.prep?.(s);
  if (n !== ltN || !cv.isConnected) return;
  let first = true;
  const pp = new Pdf.CanvasPainter(() => {
    const c = first ? cv : document.createElement('canvas');
    first = false;
    c.width = 1000;
    c.height = 1414;
    return c.getContext('2d');
  });
  try {
    await letPage(pp, s, L, (id, V, px) => ortho(s, id, V, px));
  } catch (e) {
    console.error(e);
  }
  $('#lt-no').textContent = `${LX.cur + 1} / ${LX.list.length}　${L.name || 'お名前なし'}`;
};
const letterDlg = () => {
  const s = A.site;
  if (!s) return;
  if (!A.ready) return toast('保存してある内容を確認中。少し待って');
  LX.list = letterList(s);
  if (!LX.list.length) return dlg('立会のお願い文', [h('p', {}, '隣接の筆がない。地図で筆を押して「隣接に入れる」を選んで。')]);
  LX.cur = Math.max(
    0,
    LX.list.findIndex(l => l.on)
  );
  let t = 0;
  const soon = () => {
    clearTimeout(t);
    t = setTimeout(letPreview, 250);
  };
  const go = h('button', {
      id: 'lt-go',
      class: 'btn go',
      onclick: e =>
        run(e.currentTarget, async say => {
          const L = LX.list.filter(l => l.on),
            r = await Pdf.doc(
              '立会のお願い',
              async pp => {
                say('地図を読み込み中');
                await Pdf.prep?.(s);
                let k = 0;
                for (const l of L) {
                  say(`${++k} / ${L.length} 通目を作成中`);
                  await new Promise(z => setTimeout(z));
                  await letPage(pp, s, l, (id, V, px) => ortho(s, id, V, px));
                }
              },
              say
            ),
            ok = await saveFile(`立会の${LET[LX.kind].n}_${base([{ s }])}.pdf`, r.bytes);
          if (!ok) return;
          if (LX.mark) {
            for (const l of L) for (const q of l.lots) if (!D(q.i).tachi) edit(q.i, { tachi: 'req' }, true);
            render();
          }
          if (r.bad.length) dlg('PDFの確認', [h('p', {}, `PDFの字体にない字は〓にした：${r.bad.join('、')}。手で書き足して。`)]);
        })
    }),
    cnt = () => {
      const n = LX.list.filter(l => l.on).length;
      go.textContent = `${n}通のPDFを作る`;
      go.disabled = !n;
    };
  const q = letSet(),
    inp = (id, n, v, put, k = {}) =>
      h(
        'label',
        { class: 'f' },
        n,
        h(k.rows ? 'textarea' : 'input', {
          id,
          value: v,
          autocomplete: 'off',
          ...k,
          oninput: e => {
            put(e.target.value);
            soon();
          }
        })
      ),
    setS = k => v => {
      A.set[k] = v;
      clearTimeout(LX['t' + k]);
      LX['t' + k] = setTimeout(() => Store.save('app/settings', { [k]: v }).catch(() => {}), 500);
    };
  const rows = () =>
      LX.list.map((L, i) =>
        h(
          'div',
          { class: 'ov lr' + (i === LX.cur ? ' on' : '') },
          h(
            'header',
            {},
            h('input', {
              type: 'checkbox',
              checked: L.on,
              'aria-label': 'この人の分を作る',
              onchange: e => {
                L.on = e.target.checked;
                cnt();
              }
            }),
            h('input', {
              value: L.name,
              placeholder: 'お名前（空なら手書き用の線）',
              'aria-label': 'あて名',
              autocomplete: 'off',
              oninput: e => {
                L.name = e.target.value.trim();
                LX.cur = i;
                soon();
              }
            }),
            h(
              'button',
              {
                class: 'icon',
                'aria-label': 'この人の手紙を見る',
                onclick: () => {
                  LX.cur = i;
                  mark();
                  letPreview();
                }
              },
              ic('eye')
            )
          ),
          h('p', { class: 'note' }, L.lots.map(l => l.n).join('、') + (L.addr ? '　' + L.addr : '')),
          LX.kind === 'ask'
            ? h(
                'div',
                { class: 'grid2', style: 'gap:8px;grid-template-columns:1.35fr 1fr' },
                h('input', {
                  type: 'date',
                  'aria-label': '立会日',
                  value: L.date,
                  onchange: e => {
                    L.date = e.target.value;
                    for (const l of L.lots) edit(l.i, { date: L.date }, true);
                    LX.cur = i;
                    mark();
                    letPreview();
                  }
                }),
                h('input', {
                  type: 'time',
                  'aria-label': '時刻',
                  value: L.time,
                  onchange: e => {
                    L.time = e.target.value;
                    for (const l of L.lots) edit(l.i, { time: L.time }, true);
                    LX.cur = i;
                    mark();
                    letPreview();
                  }
                })
              )
            : null
        )
      ),
    box = h('div', { style: 'display:grid;gap:9px' }, rows()),
    mark = () => [...box.children].forEach((c, i) => c.classList.toggle('on', i === LX.cur)),
    step = d => {
      LX.cur = (LX.cur + d + LX.list.length) % LX.list.length;
      mark();
      letPreview();
    };
  dlg(
    '立会のお願い文',
    [
      h(
        'div',
        { class: 'lt' },
        h(
          'div',
          { style: 'display:grid;gap:14px;align-content:start' },
          h(
            'div',
            { class: 'segs', role: 'group', 'aria-label': '文の種類' },
            Object.entries(LET).map(([k, v]) =>
              h(
                'button',
                {
                  'aria-pressed': String(LX.kind === k),
                  onclick: () => {
                    LX.kind = k;
                    letterDlg();
                  }
                },
                v.n
              )
            )
          ),
          h('h3', {}, 'だれに出す？'),
          h('p', { class: 'note' }, '一覧に入れた所有者から作っている。同じ人の筆は1通にまとまる。日時は、立会の画面にも入る。'),
          box,
          h('h3', {}, '差出人'),
          h('p', { class: 'note' }, '一度入れると、次からも同じ内容が出る。電話が空だと、連絡先のない手紙になる。'),
          h(
            'div',
            { class: 'grid2' },
            inp('lt-o', '事務所名', q.office, setS('office')),
            inp('lt-a', '担当', q.author, setS('author')),
            inp('lt-t', '電話', q.tel, setS('tel'), { inputmode: 'tel' }),
            inp('lt-d', '事務所の住所', q.oaddr, setS('oaddr'))
          ),
          h('h3', {}, '文'),
          inp('lt-n', '題', q.title, v => letPut({ [LX.kind + 'T']: v })),
          inp('lt-b', '本文', q.body, v => letPut({ [LX.kind + 'B']: v }), { rows: 8 }),
          LX.kind === 'ask' ? inp('lt-p', '集合場所', q.place, v => letPut({ place: v })) : null,
          LX.kind === 'ask' ? inp('lt-m', 'お持ちいただくもの', q.bring, v => letPut({ bring: v })) : null,
          h(
            'div',
            { class: 'row' },
            h(
              'button',
              {
                class: 'btn sm',
                onclick: () => {
                  letPut({ [LX.kind + 'T']: LET[LX.kind].title, [LX.kind + 'B']: LET[LX.kind].body, ...LDEF });
                  letterDlg();
                }
              },
              'はじめの文に戻す'
            )
          ),
          h(
            'label',
            { class: 'chk' },
            h('input', {
              type: 'checkbox',
              checked: LX.map,
              onchange: e => {
                LX.map = e.target.checked;
                letPreview();
              }
            }),
            '図と地図のQRコードを入れる'
          ),
          h(
            'label',
            { class: 'chk' },
            h('input', {
              type: 'checkbox',
              checked: LX.mark,
              onchange: e => {
                LX.mark = e.target.checked;
              }
            }),
            '作ったら、立会を「依頼中」にする'
          )
        ),
        h(
          'div',
          { class: 'ltp' },
          h(
            'div',
            { class: 'step' },
            h('button', { 'aria-label': '前の人', onclick: () => step(-1) }, ic('prev')),
            h('span', { id: 'lt-no', role: 'status' }),
            h('button', { 'aria-label': '次の人', onclick: () => step(1) }, ic('next'))
          ),
          h('canvas', { id: 'lt-pv', width: 1000, height: 1414, role: 'img', 'aria-label': '手紙の見本' }),
          h(
            'button',
            { class: 'btn sm', onclick: () => copy(letText(s, LX.list[LX.cur]), 'この人の文をコピーした') },
            ic('copy'),
            'この人の文をコピー'
          )
        )
      ),
      h('div', { class: 'row bkgo' }, go)
    ],
    true
  );
  cnt();
  letPreview();
};

/* ================= 日程表・カレンダー ================= */
/** 現場（いくつでも）の立会を、日時の順に並べる */
const meetList = async (ids, say) => {
  const out = [];
  let k = 0;
  for (const id of ids) {
    say?.(`${++k} / ${ids.length} か所`);
    const own1 = id === A.sid && A.site,
      had = cache.has(id),
      s = own1 ? A.site : buildSite(await rawSite(id), id),
      m = own1 ? A.data : await Store.list(`sites/${id}/lots`);
    if (!had && !own1) cache.delete(id);
    for (const { no, l, role } of Site.rows(s))
      if (role === 'a') {
        const d = m.get(l.i) || {};
        if (d.tachi !== 'na') out.push({ id, s, no, l, d });
      }
  }
  const key = r => (r.d.date || '9999') + (r.d.date ? r.d.time || '99' : '');
  return out
    .map((r, i) => [r, i])
    .sort((a, b) => (key(a[0]) < key(b[0]) ? -1 : key(a[0]) > key(b[0]) ? 1 : a[1] - b[1]))
    .map(r => r[0]);
};
const dayS = d => {
  const [y, m, q] = d.split('-').map(Number);
  return `${m}/${q}（${'日月火水木金土'[new Date(y, m - 1, q).getDay()]}）`;
};
const meetPdf = async (ids, say) => {
  const R_ = (await meetList(ids, say)).filter(r => ids.length === 1 || r.d.date),
    K = Pdf.kit,
    many = ids.length > 1;
  if (!R_.length) throw new Error(many ? '日にちの決まった立会がまだない' : '隣接の筆がない');
  const TA = { '': 'まだ', req: '依頼中', set: '日程決定', done: '済' };
  return Pdf.doc(
    '立会 日程表',
    async pp => {
      const per = 19,
        N = Math.ceil(R_.length / per),
        rh = 12.6;
      for (let p = 0; p < N; p++) {
        pp.page(210, 297);
        pp.path(
          [
            [
              [14, 11],
              [16.2, 11],
              [16.2, 24],
              [14, 24]
            ]
          ],
          { f: K.OR }
        );
        pp.text('立会 日程表', 19, 14.4, 16, { b: 1 });
        pp.text(many ? `${new Set(R_.map(r => r.id)).size}か所の現場` : Site.full(A.site, Site.target(A.site)), 19, 21.8, 10.5, { c: K.NAVY });
        pp.text(
          [[A.set.office, A.set.author].filter(Boolean).join('　'), `${isoDay().replace(/-0?/g, '/')} 現在`, N > 1 ? `${p + 1} / ${N}` : '']
            .filter(Boolean)
            .join('　　'),
          196,
          21.8,
          8.5,
          { al: 'r', c: K.GR }
        );
        const X = [14, 47, many ? 97 : 77, 150, 172, 196],
          y0 = 28,
          Q = R_.slice(p * per, (p + 1) * per),
          box = (x, y, w, hh, f) =>
            pp.path(
              [
                [
                  [x, y],
                  [x + w, y],
                  [x + w, y + hh],
                  [x, y + hh]
                ]
              ],
              f
            ),
          fit = (t, x, y, w, z, k = {}) => {
            if (!t) return;
            const e = pp.em(t, k.b) * z * K.PT;
            pp.text(t, x, y, z * Math.min(1, w / Math.max(e, 0.1)), k);
          };
        box(14, y0, 182, 8, { f: K.NAVY });
        ['日時', many ? '現場・地番' : '地番', '所有者・住所', '立会', 'メモ'].forEach((t, i) =>
          pp.text(t, (X[i] + X[i + 1]) / 2, y0 + 4, 9, { al: 'c', b: 1, c: '#ffffff' })
        );
        Q.forEach((r, i) => {
          const y = y0 + 8 + i * rh,
            m = y + rh / 2,
            d = r.d,
            old = d.tachi === 'done';
          box(14, y, 182, rh, { f: old ? '#eceff2' : i % 2 ? '#f5f7fa' : '#ffffff' });
          if (d.date) {
            fit(dayS(d.date), X[0] + 2, m - (d.time ? 2.4 : 0), 29, 11, { b: 1 });
            if (d.time) fit(d.time, X[0] + 2, m + 2.9, 29, 10.5);
          } else pp.text('　　/　　（　）　　：', X[0] + 2, m, 8.5, { c: K.GR });
          if (many) {
            fit(nameOf(r.id), X[1] + 2, m - 2.5, 46, 8.5, { c: K.NAVY });
            fit(r.l.n, X[1] + 2, m + 2.6, 46, 11, { b: 1 });
          } else fit(r.l.n, X[1] + 2, m, 26, 12, { b: 1 });
          const w = X[3] - X[2] - 4;
          const ad = String(d.addr || '')
              .split('／')
              .filter(Boolean)
              .slice(0, 3),
            dz = ad.length > 1 ? 1.35 * (ad.length - 1) : 0;
          fit(d.owner, X[2] + 2, m - (ad.length ? 2.4 + dz : 0), w, ad.length > 2 ? 9 : 10);
          ad.forEach((t, k) => fit(t, X[2] + 2, m + 3 - dz + k * 3, w, ad.length > 1 ? 7 : 7.6, { c: K.GR }));
          pp.text(TA[d.tachi || ''], (X[3] + X[4]) / 2, m, 9, { al: 'c', b: d.tachi === 'done' });
          const M = wrapText(pp, d.memo || '', 7, X[5] - X[4] - 3).slice(0, 3);
          M.forEach((t, k) => pp.text(t, X[4] + 1.5, m + (k - (M.length - 1) / 2) * 3.3, 7));
        });
        const ye = y0 + 8 + Q.length * rh;
        for (let i = 1; i <= Q.length; i++)
          pp.path(
            [
              [
                [14, y0 + 8 + i * rh],
                [196, y0 + 8 + i * rh]
              ]
            ],
            { s: '#aab4c0', w: 0.35 },
            false
          );
        for (const x of X.slice(1, -1))
          pp.path(
            [
              [
                [x, y0 + 8],
                [x, ye]
              ]
            ],
            { s: '#aab4c0', w: 0.35 },
            false
          );
        box(14, y0, 182, ye - y0, { s: K.NAVY, w: 0.9, j: 0 });
      }
    },
    say
  );
};
/** カレンダーに読み込めるファイル（.ics）。同じ現場・同じ時刻の筆は1つの予定にする */
const meetIcs = L => {
  const z = n => String(n).padStart(2, '0'),
    U = d => `${d.getUTCFullYear()}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}T${z(d.getUTCHours())}${z(d.getUTCMinutes())}00Z`,
    esc = t =>
      String(t)
        .replace(/\\/g, '\\\\')
        .replace(/\n/g, '\\n')
        .replace(/([,;])/g, '\\$1'),
    te = new TextEncoder(),
    fold = l => {
      const o = [];
      let b = '',
        n = 0;
      for (const c of l) {
        const k = te.encode(c).length;
        if (n + k > 73) {
          o.push(b);
          b = ' ';
          n = 1;
        }
        b += c;
        n += k;
      }
      o.push(b);
      return o.join('\r\n');
    },
    E = new Map();
  for (const r of L) {
    if (!r.d.date) continue;
    const k = [r.id, r.d.date, r.d.time || ''].join('|');
    E.has(k) ? E.get(k).push(r) : E.set(k, [r]);
  }
  const now = new Date(),
    out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//fude-map//JA', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const R_ of E.values()) {
    const { id, s, d } = R_[0],
      own2 = [...new Set(R_.map(r => r.d.owner).filter(Boolean))],
      ll = Site.ll(s, Site.center(Site.target(s))),
      day = d.date.replace(/-/g, '');
    out.push('BEGIN:VEVENT', `UID:${id}.${R_[0].l.i}@fude-map`, `DTSTAMP:${U(now)}`, `SEQUENCE:${Math.floor(now / 6e4) % 2e9}`);
    if (d.time) {
      const t0 = new Date(`${d.date}T${d.time}:00+09:00`);
      out.push(`DTSTART:${U(t0)}`, `DTEND:${U(new Date(+t0 + 36e5))}`);
    } else {
      const e = new Date(`${d.date}T00:00:00Z`);
      e.setUTCDate(e.getUTCDate() + 1);
      out.push(`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${e.toISOString().slice(0, 10).replace(/-/g, '')}`);
    }
    out.push(
      `SUMMARY:${esc(`立会 ${R_.map(r => r.l.n).join('・')}${own2.length ? `（${own2.join('、')}）` : ''}`)}`,
      `LOCATION:${esc(Site.full(s, Site.target(s)))}`,
      `DESCRIPTION:${esc([`現場：${nameOf(id)}`, ...R_.map(r => [r.l.n, r.d.owner, r.d.addr, r.d.memo].filter(Boolean).join('　')), ll ? Site.gurl(ll) : ''].filter(Boolean).join('\n'))}`,
      ...(ll ? [`GEO:${ll[0].toFixed(6)};${ll[1].toFixed(6)}`] : []),
      'END:VEVENT'
    );
  }
  out.push('END:VCALENDAR');
  return { n: E.size, text: out.map(fold).join('\r\n') + '\r\n' };
};
const meetOut = (kind, ids) => async say => {
  const nm = ids.length > 1 ? `${ids.length}か所` : base([{ s: A.site }]);
  if (kind === 'pdf') {
    const r = await meetPdf(ids, say);
    return saveFile(`立会日程表_${nm}.pdf`, r.bytes);
  }
  const c = meetIcs(await meetList(ids, say));
  if (!c.n) throw new Error('日にちの入った立会がまだない。日にちを入れてからもう一度');
  return saveFile(`立会_${nm}.ics`, c.text);
};
{
  const O = PANEL.meet;
  PANEL.meet = s => {
    const L = O(s);
    L.splice(
      3,
      0,
      h(
        'div',
        { class: 'row' },
        h('button', { id: 'bLet', class: 'btn sm', disabled: !A.ready, onclick: letterDlg }, ic('file'), 'お願い文を作る'),
        h('button', { class: 'btn sm', disabled: !A.ready, onclick: e => run(e.currentTarget, meetOut('pdf', [A.sid])) }, '日程表'),
        h('button', { class: 'btn sm', disabled: !A.ready, onclick: e => run(e.currentTarget, meetOut('ics', [A.sid])) }, 'カレンダーへ')
      )
    );
    return L;
  };
}
