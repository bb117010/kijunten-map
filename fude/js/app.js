/* 画面の動き（現場の切りかえ・筆の情報・一覧・立会） */
const $ = (q, r = document) => r.querySelector(q),
  $$ = (q, r = document) => [...r.querySelectorAll(q)];
/** 要素を作る。文字はすべてテキストとして入れる */
const h = (t, a = {}, ...k) => {
  const e = document.createElement(t);
  for (const [n, v] of Object.entries(a)) {
    if (v === null || v === undefined || v === false) continue;
    if (n.startsWith('on')) e.addEventListener(n.slice(2), v);
    else if (n === 'class') e.className = v;
    else if (n === 'value') e.value = v;
    else if (n === 'checked') e.checked = v;
    else e.setAttribute(n, v === true ? '' : v);
  }
  for (const c of k.flat(9)) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
};
const ic = n => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
    u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', '#i-' + n);
  s.append(u);
  s.setAttribute('aria-hidden', 'true');
  return s;
};
const LIVE = !!window.FUDE_LIVE; // 自分のサーバーに置いた版（地理院の地図をその場で読み込む）
const BUILT = []; // はじめから入れておく現場（公開版はなし）
const CHI = [
  '宅地',
  '田',
  '畑',
  '山林',
  '原野',
  '雑種地',
  '公衆用道路',
  '用悪水路',
  '水道用地',
  'ため池',
  '池沼',
  '堤',
  '井溝',
  '保安林',
  '公園',
  '墓地',
  '境内地',
  '学校用地',
  '鉄道用地',
  '牧場',
  '運河用地',
  '鉱泉地',
  '塩田'
];
const phone = matchMedia('(max-width: 859px)');
const A = {
  sid: null,
  site: null,
  sites: new Map(),
  data: new Map(),
  ready: false,
  tab: 'lot',
  sel: null,
  color: 'kind',
  set: {},
  unsub: [],
  sort: 'no',
  q: '',
  ph: 'peek'
};

/* ---------- お知らせ・窓 ---------- */
let tT = 0;
const toast = (m, ms = 3200) => {
  const e = $('#toast');
  e.textContent = m;
  e.classList.add('on');
  clearTimeout(tT);
  tT = setTimeout(() => e.classList.remove('on'), ms);
};
const dlg = (title, body, wide) => {
  const d = $('#dlg');
  d.className = wide ? 'wide' : '';
  d.replaceChildren(
    h('div', { class: 'dh' }, h('h2', {}, title), h('button', { class: 'icon', 'aria-label': 'とじる', onclick: () => d.close() }, ic('x'))),
    h('div', { class: 'db' }, body)
  );
  if (!d.open) d.showModal();
  return d;
};
$('#dlg').addEventListener('click', e => {
  if (e.target === $('#dlg')) $('#dlg').close();
});
const copy = async (t, m) => {
  try {
    await navigator.clipboard.writeText(t);
    toast(m || 'コピーした');
  } catch {
    const x = h('textarea', { rows: 10, readonly: true });
    x.value = t;
    dlg('コピー', [h('p', { class: 'note' }, 'ここから長押し・Ctrl+Cでコピーできる'), x]);
    x.select();
  }
};

/* ---------- 地図 ---------- */
const map = new MapView($('#map'), {
  pick: l => {
    pick(l?.i || null);
  },
  view: k => {
    if (k === 'pan') A.follow = false;
  },
  goal: n => LIVE && gpsGoal(n),
  mlen: (a, b) => mlen(a, b),
  roadTap: m => roadTap(m),
  measure: m => {
    map.ms.push(m);
    drawTool();
  },
  alTap: q => alTap(q),
  alMove: (x, y) => alMove(x, y)
});
map.live = LIVE;
map.data = i => A.data.get(i);
const D = i => A.data.get(i) || {};
const inset = () => {
  const p = $('#panel'),
    H = $('#stage').clientHeight,
    b = phone.matches && !p.classList.contains('off') ? Math.min(p.offsetHeight, H * 0.55) : 0;
  map.inset = phone.matches ? { t: 54, r: 0, b, l: 0 } : { t: 0, r: 0, b: 0, l: 0 };
  document.documentElement.style.setProperty('--pb', (phone.matches && !p.classList.contains('off') ? p.offsetHeight : 0) + 'px');
  map.redraw();
};
const home = () => {
  const s = A.site;
  if (!s) return;
  let b = G.bbox(Site.target(s).ring);
  const w = Math.max(b[2] - b[0], b[3] - b[1]),
    m = Math.max(14, w * 0.55);
  map.fit([b[0] - m, b[1] - m, b[2] + m, b[3] + m], 4, 14);
};
/** 下のパネルに隠れていたら、見える所まで動かす */
const show = l => {
  const q = map.toPx(Site.label(l).p),
    i = map.inset,
    x0 = i.l + 40,
    x1 = map.w - i.r - 60,
    y0 = i.t + 30,
    y1 = map.h - i.b - 40;
  if (q[0] < x0 || q[0] > x1 || q[1] < y0 || q[1] > y1) {
    map.v.x += (q[0] - (x0 + x1) / 2) / map.v.s;
    map.v.y -= (q[1] - (y0 + y1) / 2) / map.v.s;
  }
  map.redraw();
};
const pick = (id, move) => {
  A.sel = id;
  map.sel = id;
  const l = id && A.site.by.get(id);
  if (l && move && map.v.s < 2.5) map.v.s = 3.4;
  if (A.tab !== 'lot' && id && !move) tab('lot');
  else render();
  if (phone.matches && id && A.ph === 'peek' && A.tab === 'lot') {
  }
  if (l) show(l);
};

/* ---------- 背景・くらべる ---------- */
const BASES = [
  ['map', '地図'],
  ['osm', 'OSM', 'OpenStreetMap'],
  ['photo', '写真'],
  ['y70', '70年代', '1974〜78年の写真'],
  ['y60', '60年代', '1961〜69年の写真']
];
const OLD = LIVE
  ? [
      ['y87', '1987〜90年'],
      ['y84', '1984〜86年'],
      ['y79', '1979〜83年'],
      ['y70', '1974〜78年'],
      ['y60', '1961〜69年'],
      ['y45', '1945〜50年']
    ]
  : [];
