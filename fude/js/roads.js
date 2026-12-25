/* 道路の路線名と、もとのデータがある所へのリンク */

/* ================= リンク ================= */
const LNK = {
  gk: 'https://www.geospatial.jp/ckan/dataset/',
  moj: 'https://www.moj.go.jp/MINJI/minji05_00494.html',
  touki: 'https://www1.touki.or.jp/',
  /** 区ごとに分かれている市。市の名前だけだと、しぼりこみでは出てこない */
  ku: /^(札幌|仙台|さいたま|千葉|横浜|川崎|相模原|新潟|静岡|浜松|名古屋|京都|大阪|堺|神戸|岡山|広島|北九州|福岡|熊本)市$/,
  /** G空間情報センターの、その市区町村の地図XMLのページ */
  xml(city) {
    const c = String(city || '')
        .replace(/\s/g, '')
        .replace(/^(北海道|東京都|京都府|大阪府|.{2,3}県)(?=.)/, ''),
      q = encodeURIComponent('登記所備付地図データ' + (c ? ' ' + c : ''));
    if (!c) return `${this.gk}?q=${q}`;
    return /市$|市.+区$|郡.+[町村]$/.test(c) && !this.ku.test(c)
      ? `${this.gk}?q=${encodeURIComponent('登記所備付地図データ')}&tags=${encodeURIComponent(c)}`
      : `${this.gk}?q=${q}`;
  },
  /** その市区町村の、市道などの路線図をさがす */
  road(city) {
    const c = String(city || ''),
      k = /町$/.test(c) ? '町道' : /村$/.test(c) ? '村道' : /^[^市]+区$/.test(c) ? '区道' : '市道';
    return 'https://www.google.com/search?q=' + encodeURIComponent(`${c} ${k} 路線網図 道路台帳`);
  }
};
const lk = (href, t, cls) => h('a', { href, target: '_blank', rel: 'noopener', class: cls }, t);
/** この現場の、もとのデータ */
const srcLinks = s =>
  h(
    'p',
    { class: 'note src' },
    h('b', {}, 'もとのデータ　'),
    `${s.src || '地図XML'}（法務省 登記所備付地図データ）`,
    h('br'),
    lk(LNK.xml(s.city), `${s.city || '市区町村'}の地図XML（G空間情報センター）`),
    '　',
    lk(LNK.moj, '法務省の説明')
  );
/** 地図XMLの取り方。現場を足す画面に出す */
const xmlGuide = open => {
  const q = h('input', {
      id: 'gk-q',
      placeholder: '例：○○市、○○郡○○町',
      autocomplete: 'off',
      'aria-label': '市区町村の名前',
      onkeydown: e => {
        if (e.key === 'Enter' && !e.isComposing) a.click();
      },
      oninput: () => {
        a.href = LNK.xml(q.value);
      }
    }),
    a = lk(LNK.xml(''), 'G空間でひらく', 'btn');
  return h(
    'details',
    { class: 'help', open },
    h('summary', {}, '地図XMLをまだ持っていないとき'),
    h('p', { class: 'note' }, 'G空間情報センターから、だれでも無料で取れる（ダウンロードにはログインがいる。登録も無料）。'),
    h('div', { class: 'row', style: 'flex-wrap:nowrap;margin:8px 0' }, q, a),
    h(
      'ul',
      {},
      h('li', {}, '市区町村のページで、いちばん新しい年のzipを落とす。名前は「市区町村コード-番号-年.zip」。'),
      h('li', {}, 'そのzipを、開かずにそのまま上で選ぶ。中の何十枚もの地図から、地番でさがす。')
    ),
    h('p', { class: 'note' }, lk(LNK.moj, '法務省の説明'), '　', lk(LNK.touki, '登記情報提供サービス（地目・地積・所有者）'))
  );
};