/** いまの現場で出せる背景。OSMは、公開版ならどこでも、Claudeの中の版では画像を入れてある現場だけ */
const baseList = () => BASES.filter(([k]) => k !== 'osm' || (LIVE ? A.site?.geo : A.site?.img?.osm));
/** 背景を選ぶボタン。70年代・60年代のほかの年代は、右はしの▾から */
const baseBtns = (cur, set, skip) => {
  const more = OLD.some(o => o[0] === cur) && !BASES.some(b => b[0] === cur),
    pick = k => {
      set(k);
      if (LIVE && OLD.some(o => o[0] === k) && !A.oldNote && !A.site.sh?.[k]) {
        A.oldNote = true;
        toast('昔の写真は、場所によって10mくらいずれている。「重ねる」から直せる', 4500);
      }
    };
  return [
    ...baseList()
      .filter(([k]) => k !== skip && !(more && /^y/.test(k)))
      .map(([k, n, t]) => h('button', { 'aria-pressed': String(cur === k), title: t, onclick: () => pick(k) }, n)),
    OLD.length
      ? h(
          'select',
          {
            class: more ? 'on' : 'more',
            'aria-label': 'ほかの年代の写真',
            title: 'ほかの年代の写真',
            onchange: e => {
              if (e.target.value) pick(e.target.value);
            }
          },
          h('option', { value: '', selected: !more, disabled: more }, 'ほか'),
          OLD.filter(([k]) => k !== skip).map(([k, n]) => h('option', { value: k, selected: more && k === cur }, n))
        )
      : null
  ].filter(Boolean);
};
const bases = () => {
  const s = A.site,
    has = !!s.img || (LIVE && s.geo),
    B = $('#bases');
  if (!has) map.base = 'none';
  else if (map.base === 'none' && !A.none) map.base = Store.pref('base') || 'photo';
  if (map.base === 'osm' && !baseList().some(b => b[0] === 'osm')) map.base = 'map';
  if (map.cmp?.layer === 'osm' && !baseList().some(b => b[0] === 'osm')) map.cmp.layer = 'map';
  const setB = k => {
    map.base = k;
    A.none = false;
    Store.pref('base', k);
    bases();
    if (LIVE && A.tab === 'over' && A.ready) render();
  };
  B.replaceChildren(...baseBtns(map.base, setB));
  B.hidden = !has;
  $('#bCmp').hidden = !has;
  $('#bCmp').setAttribute('aria-pressed', String(!!map.cmp));
  const c = $('#cmpBar');
  c.hidden = !map.cmp;
  if (map.cmp)
    c.replaceChildren(
      h('span', {}, '左'),
      ...baseBtns(
        map.cmp.layer,
        k => {
          map.cmp.layer = k;
          bases();
        },
        map.base
      )
    );
  if (map.cmp?.layer === map.base) {
    map.cmp.layer = map.base === 'y60' ? 'photo' : 'y60';
    return bases();
  }
  credit();
  map.redraw();
};
$('#bCmp').onclick = () => {
  map.cmp = map.cmp ? null : { layer: map.base === 'y60' ? 'photo' : 'y60', x: 0.5 };
  bases();
};
$('#bIn').onclick = () => map.zoom(1.6);
$('#bOut').onclick = () => map.zoom(1 / 1.6);
$('#bHome').onclick = () => {
  pick(A.site.target);
  home();
};
const bases0 = () => {
  $('#bases').hidden = $('#cmpBar').hidden = $('#bCmp').hidden = true;
  map.cmp = null;
  $('#credit').replaceChildren();
};
const credit = () => {
  const s = A.site,
    on = [map.base, map.cmp?.layer].filter(k => k && k !== 'none'),
    a = (href, t, title) => h('a', { href, target: '_blank', rel: 'noopener', title }, t),
    L = [],
    sm = phone.matches;
  if (on.some(k => k !== 'osm'))
    L.push(
      a(
        'https://maps.gsi.go.jp/development/ichiran.html',
        LIVE ? (map.base === 'map' && !map.cmp && !sm ? '国土地理院最適化ベクトルタイル' : '国土地理院') : '地理院タイル'
      )
    );
  if (on.includes('osm'))
    L.push(
      a('https://www.openstreetmap.org/copyright', sm ? '© OpenStreetMap' : '© OpenStreetMap contributors', 'OpenStreetMapの著作権とライセンス')
    );
  if (map.hz) L.push(a(HZ.credit, sm ? 'ハザードマップポータル' : 'ハザードマップポータルサイト', 'ハザードマップの出典'));
  L.push(a(LNK.xml(s.city), sm ? '法務省の地図を加工' : '法務省 登記所備付地図データを加工', `${s.city}の地図XML（G空間情報センター）`));
  $('#credit').replaceChildren(...L.flatMap((e, i) => (i ? ['・', e] : [e])));
};
const legend = () => {
  const m = map.mode,
    L = $('#legend');
  let r = [];
  if (m === 'tachi')
    r = [
      ['', 'まだ'],
      ['req', '依頼中'],
      ['set', '日程決定'],
      ['done', '済'],
      ['na', '不要']
    ].map(([k, n]) => [TACHI_C[k], n]);
  else if (m === 'chimoku') {
    const u = new Set([...A.data.values()].map(d => d.chimoku).filter(Boolean));
    r = [...u].map(n => [CHI_C[n] || '#e3a7c4', n]);
    if (!r.length) r = [[null, '地目がまだ入っていない']];
  } else if (m === 'owner') {
    const u = [...new Set([...A.data.values()].map(d => d.owner).filter(Boolean))];
    r = u.slice(0, 9).map(n => {
      let q = 7;
      for (const ch of n.replace(/\s/g, '')) q = (q * 31 + ch.codePointAt(0)) >>> 0;
      return [QUAL[q % QUAL.length], n];
    });
    if (!r.length) r = [[null, '所有者がまだ入っていない']];
  }
  L.hidden = !r.length && !map.hz;
  L.replaceChildren(
    map.hz ? HZ.legend(map.hz) : '',
    ...r.map(([c, n]) => {
      const i = h('i');
      if (c) i.style.background = c;
      else i.hidden = true;
      return h('span', {}, i, n);
    })
  );
};

/* ---------- 現場の切りかえ ---------- */
/** 現場のID。はじめから入っている分と、自分で足した分 */
const siteIds = () => [...BUILT.map(b => b[0]), ...[...A.sites].filter(([, d]) => d.geom).map(([i]) => i)];
const titleOf = id => BUILT.find(b => b[0] === id)?.[1] || A.sites.get(id)?.title || '現場',
  nameOf = id => A.sites.get(id)?.name || titleOf(id);
const madeOf = id => A.sites.get(id)?.made || (BUILT.length ? `2026-12-24T03:00:0${9 - BUILT.findIndex(b => b[0] === id)}.000Z` : '');
/** 現場の年。決めていなければ、作った日の年 */
const yearOf = id => A.sites.get(id)?.year || new Date(madeOf(id) || Date.now()).getFullYear();
/** [年, [現場のID…]] を新しい順に */
const byYear = () => {
  const m = new Map();
  for (const i of siteIds().sort((a, b) => (madeOf(a) < madeOf(b) ? 1 : -1))) {
    const y = yearOf(i);
    m.has(y) ? m.get(y).push(i) : m.set(y, [i]);
  }
  return [...m].sort((a, b) => b[0] - a[0]);
};
/** 上の帯： 年のボタン（一覧を開く）と、その年の現場 */
const siteTabs = () => {
  const Y = byYear(),
    y = A.sid && (BUILT.some(b => b[0] === A.sid) || A.sites.has(A.sid)) ? yearOf(A.sid) : Y[0]?.[0],
    L = Y.find(e => e[0] === y)?.[1] || [],
    b = $('#year');
  b.hidden = !Y.length;
  b.replaceChildren(ic('folder'), `${y}年`, ic('down'));
  $('#sites').replaceChildren(
    ...L.map(i => h('button', { 'aria-current': String(i === A.sid), onclick: () => openSite(i) }, nameOf(i))),
    h('button', { class: 'add', onclick: () => newSite() }, ic('plus'), '現場を足す')
  );
  const c = $('#sites [aria-current=true]');
  if (c && $('#sites').scrollWidth > $('#sites').clientWidth) c.scrollIntoView({ inline: 'center', block: 'nearest' });
  if (A.listing) drawYears();
};
const cache = new Map();
const rawSite = async id => {
  if (cache.has(id)) return cache.get(id);
  let j;
  if (BUILT.some(b => b[0] === id)) {
    const r = await fetch(`data/${id}.json`);
    if (!r.ok) throw new Error('現場のデータを読み込めない');
    j = await r.json();
  } else {
    const d = A.sites.get(id);
    if (!d?.geom) throw new Error('この現場のデータが見つからない');
    j = { ...Store.unzip(d.geom), id, title: d.title };
  }
  cache.set(id, j);
  return j;
};
const buildSite = (j, id) => {
  const o = A.sites.get(id) || {};
  const k = {
    ...j,
    id,
    tol: o.tol,
    roads: o.roads || j.roads,
    rmap: o.rmap || j.rmap,
    pn: o.pn ?? j.pn,
    sim: o.sim || j.sim,
    sh: o.sh || j.sh,
    sh0: j.sh,
    split: o.split || j.split
  };
  if (o.target) Object.assign(k, { target: o.target, adj: o.adj || [], near: o.near || [] });
  else if (o.adj) k.adj = o.adj;
  if (o.T) {
    k.T = o.T;
    k.rough = !!o.rough;
    if (o.geo) {
      k.fit = 'estimated';
      k.zone = o.zone || k.zone;
      k.c = o.c || k.c;
    }
  }
  return Site.build(k);
};
/** はじめに開く現場。ひとつも無ければ null */
const firstSite = () => byYear()[0]?.[1][0] || null;
let openN = 0;
const openSite = async (id, st) => {
  const n = ++openN;
  showList(false);
  closeTool();
  A.unsub.forEach(f => f());
  A.unsub = [];
  A.sid = id;
  A.data = new Map();
  A.ready = false;
  A.site = null;
  A.sel = null;
  map.over = [];
  map.site = null;
  map.redraw();
  siteTabs();
  document.body.classList.toggle('ro', isView(id));
  if (isView(id)) A.tab = 'lot';
  else {
    Store.pref('site', id);
    if (LIVE && location.hash.startsWith('#v=')) history.replaceState(null, '', location.pathname);
  }
  $('#body').scrollTop = 0;
  A.q = '';
  $('#load').hidden = false;
  $('#load').replaceChildren(h('p', {}, '地図を読み込み中'));
  document.body.classList.toggle('empty', !id);
  if (!id) {
    bases0();
    render();
    return welcome();
  }
  try {
    const j = await rawSite(id);
    if (n !== openN) return;
    const s = (A.site = buildSite(j, id));
    map.setSite(s);
    $('#load').hidden = true;
    A.sel = map.sel = st?.sel && s.by.has(st.sel) ? st.sel : s.target;
    bases();
    if (st?.v) {
      map.v = st.v;
      map.redraw();
    } else home();
    if (Store.mode !== 'wait') watch();
    render();
  } catch (e) {
    if (n === openN) {
      $('#load').hidden = false;
      $('#load p').textContent = e.message;
    }
  }
};
/** 保存してある内容（筆の情報・重ねるデータ）を見張る */
const watch = () => {
  const id = A.sid;
  if (!A.site || A.unsub.length) return;
  const t = setTimeout(() => {
    if (!A.ready && A.sid === id) {
      A.late = true;
      render();
    }
  }, 10000);
  A.unsub.push(
    () => clearTimeout(t),
    Store.col(
      `sites/${id}/lots`,
      (m, sure) => {
        if (A.sid !== id) return;
        if (sure) {
          A.ready = true;
          A.late = false;
          clearTimeout(t);
        }
        A.data = m;
        for (const [k, v] of pend) if (v.sid === id) A.data.set(k, { ...(A.data.get(k) || {}), ...v.d });
        refresh();
      },
      () => {
        A.late = true;
        render();
      }
    ),
    Store.col(`sites/${id}/over`, m => {
      if (A.sid === id) syncOver(id, m);
    })
  );
};
/** ほかの人・端末の書き込みで描き直す。入力中なら、終わるまで待つ */
let dirty = false;
const refresh = () => {
  map.redraw();
  legend();
  if ($('#body').contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
    dirty = true;
    return;
  }
  render();
};
$('#body').addEventListener('focusout', () =>
  setTimeout(() => {
    if (dirty && !($('#body').contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) {
      dirty = false;
      render();
    }
  }, 60)
);
/** 筆の情報を書きかえる（少し待ってからまとめて保存） */
const pend = new Map();
const edit = (i, patch, now) => {
  const sid = A.sid;
  A.data.set(i, { ...D(i), ...patch });
  const p = pend.get(i) || { sid, d: {} };
  if (p.sid !== sid) {
    flush(i);
  }
  const e = pend.get(i) || { sid, d: {} };
  Object.assign(e.d, patch);
  pend.set(i, e);
  clearTimeout(e.t);
  e.t = setTimeout(() => flush(i), now ? 0 : 600);
  map.redraw();
  legend();
};
const flush = i => {
  const e = pend.get(i);
  if (!e) return;
  clearTimeout(e.t);
  const d = { ...e.d };
  Store.save(`sites/${e.sid}/lots/${i}`, d).then(
    () => {
      if (pend.get(i) === e && JSON.stringify(e.d) === JSON.stringify(d)) pend.delete(i);
    },
    x => {
      toast(x?.code === 'quota_exceeded' ? '保存できる量をこえた' : '保存できなかった。つながったら、もう一度入れてみて');
    }
  );
};
addEventListener('pagehide', () => {
  for (const i of pend.keys()) flush(i);
});
/** この画面で書いたばかりの現場。保存が一覧にのるまでの間に来た、古い一覧で消さないため */
const fresh = new Map(),
  putLocal = (id, d) => {
    A.sites.set(id, d);
    fresh.set(id, Date.now());
  };
const saveOf = (id, p) => {
    putLocal(id, { ...(A.sites.get(id) || {}), ...p });
    return Store.save(`sites/${id}`, p).catch(() => toast('保存できなかった'));
  },
  saveSite = p => saveOf(A.sid, p);

/* ---------- パネル ---------- */
/** 見本を開いているあいだ、いつも上に出しておく */
const sampleBar = () =>
  h(
    'div',
    { class: 'smp' },
    h('b', {}, '見本を見ているところ'),
    h(
      'div',
      { class: 'row' },
      siteBtn('btn sm'),
      ...(LIVE
        ? [
            h('button', { class: 'btn sm', onclick: () => pasteSites() }, ic('copy'), 'コピーを貼りつける'),
            h('button', { class: 'btn sm', onclick: () => vaultDlg() }, ic('key'), '合言葉で開く')
          ]
        : []),
      h('button', { class: 'btn sm', onclick: () => dropSite('sample') }, ic('trash'), '見本を消す')
    )
  );
const PANEL = {};
const render = () => {
  const s = A.site;
  if (!s) {
    $$('#body section').forEach(e => {
      e.hidden = true;
    });
    return;
  }
  if (A.tab === 'split' && !s.split) A.tab = 'lot';
  $('#t-split').hidden = !s.split;
  $$('#tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.t === A.tab)));
  $$('#body section').forEach(e => {
    e.hidden = e.id !== 'p-' + A.tab;
  });
  const p = $('#p-' + A.tab),
    y = $('#body').scrollTop;
  p.replaceChildren(...(A.sid === 'sample' ? [sampleBar()] : []), ...PANEL[A.tab](s).filter(Boolean));
  $('#body').scrollTop = y;
  if (A.tab !== 'sim') map.sim = null;
  map.split = A.tab === 'split' ? Split.cur : null;
  map.mode = A.tab === 'meet' ? 'tachi' : A.color;
  legend();
  map.redraw();
};
const tab = t => {
  if (map.tool) closeTool();
  const same = A.tab === t;
  A.tab = t;
  $('#body').scrollTop = 0;
  render();
  if (phone.matches) {
    if (same) sheet(A.ph === 'peek' ? 'half' : A.ph === 'half' ? 'full' : 'peek');
    else if (A.ph === 'peek' && t !== 'lot') sheet('half');
  }
};
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) tab(b.dataset.t);
});
$('#tabs').addEventListener('keydown', e => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!d) return;
  const B = $$('#tabs button:not([hidden])'),
    i = (B.indexOf(document.activeElement) + d + B.length) % B.length;
  B[i].focus();
  tab(B[i].dataset.t);
});
/* スマホの下パネルの高さ */
const H = k => {
  const f = $('#stage').clientHeight;
  return { peek: 124, half: Math.round(f * 0.5), full: f - 8 }[k];
};
const mid = () => {
  const i = map.inset;
  return [i.l + (map.w - i.l - i.r) / 2, i.t + (map.h - i.t - i.b) / 2];
};
/** 高さを変えても、見えている範囲の真ん中がずれないようにする */
const sheet = k => {
  A.ph = k;
  if (!phone.matches) return inset();
  const c = map.toM(mid()),
    p = $('#panel');
  p.style.transition = 'none';
  p.style.setProperty('--ph', H(k) + 'px');
  inset();
  const d = map.toM(mid());
  map.v.x += c[0] - d[0];
  map.v.y += c[1] - d[1];
  map.redraw();
};
{
  const g = $('#grip');
  let y = 0,
    h0 = 0,
    mv = 0,
    on = false;
  g.addEventListener('pointerdown', e => {
    on = true;
    y = e.clientY;
    h0 = $('#panel').offsetHeight;
    mv = 0;
    g.setPointerCapture(e.pointerId);
    $('#panel').classList.add('drag');
  });
  g.addEventListener('pointermove', e => {
    if (!on) return;
    mv = Math.max(mv, Math.abs(e.clientY - y));
    $('#panel').style.setProperty('--ph', Math.max(90, Math.min(H('full'), h0 + y - e.clientY)) + 'px');
    inset();
  });
  const up = e => {
    if (!on) return;
    on = false;
    $('#panel').classList.remove('drag');
    if (mv < 6) return sheet(A.ph === 'peek' ? 'half' : A.ph === 'half' ? 'full' : 'peek');
    const c = $('#panel').offsetHeight;
    sheet(['peek', 'half', 'full'].sort((a, b) => Math.abs(H(a) - c) - Math.abs(H(b) - c))[0]);
  };
  g.addEventListener('pointerup', up);
  g.addEventListener('pointercancel', up);
  g.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      sheet(A.ph === 'full' ? 'peek' : A.ph === 'half' ? 'full' : 'half');
    }
  });
}
new ResizeObserver(() => {
  if (phone.matches) $('#panel').style.setProperty('--ph', H(A.ph) + 'px');
  inset();
}).observe($('#stage'));
new MutationObserver(() => map.redraw()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => map.redraw());