/* ================= 道路の路線名 ================= */
const RDK = ['国道', '県道', '市道', '町道', '村道', '区道', '里道', '私道', '農道', '林道', 'その他'];
/** 近くの道路のふちの線（現場の中心からのm） */
const rdEdges = (s, p, R) => {
  const out = [],
    near = (a, b) =>
      Math.min(a[0], b[0]) < p[0] + R && Math.max(a[0], b[0]) > p[0] - R && Math.min(a[1], b[1]) < p[1] + R && Math.max(a[1], b[1]) > p[1] - R,
    add = r => {
      for (let i = 1; i < r.length; i++) if (near(r[i - 1], r[i])) out.push([r[i - 1], r[i]]);
    };
  if (LIVE && s.geo && typeof VT !== 'undefined')
    for (const r of VT.lines(
      s,
      [...VT.m.values()].filter(t => t.st === 'ok'),
      true
    ))
      add(r);
  else if (s.base)
    for (const e of s.base.road) {
      const r = [];
      for (let i = 0; i < e.length; i += 2) r.push([e[i] - s.c[0], e[i + 1] - s.c[1]]);
      add(r);
    }
  if (!out.length)
    for (const l of s.list) if (l.k === 'road' || D(l.i).chimoku === '公衆用道路') for (const r of [l.ring, ...l.holes]) add([...r, r[0]]);
  return out;
};
/** その場所の道路の、向き・真ん中・幅を、道路のふちの線から読む */
const roadAt = (s, p, E0) => {
  const E = E0 || rdEdges(s, p, 26),
    on = (a, b) => {
      const d = [b[0] - a[0], b[1] - a[1]],
        L = d[0] ** 2 + d[1] ** 2 || 1e-9,
        t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L));
      return Math.hypot(a[0] + d[0] * t - p[0], a[1] + d[1] * t - p[1]);
    };
  let b = null,
    m = 16;
  for (const [u, v] of E) {
    if (G.dist(u, v) < 1.2) continue;
    const d = on(u, v);
    if (d < m) {
      m = d;
      b = [u, v];
    }
  }
  if (!b) return { q: p, a: 0, w: null };
  const an = Math.atan2(b[1][1] - b[0][1], b[1][0] - b[0][0]),
    n = [-Math.sin(an), Math.cos(an)],
    hit = sg => {
      let r = Infinity;
      for (const [u, v] of E) {
        const e = [v[0] - u[0], v[1] - u[1]],
          L = Math.hypot(...e);
        if (L < 0.6 || Math.abs((e[0] * Math.cos(an) + e[1] * Math.sin(an)) / L) < 0.82) continue;
        const D0 = sg * (n[0] * e[1] - n[1] * e[0]);
        if (Math.abs(D0) < 1e-9) continue;
        const w = [u[0] - p[0], u[1] - p[1]],
          t = (w[0] * e[1] - w[1] * e[0]) / D0,
          k = (w[0] * sg * n[1] - w[1] * sg * n[0]) / D0;
        if (t > 0.05 && k >= -0.02 && k <= 1.02) r = Math.min(r, t);
      }
      return r;
    };
  const x = hit(1),
    y = hit(-1),
    a = (((((an * 180) / Math.PI + 90) % 180) + 180) % 180) - 90;
  if (x + y > 45) return { q: p, a, w: null };
  const k = (x - y) / 2;
  return { q: [p[0] + n[0] * k, p[1] + n[1] * k], a, w: x + y };
};
const saveRoads = L => {
  const s = A.site;
  s.roads = L;
  Site.putRoads(s);
  map.redraw();
  return saveSite({ roads: L });
};
/** 現場の座標 → 保存する座標（筆の位置合わせの前） */
const rdBack = (s, q, a) => {
  const p = G.ap(G.inv(s.T), [q[0] + s.c[0], q[1] + s.c[1]]),
    r = v => Math.round(v * 100) / 100;
  return { x: r(p[0]), y: r(p[1]), a: Math.round((a - (Math.atan2(s.T[1], s.T[0]) * 180) / Math.PI) * 10) / 10 };
};
const addRoad = () => {
  closeTool();
  openTool('road');
  $('#tool').replaceChildren(
    toolHead('道路の名前を付ける'),
    h('p', { class: 'do' }, '名前を付けたい道路を、地図の上で押す'),
    h('p', {}, '道路の向きと幅は、地図の線から読み取る。')
  );
  inset();
};
const roadTap = async m => {
  const s = A.site;
  if (LIVE && s.geo && s.zone && VT.on) await VT.need(s, 30, m);
  if (A.site !== s) return;
  const g = roadAt(s, m),
    c = LIVE && s.geo ? VT.center(s, g.q) : null;
  closeTool();
  if (phone.matches) sheet('half');
  const near = [...(s.rd || [])].sort((a, b) => G.dist(a.q, g.q) - G.dist(b.q, g.q))[0];
  roadDlg({ i: 'r' + Date.now().toString(36), ...rdBack(s, g.q, g.a), k: c?.k || '', n: '', w: '', s: near?.s || '' }, g.w, true);
};
/** 路線図のリンク。同じ市の別の現場で決めたものがあれば、それを使う */
const rmapOf = s => {
  if (s.rmap?.u) return s.rmap;
  for (const i of siteIds()) {
    const o = A.sites.get(i),
      r = LS.rec.get(i);
    if (o?.rmap?.u && r?.city === s.city) return o.rmap;
  }
  return null;
};
const rmapDlg = s => {
  const o = rmapOf(s),
    t = h('input', { id: 'rm-t', value: o?.t || '', placeholder: '例：○○市 道路台帳図', autocomplete: 'off' }),
    u = h('input', { id: 'rm-u', type: 'url', value: o?.u || '', placeholder: 'https://', autocomplete: 'off' });
  dlg(`${s.city}の路線図のリンク`, [
    h('p', {}, '市のホームページにある、道路台帳図や市道路線網図の場所を入れておくと、次からここで開ける。同じ市の現場でも使う。'),
    h('label', { class: 'f' }, '名前', t),
    h('label', { class: 'f' }, 'アドレス', u),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          class: 'btn go',
          onclick: () => {
            const v = u.value.trim();
            if (v && !/^https?:\/\/\S+$/.test(v)) return toast('https:// から始まるアドレスを入れて');
            s.rmap = v ? { t: t.value.trim() || `${s.city}の路線図`, u: v } : null;
            saveSite({ rmap: s.rmap });
            $('#dlg').close();
            render();
          }
        },
        '保存'
      )
    )
  ]);
};
const rmapBtns = s => {
  const o = rmapOf(s);
  return h(
    'div',
    { class: 'row' },
    o ? lk(o.u, o.t, 'btn sm') : lk(LNK.road(s.city), `${s.city}の路線図をさがす`, 'btn sm'),
    h('button', { class: 'btn sm', onclick: () => rmapDlg(s) }, o ? 'リンクを直す' : 'リンクをおぼえさせる')
  );
};
const roadDlg = (r, wide, isNew) => {
  const s = A.site,
    k = h(
      'select',
      { id: 'rd-k' },
      h('option', { value: '' }, '種別'),
      RDK.map(v => h('option', { value: v, selected: v === r.k }, v))
    ),
    n = h('input', { id: 'rd-n', value: r.n || '', placeholder: '例：第123号路線、国道3号', autocomplete: 'off' }),
    w = h('input', { id: 'rd-w', value: r.w || '', placeholder: wide ? `地図で測ると約${wide.toFixed(1)}m` : '例：6.0', autocomplete: 'off' }),
    src = h('input', { id: 'rd-s', value: r.s || '', placeholder: '例：○○市 道路台帳図 2026-12-26', autocomplete: 'off' });
  const save = () => {
    const v = { ...r, k: k.value, n: n.value.trim(), w: w.value.trim(), s: src.value.trim() },
      L = [...(s.roads || [])],
      j = L.findIndex(e => e.i === r.i);
    if (j < 0) L.push(v);
    else L[j] = v;
    $('#dlg').close();
    saveRoads(L);
    render();
    toast(v.n ? `${Site.roadText(v, true)} を保存した` : '場所だけ保存した。路線名はあとで「一覧」から');
  };
  for (const e of [n, w, src])
    e.addEventListener('keydown', q => {
      if (q.key === 'Enter' && !q.isComposing) save();
    });
  dlg(isNew ? '道路の名前を付ける' : '道路の名前', [
    rmapBtns(s),
    h(
      'div',
      { class: 'grid2', style: 'grid-template-columns:118px 1fr' },
      h('label', { class: 'f' }, '種別', k),
      h('label', { class: 'f' }, '路線名', n)
    ),
    h(
      'div',
      { class: 'grid2', style: 'grid-template-columns:1fr 1fr' },
      h('label', { class: 'f' }, '幅員（m）', w),
      h('label', { class: 'f' }, '出どころ・見た日', src)
    ),
    h(
      'p',
      { class: 'note' },
      'ここに入れたものは、地図・PDF・Excel・DXFに出る。市の路線図は、場所や名前を証明するものではないことが多いので、申請に使うときは道路の管理者に確かめる。'
    ),
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn go', onclick: save }, '保存'),
      isNew
        ? null
        : h(
            'button',
            {
              class: 'btn',
              onclick: () => {
                $('#dlg').close();
                saveRoads((s.roads || []).filter(e => e.i !== r.i));
                render();
                toast('消した');
              }
            },
            ic('trash'),
            '消す'
          )
    )
  ]);
  if (isNew && !phone.matches) n.focus();
};
/** 「一覧」に出す、道路の欄。ここで路線名をじかに打てる */
const roadSec = s => {
  const set = (i, p) => {
    const L = (s.roads || []).map(e => (e.i === i ? { ...e, ...p } : e));
    saveRoads(L);
  };
  return [
    h('h3', { id: 'h-road' }, '道路の路線名'),
    s.rd.length ? null : h('p', { class: 'note' }, '家の前の道などに路線名を付けると、地図・PDF・Excel・DXFに出る。'),
    s.rd.length
      ? h(
          'div',
          { class: 'cards' },
          s.rd.map(r =>
            h(
              'div',
              { class: 'card rd' },
              h(
                'button',
                {
                  onclick: () => {
                    map.v.x = r.q[0];
                    map.v.y = r.q[1];
                    if (map.v.s < 3.4) map.v.s = 4;
                    map.redraw();
                    if (phone.matches && A.ph === 'full') sheet('half');
                  }
                },
                h('b', {}, `${Site.roadSide(s, r)}側の道`),
                h('span', {}, r.w ? `幅員 ${r.w}${/\d$/.test(r.w) ? 'm' : ''}` : '')
              ),
              h(
                'select',
                { 'aria-label': '種別', disabled: !A.ready, onchange: e => set(r.i, { k: e.target.value }) },
                h('option', { value: '' }, '種別'),
                RDK.map(v => h('option', { value: v, selected: v === r.k }, v))
              ),
              h('input', {
                'aria-label': '路線名',
                placeholder: '路線名',
                autocomplete: 'off',
                disabled: !A.ready,
                value: r.n || '',
                onchange: e => set(r.i, { n: e.target.value.trim() })
              }),
              h(
                'div',
                { class: 'ft' },
                h('small', {}, r.s ? '出どころ：' + r.s : ''),
                h('button', { class: 'ed', 'aria-label': 'この道路を直す', onclick: () => roadDlg((s.roads || []).find(e => e.i === r.i)) }, '直す')
              )
            )
          )
        )
      : null,
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn sm', disabled: !A.ready, onclick: addRoad }, ic('plus'), '道路の名前を足す'),
      ...rmapBtns(s).childNodes
    )
  ];
};