const lock = () =>
  A.ready ? null : h('p', { class: 'note' }, A.late ? '保存先につながらない。つながるまで、書き込みはできない。' : '保存してある内容を確認中…');
const chiSel = (i, id) => {
  const v = D(i).chimoku || '';
  return h(
    'select',
    {
      id,
      'aria-label': '地目',
      disabled: !A.ready,
      onchange: e => {
        edit(i, { chimoku: e.target.value }, true);
      }
    },
    h('option', { value: '' }, '地目'),
    ...(v && !CHI.includes(v) ? [v] : []).concat(CHI).map(c => h('option', { value: c, selected: c === v }, c))
  );
};
const own = (i, id) =>
  h('input', {
    id,
    'aria-label': '所有者',
    placeholder: '所有者',
    autocomplete: 'off',
    disabled: !A.ready,
    value: D(i).owner || '',
    oninput: e => edit(i, { owner: e.target.value }),
    onchange: () => flush(i)
  });
const TS = [
  ['', 'まだ'],
  ['req', '依頼中'],
  ['set', '日程決定'],
  ['done', '済'],
  ['na', '不要']
];
const tachi = i =>
  h(
    'div',
    { class: 'segs', role: 'group', 'aria-label': '立会' },
    TS.map(([k, n]) =>
      h(
        'button',
        {
          'aria-pressed': String((D(i).tachi || '') === k),
          disabled: !A.ready,
          onclick: e => {
            edit(i, { tachi: k }, true);
            render();
          }
        },
        n
      )
    )
  );
const when = i =>
  D(i).tachi && D(i).tachi !== 'na'
    ? h(
        'div',
        { class: 'grid2' },
        h(
          'label',
          { class: 'f' },
          '立会日',
          h('input', {
            type: 'date',
            id: 'd-' + i,
            disabled: !A.ready,
            value: D(i).date || '',
            onchange: e => edit(i, { date: e.target.value }, true)
          })
        ),
        h(
          'label',
          { class: 'f' },
          '時刻',
          h('input', {
            type: 'time',
            id: 'h-' + i,
            disabled: !A.ready,
            value: D(i).time || '',
            onchange: e => edit(i, { time: e.target.value }, true)
          })
        )
      )
    : null;
const roleP = r => h('span', { class: 'pill ' + r }, { t: '申請地', a: '隣接', o: '周辺' }[r]);
const toN = v => {
  const n = parseFloat(G.z2h(v ?? '').replace(/,/g, ''));
  return isNaN(n) ? null : n;
};

/* ----- 筆 ----- */
/** 申請地の道具（写真・リンク・逆打ち・分筆）。それぞれのファイルが、ここに足す。 o=並び i=絵 n=名前 f=動き */
const LOT_TOOLS = [],
  lotTools = s =>
    h(
      'div',
      { class: 'tiles' },
      LOT_TOOLS.sort((a, b) => a.o - b.o).map(t => h('button', { onclick: () => t.f(s) }, ic(t.i), t.n))
    );
PANEL.lot = s => {
  const l = s.by.get(A.sel) || Site.target(s),
    i = l.i,
    r = Site.role(s, l),
    d = D(i),
    R_ = Site.rows(s),
    main = R_.filter(q => q.role !== 'o'),
    seq = r === 'o' ? R_.filter(q => q.role === 'o') : main,
    k = seq.findIndex(q => q.l === l),
    go = n => {
      const q = seq[(k + n + seq.length) % seq.length];
      if (q) pick(q.l.i, true);
    },
    ll = Site.ll(s, Site.center(l)),
    tc = r === 'a' ? Site.touch(s, l) : null,
    A2 = G.floor2(l.area);
  const tol = h('div', { class: 'note tol' }),
    judge = () => {
      const e = D(i),
        t = toN(e.toki),
        m = toN(e.jis),
        k = A.sites.get(A.sid)?.tol || '甲二';
      tol.hidden = t === null || t <= 0;
      if (tol.hidden) return;
      const T = G.tol(k, t),
        one = (n, v) => {
          const x = Math.round((v - t) * 100) / 100,
            ok = Math.abs(x) <= T;
          return [
            h('span', {}, `${n}と登記の差`),
            h('span', {}, `${x >= 0 ? '+' : '−'}${G.fmt(Math.abs(x))} ㎡`),
            h('b', { class: ok ? 'in' : 'over' }, ok ? '公差の中' : '公差の外')
          ];
        };
      tol.replaceChildren(
        ...one('図面', A2),
        ...(m === null ? [] : one('実測', m)),
        h('span', {}, '公差'),
        h('span', {}, `±${G.fmt(Math.floor(T * 100) / 100)} ㎡`),
        h(
          'select',
          {
            'aria-label': '精度区分',
            disabled: !A.ready,
            onchange: q => {
              saveSite({ tol: (s.tol = q.target.value) });
              judge();
            }
          },
          Object.keys(G.TOL).map(q => h('option', { value: q, selected: q === k }, q))
        )
      );
    };
  judge();
  const num = (id, k, n) =>
    h(
      'label',
      { class: 'f' },
      n,
      h('input', {
        id,
        inputmode: 'decimal',
        autocomplete: 'off',
        disabled: !A.ready,
        value: d[k] || '',
        oninput: e => {
          edit(i, { [k]: e.target.value });
          judge();
        },
        onchange: () => flush(i)
      })
    );
  return [
    h(
      'div',
      { class: 'lead' },
      h('h2', {}, l.n),
      h('p', { class: 'm2' }, G.m2(l.area), h('small', {}, ' ㎡')),
      h('p', {}, roleP(r), ' ', l.o + G.z2h(l.c) || s.town),
      h('p', {}, G.tsubo(l.area) + ' 坪')
    ),
    seq.length > 1
      ? h(
          'div',
          { class: 'step' },
          h('button', { 'aria-label': '前の筆', onclick: () => go(-1) }, ic('prev')),
          h(
            'span',
            {},
            r === 'o'
              ? k < 0
                ? '一覧にない筆'
                : `周辺の筆 ${k + 1} / ${seq.length}`
              : r === 't'
                ? `申請地（隣接 ${main.length - 1}筆）`
                : `隣接 ${k} / ${main.length - 1}`
          ),
          h('button', { 'aria-label': '次の筆', onclick: () => go(1) }, ic('next'))
        )
      : null,
    r === 't' && LOT_TOOLS.length ? lotTools(s) : null,
    r === 't' ? photoStrip() : null,
    lock(),
    h(
      'div',
      { class: 'grid2' },
      h('label', { class: 'f' }, '地目', chiSel(i, 'f-chi')),
      h('div', { class: 'grid2', style: 'gap:8px' }, num('f-toki', 'toki', '登記地積 ㎡'), num('f-jis', 'jis', '実測 ㎡'))
    ),
    tol,
    h('label', { class: 'f' }, '所有者', own(i, 'f-own')),
    h(
      'label',
      { class: 'f' },
      '所有者の住所',
      h('input', {
        id: 'f-addr',
        autocomplete: 'off',
        disabled: !A.ready,
        value: d.addr || '',
        oninput: e => edit(i, { addr: e.target.value }),
        onchange: () => flush(i)
      })
    ),
    r === 'a'
      ? h(
          'div',
          { class: 'f', style: 'display:grid;gap:4px;font-size:13.5px;color:var(--soft)' },
          '立会',
          h('div', { style: 'color:var(--ink)' }, tachi(i))
        )
      : null,
    r === 'a' ? when(i) : null,
    h(
      'label',
      { class: 'f' },
      'メモ',
      h('textarea', { id: 'f-memo', disabled: !A.ready, oninput: e => edit(i, { memo: e.target.value }), onchange: () => flush(i) }, d.memo || '')
    ),
    l.u ? h('p', { class: 'note' }, h('b', {}, '筆界未定　'), `${l.u.join('、')} の境が決まっていない。面積は、合わせた分。`) : null,
    h(
      'div',
      { class: 'facts' },
      h('span', {}, '周長', h('b', {}, G.fmt(l.per) + ' m')),
      h('span', {}, '点の数', h('b', {}, l.raw.length)),
      h('span', {}, r === 'a' ? '接する長さ' : '図面', h('b', {}, r === 'a' ? tc.t : l.s || (s.fit === 'exact' ? '公共座標' : '—')))
    ),
    Site.bldg(l) || (s.fit === 'estimated' && Math.abs(1 - G.area(l.ring) / l.area) > 0.05)
      ? h(
          'p',
          { class: 'note' },
          Site.bldg(l) ? [h('b', {}, Site.bldg(l)), '　今の地図と重ねて計算した現況。登記の地目ではない。'] : '',
          s.fit === 'estimated' && s.T === G.I && Math.abs(1 - G.area(l.ring) / l.area) > 0.05
            ? `今の地図に合わせると、図面の面積より約${Math.round(Math.abs(1 - G.area(l.ring) / l.area) * 100)}%${G.area(l.ring) < l.area ? '小さい' : '大きい'}（推定）。`
            : ''
        )
      : null,
    h(
      'div',
      { class: 'row' },
      ll ? h('a', { class: 'btn', href: Site.gurl(ll), target: '_blank', rel: 'noopener' }, ic('pin'), 'Googleマップで開く') : null,
      LIVE && ll
        ? h(
            'a',
            {
              class: 'btn',
              href: `https://bb117010.github.io/kijunten-map/#lat=${ll[0].toFixed(5)}&lng=${ll[1].toFixed(5)}&z=18`,
              target: '_blank',
              rel: 'noopener'
            },
            '基準点マップで開く'
          )
        : null,
      h(
        'button',
        {
          class: 'btn',
          onclick: () =>
            copy(l.raw.map((p, q) => [l.p[q] || q + 1, p[0].toFixed(3), p[1].toFixed(3)].join('\t')).join('\n'), `${l.n} の座標をコピーした`)
        },
        ic('copy'),
        '座標をコピー'
      )
    ),
    ll && s.fit !== 'exact' ? h('p', { class: 'note' }, Site.pos(s)) : null,
    !ll
      ? h(
          'p',
          { class: 'note' },
          '任意座標なので、このままでは実際の場所と結びつかない。「重ねる」で地図を読み込んで位置合わせすると、Googleマップでも開ける。'
        )
      : null,
    h('h3', {}, `座標（${s.cs}）`),
    r === 't' ? pnBox(s, l) : null,
    h(
      'div',
      { class: 'scroll' },
      h(
        'table',
        {},
        h(
          'thead',
          {},
          h('tr', {}, h('th', { class: 'c' }, '点'), h('th', { class: 'l' }, '点名'), h('th', {}, 'X'), h('th', {}, 'Y'), h('th', {}, '辺長'))
        ),
        h(
          'tbody',
          {},
          l.raw.map((p, q) =>
            h(
              'tr',
              {},
              h(
                'td',
                { class: 'c' },
                r === 't' && s.pn && A.ready
                  ? h(
                      'button',
                      {
                        class: 'pt',
                        'aria-label': `${l.p[q]} をはじめの点にする`,
                        'aria-pressed': String(!q),
                        onclick: () => pnSet({ ...s.pn, i: l.oi[q] })
                      },
                      q + 1
                    )
                  : q + 1
              ),
              h('td', { class: 'l' }, l.p[q] || ''),
              h('td', {}, p[0].toFixed(3)),
              h('td', {}, p[1].toFixed(3)),
              h('td', {}, G.dist(p, l.raw[(q + 1) % l.raw.length]).toFixed(2))
            )
          )
        )
      )
    ),
    l.k === 'road' || d.chimoku === '公衆用道路'
      ? h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn sm',
              disabled: !A.ready,
              onclick: () => {
                const x = s.rd.find(q => G.inPoly(q.q, l.ring, l.holes));
                if (x) roadDlg((s.roads || []).find(q => q.i === x.i));
                else roadTap(Site.label(l).p);
              }
            },
            Site.roadOf(s, l) ? `路線名：${Site.roadOf(s, l)}` : 'この道路に路線名を付ける'
          )
        )
      : null,
    r !== 't'
      ? h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                const adj = r === 'a' ? s.adj.filter(q => q !== i) : [...s.adj, i],
                  near = s.near.includes(i) ? s.near : [...s.near, i];
                s.adj = adj;
                s.near = near;
                map.lpv = -1;
                map._n = null;
                saveSite({ target: s.target, adj, near });
                render();
                toast(r === 'a' ? `${l.n} を隣接からはずした` : `${l.n} を隣接に入れた`);
              }
            },
            r === 'a' ? '隣接からはずす' : '隣接に入れる'
          ),
          h('button', { class: 'btn sm', onclick: () => retarget(l) }, 'この筆を申請地にする')
        )
      : null,
    A.sites.get(A.sid)?.target
      ? h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                saveSite({ target: null, adj: null, near: null });
                reopen();
                toast('申請地と隣接を元に戻した');
              }
            },
            '申請地と隣接を元に戻す'
          )
        )
      : null
  ];
};
/** 申請地の点名を付け直す（左回りでK1から、など） */
const pnSet = v => {
  if (v) Store.pref('pn', { h: v.h, d: v.d, n: v.n });
  saveSite({ pn: v });
  reopen(A.site.target);
};
const pnBox = (s, l) => {
  const v = s.pn,
    num = q => {
      const n = parseInt(G.z2h(q), 10);
      return n >= 0 && n < 1e5 ? n : 1;
    };
  return h(
    'div',
    { class: 'pn' },
    h(
      'label',
      { class: 'chk' },
      h('input', {
        type: 'checkbox',
        id: 'pn-on',
        checked: !!v,
        disabled: !A.ready,
        onchange: e => pnSet(e.target.checked ? { h: 'K', d: 1, n: 1, ...Store.pref('pn') } : false)
      }),
      v ? `点名を ${l.p[0]} からの順番にする` : '点名を K1 からの順番に付け直す'
    ),
    v
      ? h(
          'div',
          { class: 'grid2', style: 'grid-template-columns:1fr 74px 74px;align-items:end' },
          h(
            'div',
            { class: 'segs', role: 'group', 'aria-label': '回り方' },
            [
              [1, '左回り'],
              [-1, '右回り']
            ].map(([d, n]) =>
              h('button', { 'aria-pressed': String((v.d === -1 ? -1 : 1) === d), disabled: !A.ready, onclick: () => pnSet({ ...v, d }) }, n)
            )
          ),
          h(
            'label',
            { class: 'f' },
            '頭の文字',
            h('input', {
              id: 'pn-h',
              value: v.h ?? 'K',
              maxlength: 8,
              autocomplete: 'off',
              disabled: !A.ready,
              onchange: e => pnSet({ ...v, h: e.target.value.trim().replace(/[,\s]/g, '') })
            })
          ),
          h(
            'label',
            { class: 'f' },
            'はじめ',
            h('input', {
              id: 'pn-n',
              value: v.n ?? 1,
              inputmode: 'numeric',
              autocomplete: 'off',
              disabled: !A.ready,
              onchange: e => pnSet({ ...v, n: num(e.target.value) })
            })
          )
        )
      : null,
    v
      ? h(
          'p',
          { class: 'note' },
          `下の表の「点」の番号を押すと、そこが ${l.p[0]} になる。地図・PDF・SIMA・Excel・CSV・DXFの全部に出る。となりの筆でも、同じ点は同じ名前。`
        )
      : null,
    v && s.pnDup?.length
      ? h(
          'p',
          { class: 'note' },
          h('b', {}, '同じ名前の点がある　'),
          `${s.pnDup.slice(0, 6).join('、')}${s.pnDup.length > 6 ? ' など' : ''} は、まわりの筆や基準点に、もとからある別の点の名前。頭の文字を変えると重ならない。`
        )
      : null
  );
};
/** 申請地を変える：まわりの筆と隣接を選び直す */
const retarget = l => {
  const s = A.site,
    C = G.centroid(l.ring),
    rad = s.rad || 50,
    same = q => s.fit === 'exact' || !l.s || q.s.split('・').some(z => l.s.split('・').includes(z)),
    adj = [],
    near = [l.i];
  for (const q of s.list) {
    if (q === l) continue;
    const t = same(q) && G.lotDist([l.raw, ...l.rawH], [q.raw, ...q.rawH]) < 0.01,
      c = G.lotPt(C, [q.ring, ...q.holes]);
    if (t) adj.push(q.i);
    if (t || c <= rad) near.push(q.i);
  }
  const by = (a, b) => G.ncmp(s.by.get(a).n, s.by.get(b).n);
  adj.sort(by);
  saveSite({ target: l.i, adj, near: near.sort(by), ...(s.pn?.i !== undefined ? { pn: { h: s.pn.h, d: s.pn.d, n: s.pn.n } } : {}) });
  reopen(l.i);
  toast(`${l.n} を申請地にした（隣接 ${adj.length}筆・まわり ${near.length}筆）`);
};
const reopen = sel => {
  const v = { ...map.v },
    o = map.over,
    d = A.data,
    s = (A.site = buildSite(cache.get(A.sid), A.sid));
  map.setSite(s);
  map.v = v;
  map.over = o;
  A.data = d;
  A.sel = map.sel = sel || s.target;
  render();
};

/* ----- 一覧 ----- */
PANEL.list = s => {
  const R_ = Site.rows(s),
    m = R_.filter(r => r.role !== 'o'),
    o = R_.filter(r => r.role === 'o'),
    sum = a => G.m2(a.reduce((q, r) => q + r.l.area, 0)),
    t = m[0].l,
    need = m.filter(r => r.l.k === 'lot' && !(D(r.l.i).chimoku && D(r.l.i).owner)),
    T = [...o].filter(r => !A.q || r.l.n.includes(G.z2h(A.q)) || (D(r.l.i).owner || '').includes(A.q));
  if (A.sort === 'big') T.sort((a, b) => b.l.area - a.l.area);
  const body = h(
    'tbody',
    {},
    T.map(({ no, l }) =>
      h(
        'tr',
        {
          class: 'pick',
          'aria-selected': String(l.i === A.sel),
          onclick: () => {
            pick(l.i, true);
            if (!phone.matches) tab('lot');
          }
        },
        h('td', { class: 'c' }, no),
        h('td', { class: 'l' }, h('button', {}, l.n)),
        h('td', { class: 'cut' }, [D(l.i).chimoku, D(l.i).owner].filter(Boolean).join('　')),
        h('td', {}, G.m2(l.area) + ' ㎡')
      )
    )
  );
  return [
    h(
      'div',
      { class: 'sum' },
      h('span', {}, '申請地（㎡）', h('b', {}, G.m2(t.area))),
      h('span', {}, `隣接 ${m.length - 1}筆（㎡）`, h('b', {}, sum(m.slice(1)))),
      h('span', {}, `周辺 ${o.length}筆（㎡）`, h('b', {}, sum(o)))
    ),
    lock(),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        { id: 'bBulk', class: 'btn', style: 'flex:1', disabled: !A.ready, onclick: () => bulkDlg() },
        ic('file'),
        '登記情報のPDF・Excelからまとめて入れる'
      )
    ),
    h(
      'div',
      { class: 'cards' },
      m.map(({ no, l, role }) =>
        h(
          'div',
          { class: 'card ' + role + (l.i === A.sel ? ' on' : '') },
          h(
            'button',
            { onclick: () => pick(l.i, true) },
            h('span', { class: 'no' }, no),
            h('b', {}, l.n),
            roleP(role),
            h('span', {}, G.m2(l.area) + ' ㎡')
          ),
          chiSel(l.i, 'c-' + l.i),
          own(l.i, 'o-' + l.i)
        )
      )
    ),
    ...roadSec(s),
    need.length ? h('h3', {}, `登記簿がまだの筆 ${need.length}筆`) : null,
    need.length
      ? h(
          'p',
          { class: 'note' },
          h('b', {}, need.map(r => r.l.n).join('、')),
          h('br'),
          `登記情報提供サービスだと、全部事項で ${G.fmt(need.length * 330, 0)}円（地目・地積・所有者）、所有者だけなら ${G.fmt(need.length * 140, 0)}円（地目は出ない）。`
        )
      : null,
    need.length
      ? h(
          'div',
          { class: 'row' },
          h(
            'button',
            { class: 'btn sm', onclick: () => copy(need.map(r => `${s.city}${s.town} ${r.l.n}`).join('\n'), '地番のリストをコピーした') },
            ic('copy'),
            '地番のリストをコピー'
          )
        )
      : null,
    h('h3', {}, '周辺の筆'),
    h(
      'div',
      { class: 'grid2' },
      h('input', {
        id: 'l-q',
        type: 'search',
        placeholder: '地番でしぼる',
        'aria-label': '地番でしぼる',
        value: A.q,
        oninput: e => {
          A.q = e.target.value;
          const b = $('#p-list tbody');
          const n = PANEL.list(s).at(-1).querySelector('tbody');
          b.replaceWith(n);
        }
      }),
      h(
        'select',
        {
          id: 'l-s',
          'aria-label': '並べ方',
          onchange: e => {
            A.sort = e.target.value;
            render();
          }
        },
        h('option', { value: 'no', selected: A.sort === 'no' }, '地番順'),
        h('option', { value: 'big', selected: A.sort === 'big' }, '面積の大きい順')
      )
    ),
    h(
      'table',
      {},
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('th', { class: 'c' }, '番号'),
          h('th', { class: 'l' }, '地番'),
          h('th', { class: 'l', style: 'width:34%' }, '地目・所有者'),
          h('th', {}, '面積')
        )
      ),
      body
    )
  ];
};

/* ----- 立会 ----- */
PANEL.meet = s => {
  const a = Site.rows(s).filter(r => r.role === 'a'),
    c = k => a.filter(r => (D(r.l.i).tachi || '') === k).length,
    need = a.length - c('na');
  return [
    h(
      'div',
      { class: 'lead' },
      h('h2', {}, `${c('done')} / ${need}`),
      h('p', { class: 'm2' }, need && c('done') === need ? 'ぜんぶ済' : `のこり ${need - c('done')}`),
      h('p', {}, '立会が済んだ隣接の筆'),
      h('p', {}, c('na') ? `不要 ${c('na')}` : '')
    ),
    h(
      'div',
      { class: 'prog', role: 'img', 'aria-label': `済${c('done')} 日程決定${c('set')} 依頼中${c('req')}` },
      ['done', 'set', 'req'].map(k => {
        const i = h('i');
        i.style.width = (c(k) / Math.max(1, need)) * 100 + '%';
        i.style.background = TACHI_C[k];
        return i;
      })
    ),
    lock(),
    ...a.map(({ no, l }) => {
      const d = D(l.i);
      return h(
        'div',
        { class: 'ov' },
        h(
          'header',
          {},
          h(
            'button',
            { style: 'flex:1;text-align:left;min-height:34px', onclick: () => pick(l.i, true) },
            h('b', { style: 'font-size:18px' }, l.n),
            '　',
            h('span', { class: 'note' }, d.owner || '所有者 未入力')
          ),
          h('span', { class: 'note' }, Site.touch(s, l).t)
        ),
        tachi(l.i),
        when(l.i)
      );
    }),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          class: 'btn',
          onclick: () =>
            copy(
              [
                `${Site.full(s, Site.target(s))} 立会`,
                ...a.map(({ l }) => {
                  const d = D(l.i);
                  return [
                    l.n,
                    d.owner || '',
                    { '': 'まだ', req: '依頼中', set: '日程決定', done: '済', na: '不要' }[d.tachi || ''],
                    [d.date, d.time].filter(Boolean).join(' '),
                    d.memo || ''
                  ].join('\t');
                })
              ].join('\n'),
              '立会の一覧をコピーした'
            )
        },
        ic('copy'),
        '立会の一覧をコピー'
      )
    ),
    h('p', { class: 'note' }, 'この画面を開いているあいだは、地図も立会の色で塗り分けている。')
  ];
};
