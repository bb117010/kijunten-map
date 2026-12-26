/* 道具： 測る / 位置合わせ / ファイルを重ねる / 出力 / 現場を足す */

/* ================= 裏の係を呼ぶ ================= */
let wk = null,
  wn = 0;
const jobs = new Map();
const call = (op, a, prog) =>
  new Promise((ok, ng) => {
    if (!wk) {
      wk = window.FUDE_WORKER ? window.FUDE_WORKER() : new Worker('js/worker.js');
      wk.onmessage = e => {
        const { id, p, ok, ng } = e.data,
          j = jobs.get(id);
        if (!j) return;
        if (p !== undefined) return j.prog?.(p);
        jobs.delete(id);
        ng !== undefined ? j.ng(new Error(ng)) : j.ok(ok);
      };
      wk.onerror = e => {
        for (const j of jobs.values()) j.ng(new Error('読み込み中に止まった：' + (e.message || '')));
        jobs.clear();
        wk = null;
      };
    }
    const id = ++wn;
    jobs.set(id, { ok, ng, prog });
    wk.postMessage({ id, op, a });
  });

/* ================= 測る ================= */
const sameSheet = (a, b) => {
  const s = A.site;
  return s.fit === 'exact' || s.fit === 'none' || a.s === b.s || a.s.split('・').some(q => b.s.split('・').includes(q));
};
const rawP = m => (m.l ? m.l.raw[m.i] : m.k && A.site.fit === 'exact' ? [m.k.X, m.k.Y] : null);
const mlen = (a, b) => {
  const p = rawP(a),
    q = rawP(b);
  return p && q && (!a.l || !b.l || sameSheet(a.l, b.l)) ? G.dist(p, q) : G.dist(a.p, b.p);
};
let closeTool = () => {
  if (map.tool === 'align' && map.al) alCancel(true);
  map.tool = null;
  map.ms = [];
  map.al = null;
  $('#tool').hidden = true;
  $('#map').classList.remove('cross');
  $('#bRule').setAttribute('aria-pressed', 'false');
  $('#panel').classList.remove('off');
  inset();
  map.redraw();
};
const openTool = t => {
  map.tool = t;
  $('#tool').hidden = false;
  $('#map').classList.add('cross');
  if (phone.matches) $('#panel').classList.add('off');
  drawTool();
  inset();
};
$('#bRule').onclick = () => {
  if (map.tool === 'measure') return closeTool();
  closeTool();
  $('#bRule').setAttribute('aria-pressed', 'true');
  openTool('measure');
};
addEventListener('keydown', e => {
  if (e.key === 'Escape' && map.tool && !$('#dlg').open) closeTool();
});
const toolHead = t =>
  h(
    'div',
    { class: 'row', style: 'flex-wrap:nowrap' },
    h('h3', { style: 'flex:1' }, t),
    h('button', { class: 'icon', style: 'margin:-6px -6px -6px 0', 'aria-label': 'やめる', onclick: closeTool }, ic('x'))
  );
const drawTool = () => {
  const B = $('#tool');
  if (map.tool === 'measure') {
    const L = map.ms,
      n = L.length,
      sum = L.reduce((s, m, i) => (i ? s + mlen(L[i - 1], m) : 0), 0),
      raw = L.map(rawP),
      okRaw = n > 2 && raw.every(Boolean) && L.every(m => !m.l || !L[0].l || sameSheet(m.l, L[0].l)),
      ar = n > 2 ? G.area(okRaw ? raw : L.map(m => m.p)) : 0,
      est = A.site.fit === 'estimated' && L.some((m, i) => i && !(rawP(L[i - 1]) && rawP(m)));
    B.replaceChildren(
      toolHead('長さと面積を測る'),
      n < 2
        ? h('p', { class: 'do' }, n ? '次の点をタップ' : '測りたい所を順にタップ（筆の角には吸いつく）')
        : h(
            'p',
            { class: 'big', style: 'color:var(--ink)' },
            `${G.fmt(sum)} m`,
            n > 2 ? h('span', { style: 'font-size:16px' }, `　囲んだ面積 ${G.m2(ar)}㎡（${G.tsubo(ar)}坪）`) : ''
          ),
      n > 1 ? h('p', {}, est ? '地図の上での長さ。筆の角どうしなら、元の座標で計算する。' : '筆の座標で計算した長さ。') : '',
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            class: 'btn sm',
            disabled: !n,
            onclick: () => {
              map.ms.pop();
              drawTool();
              map.redraw();
            }
          },
          '1つ戻す'
        ),
        h(
          'button',
          {
            class: 'btn sm',
            disabled: !n,
            onclick: () => {
              map.ms = [];
              drawTool();
              map.redraw();
            }
          },
          'ぜんぶ消す'
        )
      )
    );
  } else if (map.tool === 'align') {
    const a = map.al,
      e = a.pairs.map(([p, q]) => G.dist(G.ap(a.T, p), q)),
      rel = G.mul(a.T, G.inv(a.T0)),
      k = a.pairs.length,
      tgl = (n, v, f) =>
        h(
          'label',
          { class: 'chk' },
          h('input', {
            type: 'checkbox',
            checked: v,
            onchange: x => {
              f(x.target.checked);
              alFit();
            }
          }),
          n
        );
    B.replaceChildren(
      toolHead(`「${a.name}」の位置合わせ`),
      a.drag
        ? h(
            'p',
            { class: 'do' },
            a.kind === 'grp'
              ? 'なぞって、いい所まで動かす。2本指（ホイール）で地図の拡大'
              : `1本指でなぞると${a.kind === 'pic' ? '写真' : '図'}が動く。2本指（ホイール）で地図の拡大`
          )
        : h(
            'p',
            { class: 'do' },
            a.pend
              ? `② ${a.kind === 'pic' ? '筆' : '地図'}の、同じ場所をタップ`
              : `① ${{ lots: '筆', pic: '写真' }[a.kind] || '重ねた図'}の目印（角など）をタップ`
          ),
      a.drag
        ? h(
            'div',
            { class: 'row' },
            [
              ['↺ 1°', 1, 1],
              ['↺ 0.1°', 0.1, 1],
              ['↻ 0.1°', -0.1, 1],
              ['↻ 1°', -1, 1],
              ['小さく', 0, 1 / 1.01],
              ['大きく', 0, 1.01]
            ].map(([n, d, z]) => h('button', { class: 'btn sm', onclick: () => alTurn(d, z) }, n))
          )
        : h(
            'p',
            {},
            k
              ? `${k}点　ずれ 平均${G.fmt(e.reduce((s, v) => s + v, 0) / k)}m・最大${G.fmt(Math.max(...e))}m${k > 1 ? `　回転${G.rotOf(rel).toFixed(2)}°・倍率${G.scaleOf(rel).toFixed(4)}` : ''}`
              : '1点＝移動だけ、2点＝向きと大きさも、3点以上＝平均で合わせる'
          ),
      a.kind === 'grp'
        ? (() => {
            const q = joinState(a);
            return h(
              'p',
              {},
              h(
                'b',
                { style: `color:var(--${q.hit.length ? 'or' : 'ok'})` },
                q.hit.length ? '重なっている：' + q.hit.slice(0, 3).join('、') + (q.hit.length > 3 ? ' ほか' : '') : '重なりなし'
              ),
              `　${a.o.main.n} と申請地のあいだ ${G.fmt(q.gap)}m`
            );
          })()
        : '',
      a.drag
        ? ''
        : h(
            'div',
            { class: 'row', style: 'gap:2px 18px' },
            tgl('大きさも合わせる', a.scale, v => {
              a.scale = v;
            }),
            tgl('伸び縮みも（3点から）', a.affine, v => {
              a.affine = v;
            })
          ),
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            class: 'btn sm',
            disabled: !k && !a.pend,
            onclick: () => {
              if (a.pend) a.pend = null;
              else a.pairs.pop();
              alFit();
            }
          },
          '1つ戻す'
        ),
        h(
          'button',
          {
            class: 'btn sm',
            'aria-pressed': String(a.drag),
            onclick: () => {
              a.drag = !a.drag;
              a.pend = null;
              a.pairs = [];
              a.T0 = a.T;
              drawTool();
              map.redraw();
            }
          },
          '指で動かす'
        ),
        h('button', { class: 'btn sm go', style: 'margin-left:auto', onclick: alDone }, 'この位置で決定')
      )
    );
  }
};

/* ================= 位置合わせ =================
   kind: 'over'=重ねた図 / 'lots'=筆ぜんぶ / 'grp'=くっつける別図面の筆
   M: 合わせる座標 → 地図の座標（'grp' は申請地の図面の座標で合わせるので、筆の位置合わせ T がはさまる） */
const alSet = T => {
  const a = map.al,
    s = A.site;
  a.T = T;
  if (a.kind === 'lots') {
    s.T = T;
    Site.place(s);
  } else if (a.kind === 'grp') {
    for (const l of a.o.lots) {
      l.en = l.en0.map(p => G.ap(T, p));
      l.enH = l.enH0.map(r => r.map(p => G.ap(T, p)));
    }
    Site.place(s);
  } else {
    a.o.T = T;
    if (a.kind === 'pic')
      s.sh = {
        ...s.sh,
        [a.o.id]: G.mul([1, 0, 0, 1, -s.c[0], -s.c[1]], G.mul(T, [1, 0, 0, 1, s.c[0], s.c[1]])).map((v, i) => +v.toFixed(i < 4 ? 7 : 3))
      };
  }
  map.redraw();
};
const alFit = () => {
  const a = map.al;
  alSet(
    a.pairs.length
      ? G.mul(
          G.fit(
            a.pairs.map(([p, q]) => [G.ap(a.T0, p), q]),
            { scale: a.scale, affine: a.affine }
          ),
          a.T0
        )
      : a.T0
  );
  drawTool();
};
const align = (kind, o) => {
  closeTool();
  const T = kind === 'lots' ? A.site.T : o.T;
  map.al = {
    kind,
    o,
    name: kind === 'lots' ? '筆' : o.name,
    M: kind === 'grp' ? A.site.T : null,
    T0: T,
    T1: T,
    T,
    pairs: [],
    pend: null,
    scale: kind !== 'grp',
    affine: false,
    drag: kind === 'grp' || kind === 'pic'
  };
  openTool('align');
};
const alTap = q => {
  const a = map.al,
    s = A.site,
    abs = p => [p[0] + s.c[0], p[1] + s.c[1]];
  if (a.drag) return;
  const back = p => (a.M ? G.ap(G.inv(a.M), p) : p),
    free = back(abs(map.toM(q))),
    mine = l => a.o.lots.includes(l);
  if (!a.pend) {
    if (a.kind === 'lots') {
      const n = map.snap(q, 18);
      a.pend = n?.l ? n.l.en[n.i] : G.ap(G.inv(a.T), free);
    } else if (a.kind === 'grp') {
      const n = map.snap(q, 18, mine);
      a.pend = n ? n.l.en0[n.i] : G.ap(G.inv(a.T), free);
    } else a.pend = (a.kind !== 'pic' && map.overSnap(a.o, q, 18)) || G.ap(G.inv(a.T), free);
  } else {
    let d = null;
    if (a.kind === 'lots') {
      for (const o of map.over)
        if (o.on !== false && !d) {
          const p = map.overSnap(o, q, 14);
          if (p) d = G.ap(o.T, p);
        }
      if (!d && map.baseSnap) {
        const p = map.baseSnap(q);
        if (p) d = abs(p);
      }
    } else {
      const n = map.snap(q, 14, a.kind === 'grp' ? l => !mine(l) : null);
      if (n) d = back(abs(n.p));
    }
    a.pairs.push([a.pend, d || free]);
    a.pend = null;
    alFit();
    return;
  }
  drawTool();
  map.redraw();
};
/** 地図の上での動き D を、合わせる座標での動きに直して足す */
const alApply = D => {
  const a = map.al;
  alSet(G.mul(a.M ? G.mul(G.inv(a.M), G.mul(D, a.M)) : D, a.T));
  a.T0 = a.T;
};
const alMove = (x, y) => {
  alApply([1, 0, 0, 1, x, y]);
  if (map.al.kind === 'grp') drawTool();
};
const alTurn = (d, k) => {
  const a = map.al,
    s = A.site,
    m = a.kind === 'grp' ? Site.center(a.o.main) : map.toM([map.w / 2, (map.inset.t + map.h - map.inset.b) / 2]);
  alApply(G.about([m[0] + s.c[0], m[1] + s.c[1]], d, k));
  if (a.kind === 'grp') drawTool();
};
const alCancel = () => {
  const a = map.al;
  if (a?.kind === 'grp') {
    const s = A.site;
    s.list = s.list.filter(l => !a.o.lots.includes(l));
    for (const l of a.o.lots) s.by.delete(l.i);
    s.near = s.near.filter(i => s.by.has(i));
    s.adj = s.adj.filter(i => s.by.has(i));
    Site.place(s);
    map._n = null;
    map.lpv = -1;
  } else if (a && a.T !== a.T1) alSet(a.T1);
  map.al = null;
};
const alDone = () => {
  const a = map.al,
    T = a.T;
  if (a.kind === 'grp') return joinDone(a);
  a.T1 = T;
  if (a.kind === 'lots') {
    saveSite({ T, rough: null });
    A.site.fit = 'estimated';
    A.site.rough = false;
    toast('筆の位置を保存した');
  } else if (a.kind === 'pic') {
    saveSite({ sh: A.site.sh });
    toast('写真の位置を保存した');
  } else {
    a.o.T = T;
    saveOver(a.o);
    toast('位置を保存した');
  }
  closeTool();
  render();
};

/* ================= となりの図面をくっつける ================= */
/** 筆どうしが食いこんでいるか（20cmまでは線が触れているだけとみなす） */
const deep = (a, b) => {
  const A2 = a.bb,
    B = b.bb;
  if (A2[0] > B[2] || A2[2] < B[0] || A2[1] > B[3] || A2[3] < B[1]) return false;
  const go = (P, Q) =>
    P.some((p, i) => {
      const q = P[(i + 1) % P.length],
        n = Math.max(1, Math.ceil(G.dist(p, q)));
      for (let k = 0; k < n; k++) {
        const e = [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n];
        if (G.inside(e, Q) && G.ringDist(e, Q) > 0.2) return true;
      }
      return false;
    });
  return go(a.ring, b.ring) || go(b.ring, a.ring) || G.inside(Site.label(a).p, b.ring) || G.inside(Site.label(b).p, a.ring);
};
const joinState = a => {
  const s = A.site,
    mine = new Set(a.o.lots),
    hit = new Set();
  for (const l of a.o.lots)
    for (const o of s.list)
      if (!mine.has(o) && map.near.has(o.i) && deep(l, o)) {
        hit.add(l.n + ' と ' + o.n);
        if (hit.size > 5) break;
      }
  const t = Site.target(s),
    gap = G.polyDist(t.ring, a.o.main.ring);
  return { hit: [...hit], gap };
};
const joinSheet = () => {
  const s = A.site,
    t = Site.target(s),
    cnt = h('p', { class: 'note', role: 'status' }),
    hits = h('div', { class: 'hits', hidden: true }),
    q = h('input', { id: 'js-q', type: 'search', placeholder: '例：12-3', autocomplete: 'off', oninput: () => find() }),
    side = h(
      'select',
      { 'aria-label': 'どちら側' },
      ['北', '東', '南', '西'].map(v => h('option', { value: v }, v + '側'))
    ),
    pr = h('p', { class: 'note', role: 'status' }),
    box = h('div', { style: 'display:grid;gap:12px' });
  const find = async () => {
    const v = q.value.trim();
    if (!v) {
      hits.hidden = true;
      cnt.textContent = '';
      return;
    }
    const r = await call('search', { q: v });
    if (q.value.trim() !== v) return;
    const L = r.hits.filter(x => x.s !== t.s);
    hits.hidden = !L.length;
    cnt.textContent = L.length ? '' : '別の図面には、その地番がない';
    hits.replaceChildren(
      ...L.map(x =>
        h(
          'button',
          { onclick: () => put(x) },
          h('b', {}, `${x.o}${G.z2h(x.c)} ${x.n}`),
          h('span', {}, G.m2(x.a) + ' ㎡'),
          h('small', {}, `図面 ${x.s}・${x.file}`)
        )
      )
    );
  };
  const put = async x => {
    const j = await call('extract', { f: x.f, id: x.id, rad: 45 }),
      n = 1 + Math.max(0, ...s.list.map(l => +(/^g(\d+)-/.exec(l.i)?.[1] || 0))),
      keep = new Set([j.target, ...j.adj, ...j.near]),
      tmp = Site.build({ ...j, c: [0, 0], lots: j.lots.filter(l => keep.has(l.i)) }),
      lots = tmp.list,
      main = tmp.by.get(j.target),
      tc = G.centroid(t.en),
      mc = G.centroid(main.en),
      b = G.bbox(t.en),
      m = G.bbox(main.en),
      d = { 北: [0, 1], 東: [1, 0], 南: [0, -1], 西: [-1, 0] }[side.value],
      w = (b[2] - b[0] + (m[2] - m[0])) / 2 + 4,
      hh = (b[3] - b[1] + (m[3] - m[1])) / 2 + 4;
    for (const l of lots) {
      l.i = `g${n}-${l.i}`;
      l.en0 = l.en;
      l.enH0 = l.enH;
      s.list.push(l);
      s.by.set(l.i, l);
      s.near.push(l.i);
    }
    s.adj.push(main.i);
    map._n = null;
    map.lpv = -1;
    $('#dlg').close();
    const T = [1, 0, 0, 1, tc[0] + d[0] * w - mc[0], tc[1] + d[1] * hh - mc[1]];
    align('grp', { name: `図面${main.s}（${main.n} のまわり ${lots.length}筆）`, lots, main, T });
    alSet(T);
    map.al.T0 = T;
    drawTool();
    home();
    map.zoom(0.6);
  };
  const load = async f => {
    pr.textContent = '読み込み中';
    try {
      const r = await call('xml', { files: f }, v => {
        pr.textContent = `読み込み中 ${Math.round(v * 100)}%`;
      });
      pr.textContent = r.files.map(e => `${e.name}（${e.map}）`).join('、');
      ready(r.files.length);
    } catch (e) {
      pr.textContent = '読み込めなかった：' + e.message;
    }
  };
  const ready = n => {
    box.replaceChildren(
      ...(n
        ? [
            h('label', { class: 'f' }, `申請地 ${t.n} の、どちら側にくっつける？`, side),
            h('label', { class: 'f' }, 'くっつける側で、申請地にいちばん近い筆の地番', q),
            cnt,
            hits
          ]
        : [])
    );
    if (n) q.focus();
  };
  dlg('となりの図面をくっつける', [
    h('p', {}, `隣が別の図面（別字図）に分かれているとき用。地番を1つ選ぶと、そのまわりの筆ごと取り込む。あとは指で動かして、いい所で決定する。`),
    fileZone('js-f', '.zip,.xml', 'となりの図面が入った地図XMLを選ぶ', `いまの現場と同じファイル（${s.src}）に入っていることも多い`, load),
    pr,
    box
  ]);
  if (wk)
    call('xml', { files: [] }).then(r => {
      if (r.files.length) {
        pr.textContent = '読み込みずみ：' + r.files.map(e => e.name).join('、');
        ready(1);
      }
    });
};
/** 決めた位置を、現場のデータに書きこむ */
const joinDone = async a => {
  const s = A.site,
    id = A.sid,
    j = await rawSite(id),
    r3 = v => Math.round(v * 1000) / 1000,
    fl = r => r.flatMap(p => [r3(p[0]), r3(p[1])]),
    add = a.o.lots.map(l => ({
      i: l.i,
      n: l.n,
      o: l.o,
      c: l.c,
      s: l.s,
      k: l.k,
      r: l.raw.flat(),
      p: l.p,
      w: fl(l.en),
      j: l.en.flatMap(p => [r3(p[1]), r3(p[0])]),
      jp: l.p,
      ...(l.rawH.length ? { h: l.rawH.map(r => r.flat()), wh: l.enH.map(fl) } : {})
    })),
    g = { ...j, lots: [...j.lots, ...add], near: [...j.near, ...add.map(l => l.i)], adj: [...j.adj, a.o.main.i] },
    geom = Store.zip({ ...g, id: undefined });
  if (geom.length > 250000) return toast('筆が多すぎて保存できない');
  cache.set(id, g);
  const o = A.sites.get(id),
    p = { geom };
  if (o?.target) Object.assign(p, { adj: [...(o.adj || []), a.o.main.i], near: [...(o.near || []), ...add.map(l => l.i)] });
  map.al = null;
  closeTool();
  await saveSite(p);
  reopen(A.sel);
  toast(`図面${a.o.main.s} の${add.length}筆をくっつけた（位置は推定）`);
};

/* ================= 重ねるデータ ================= */
const SW = ['#6d3fc4', '#c2185b', '#0b7a4b', '#c25a00', '#1660b8', '#4a5560'];
const packO = d => {
  const m = d.kind === 'sfc' ? 1 : 1000,
    e = R.extent(d),
    z = [Math.round(e[0]), Math.round(e[1])],
    q = v => Math.round(v * m);
  return {
    k: d.kind,
    m,
    z,
    L: d.layers,
    g: d.groups.map(g => ({
      l: g.l,
      c: g.c,
      d: g.d,
      p: g.p.map(l => {
        let x = z[0] * m,
          y = z[1] * m;
        return l.flatMap(p => {
          const X = q(p[0]),
            Y = q(p[1]),
            r = [X - x, Y - y];
          x = X;
          y = Y;
          return r;
        });
      })
    })),
    t: d.texts.map(t => [
      t.l,
      t.c,
      t.t,
      q(t.x) - z[0] * m,
      q(t.y) - z[1] * m,
      +t.h.toPrecision(4),
      +(t.w || 0).toPrecision(4),
      +t.u[0].toFixed(4),
      +t.u[1].toFixed(4),
      t.b,
      t.v
    ]),
    k2: d.marks.map(k => [k.l, k.c, q(k.x) - z[0] * m, q(k.y) - z[1] * m, k.n || '', k.t || ''])
  };
};
const unpackO = o => {
  const { m, z } = o;
  return {
    kind: o.k,
    layers: o.L,
    groups: o.g.map(g => ({
      l: g.l,
      c: g.c,
      d: g.d,
      p: g.p.map(l => {
        let x = z[0] * m,
          y = z[1] * m;
        const r = [];
        for (let i = 0; i < l.length; i += 2) {
          x += l[i];
          y += l[i + 1];
          r.push([x / m, y / m]);
        }
        return r;
      })
    })),
    texts: o.t.map(t => ({
      l: t[0],
      c: t[1],
      t: t[2],
      x: t[3] / m + z[0],
      y: t[4] / m + z[1],
      h: t[5],
      w: t[6],
      u: [t[7], t[8]],
      b: t[9],
      v: t[10]
    })),
    marks: o.k2.map(k => ({ l: k[0], c: k[1], x: k[2] / m + z[0], y: k[3] / m + z[1], n: k[4], t: k[5] }))
  };
};
const metaO = o => ({
  name: o.name,
  kind: o.kind,
  T: o.T,
  col: o.col,
  op: o.op,
  on: o.on !== false,
  txt: o.txt !== false,
  hide: o.hide || [],
  n: o.n || 0,
  at: o.at
});
const saveOver = o => {
  if (o.tmp) return;
  const sid = A.sid;
  Store.save(`sites/${sid}/over/${o.id}`, metaO(o)).catch(() => toast('保存できなかった'));
};
const keepOver = async o => {
  // 中身も保存する（ほかの端末でも出せるように）
  const sid = A.sid;
  if (o.kind === 'img') {
    await Store.kv.set(`img/${sid}/${o.id}`, o.blob).catch(() => {
      o.tmp = true;
    });
    saveOver(o);
    return;
  }
  const z = Store.zip(packO(o.d)),
    N = 180000,
    n = Math.ceil(z.length / N);
  if (n > 30) {
    o.tmp = true;
    toast('大きいファイルなので、この画面を閉じるまでの表示になる');
    return;
  }
  for (let i = 0; i < n; i++) await Store.save(`sites/${sid}/over/${o.id}/part/p${i}`, { d: z.slice(i * N, (i + 1) * N) }, true);
  o.n = n;
  await Store.save(`sites/${sid}/over/${o.id}`, metaO(o), true);
};
const loadImg = b =>
  new Promise((ok, ng) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = ng;
    i.src = URL.createObjectURL(b);
  });
const loading = new Set();
const syncOver = async (sid, m) => {
  map.over = map.over.filter(o => o.tmp || o.fresh || m.has(o.id));
  for (const o of map.over) {
    const d = m.get(o.id);
    if (d && !(map.al && map.al.o === o)) {
      o.fresh = false;
      Object.assign(o, { T: d.T, col: d.col, op: d.op, on: d.on, txt: d.txt, hide: d.hide });
    }
  }
  for (const [id, d] of m) {
    if (map.over.some(o => o.id === id) || loading.has(id)) continue;
    loading.add(id);
    try {
      const o = { id, ...d };
      if (d.kind === 'img') {
        const b = await Store.kv.get(`img/${sid}/${id}`);
        if (b) {
          o.blob = b;
          o.im = await loadImg(b);
        } else o.none = true;
      } else {
        let z = '';
        for (let i = 0; i < d.n; i++) z += (await Store.get(`sites/${sid}/over/${id}/part/p${i}`))?.d || '';
        o.d = unpackO(Store.unzip(z));
      }
      if (A.sid === sid && !map.over.some(q => q.id === id)) map.over.push(o);
    } catch {
      /* 読めないものはとばす */
    }
    loading.delete(id);
  }
  if (A.sid === sid) {
    map.redraw();
    if (A.tab === 'over') refresh();
  }
};
const addOver = async files => {
  const js = files.filter(f => /\.json$/i.test(f.name));
  if (js.length) {
    await importSites(js);
    files = files.filter(f => !js.includes(f));
    if (!files.length) return;
  }
  const s = A.site;
  if (!s) return;
  tab('over');
  if (phone.matches && A.ph === 'peek') sheet('half');
  for (const f of files) {
    const st = $('#ovState'),
      say = t => {
        const e = $('#ovState');
        if (e) {
          e.hidden = !t;
          e.textContent = t;
        }
      };
    say(`${f.name} を読み込み中`);
    try {
      if (/\.(png|jpe?g|webp|gif)$/i.test(f.name)) {
        const im = await loadImg(f),
          mid = map.toM([map.w / 2, map.h / 2]),
          k = (map.w * 0.7) / map.v.s / im.width,
          o = {
            id: 'i' + Date.now().toString(36),
            name: f.name,
            kind: 'img',
            im,
            blob: f,
            T: [k, 0, 0, -k, mid[0] + s.c[0] - (im.width * k) / 2, mid[1] + s.c[1] + (im.height * k) / 2],
            op: 0.6,
            on: true,
            col: 'src',
            at: Date.now(),
            fresh: true
          };
        map.over.unshift(o);
        await keepOver(o);
        say('');
        render();
        align('over', o);
        toast('画像を真ん中に置いた。目印どうしを合わせて');
        continue;
      }
      const t = Site.target(s),
        c = G.centroid(t.raw),
        r = await call('over', { file: f, zone: s.zone, c: s.c, geo: s.geo, raw: [c[1], c[0]] }, p =>
          say(`${f.name} を読み込み中 ${Math.round(p * 100)}%`)
        );
      say('');
      if (r.notes.includes('TIZU')) {
        toast('これは地図XML。「現場を足す」で開くね');
        newSite([f]);
        continue;
      }
      if (r.notes.includes('NOGEO')) {
        dlg('先に場所を決める', [
          h('p', {}, '基盤地図情報は実際の場所の地図なので、任意座標のこの現場には、先に「場所を決める」が必要。'),
          h(
            'button',
            {
              class: 'btn go',
              onclick: () => {
                $('#dlg').close();
                setPlace();
              }
            },
            '場所を決める'
          )
        ]);
        continue;
      }
      let man = null;
      for (const { name, o: d } of r.res) {
        if (d.sheet) {
          const P = [];
          for (const { l } of Site.rows(s))
            if (!Site.far(s, l))
              l.raw.forEach((p, i) =>
                P.push([
                  [p[1], p[0]],
                  [l.ring[i][0] + s.c[0], l.ring[i][1] + s.c[1]]
                ])
              );
          d.T = G.fit(P, { affine: true });
        }
        const o = {
          id: 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
          name,
          kind: d.kind,
          d,
          T: d.T,
          col: { sfc: '#6d3fc4', sima: '#c2185b', csv: '#c2185b', gml: 'src' }[d.kind],
          op: 0.9,
          on: true,
          txt: true,
          hide: [],
          at: Date.now(),
          fresh: true
        };
        if (!o.T) {
          const x = R.extent(d),
            k = d.kind === 'sfc' ? (d.real ? 0.001 : 2.5) : 1,
            m = map.toM([map.w / 2, map.h / 2]);
          o.T = [k, 0, 0, k, m[0] + s.c[0] - (k * (x[0] + x[2])) / 2, m[1] + s.c[1] - (k * (x[1] + x[3])) / 2];
          man = o;
        }
        map.over.push(o);
        keepOver(o).catch(() => {
          o.tmp = true;
          toast('重ねた図を保存できなかった。この画面を閉じるまでは出せる');
        });
        if (!man)
          toast(
            `${name} を重ねた（${d.groups.length ? `線${G.fmt(d.count, 0)}本` : `点${G.fmt(d.marks.length, 0)}`}${d.dist > 1 ? `・現場から${Math.round(d.dist)}m離れている` : ''}）`
          );
      }
      const bad = r.notes.filter(n => !/^[A-Z]+$/.test(n));
      if (bad.length)
        dlg(
          '読めなかったもの',
          bad
            .map(n => h('p', {}, n))
            .concat(
              h('p', { class: 'note' }, '読めるのは、SFC・基盤地図情報のzip／XML・SIMA・座標のCSV・画像。DXFやP21は、CADでSFCに保存し直すと読める。')
            )
        );
      render();
      if (man) {
        align('over', man);
        toast('座標がこの現場と合わないので、真ん中に仮置きした。目印どうしを合わせて', 5200);
      }
    } catch (e) {
      say('');
      dlg('読み込めなかった', [h('p', {}, e.message)]);
    }
  }
};
const delOver = o => {
  map.over = map.over.filter(q => q !== o);
  render();
  if (o.tmp) return;
  const p = `sites/${A.sid}/over/${o.id}`;
  Store.del(p)
    .then(async () => {
      for (let i = 0; i < (o.n || 0); i++) await Store.del(`${p}/part/p${i}`);
      if (o.kind === 'img') await Store.kv.del(`img/${A.sid}/${o.id}`);
    })
    .catch(() => toast('消せなかった'));
};
/** スマホ・タブレットか。ファイルの種類をしぼると、灰色になって選べないことがあるので、しぼらない */
const touchy = /iP(hone|ad|od)|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || ''));
/** ファイルを選ぶ欄。読み終わる前に中身を消さないよう、空にするのは次に押したとき */
const fileIn = (accept, label, fn, { id, many = true } = {}) =>
  h('input', {
    type: 'file',
    id,
    multiple: many,
    accept: touchy ? null : accept,
    'aria-label': label,
    onclick: e => {
      e.target.value = '';
    },
    onchange: e => {
      const f = [...e.target.files];
      if (f.length) fn(f);
    }
  });
const fileZone = (id, accept, t, sub, fn) =>
  h('div', { class: 'zone' }, h('span', { class: 'btn' }, ic('file'), t), h('p', { class: 'note' }, sub), fileIn(accept, t, fn, { id }));
/** 「現場ファイルを開く」のボタン。スマホでは、1回押すだけで選べるように1つずつ */
const siteBtn = (cls = 'btn') =>
  h(
    'label',
    { class: cls + ' pick' },
    ic('file'),
    '現場ファイルを開く',
    fileIn('.json,.zip', '現場ファイルを開く', f => importSites(f), { many: !touchy })
  );
PANEL.over = s => {
  const tg = (k, n) =>
      h(
        'button',
        {
          class: 'btn sm',
          'aria-pressed': String(map.show[k]),
          onclick: () => {
            map.show[k] = !map.show[k];
            Store.pref('show', map.show);
            render();
          }
        },
        n
      ),
    ll = Site.ll(s, [0, 0]),
    chg = (o, p, r) => {
      Object.assign(o, p);
      saveOver(o);
      map.redraw();
      if (r) render();
    };
  return [
    h('h3', {}, 'ファイルを重ねる'),
    fileZone(
      'f-over',
      '.sfc,.zip,.xml,.gml,.sim,.csv,.txt,.png,.jpg,.jpeg,.webp',
      'ファイルを選ぶ',
      '1/2500のSFC、基盤地図情報のzip、SIMA、座標のCSV、図面の画像。座標が合えば、自動で重なる',
      addOver
    ),
    h('p', { id: 'ovState', class: 'note', role: 'status', hidden: true }),
    ...map.over.map(o =>
      h(
        'div',
        { class: 'ov' },
        h(
          'header',
          {},
          h('b', {}, o.name),
          h(
            'button',
            { class: 'icon', 'aria-label': '出す・かくす', 'aria-pressed': String(o.on !== false), onclick: () => chg(o, { on: o.on === false }, 1) },
            ic('eye')
          ),
          h('button', { class: 'icon', 'aria-label': o.name + ' を消す', onclick: () => delOver(o) }, ic('trash'))
        ),
        o.none
          ? h('p', { class: 'note' }, 'この画像は、読み込んだ端末の中だけにある。')
          : [
              h(
                'p',
                { class: 'note' },
                {
                  sfc: `SFC・線 ${G.fmt(o.d?.groups.reduce((q, g) => q + g.p.length, 0) || 0, 0)}本`,
                  gml: `基盤地図情報・線 ${G.fmt(o.d?.groups.reduce((q, g) => q + g.p.length, 0) || 0, 0)}本`,
                  sima: `SIMA・画地 ${o.d?.groups[0]?.p.length || 0}、点 ${o.d?.marks.length || 0}`,
                  csv: `点 ${o.d?.marks.length || 0}`,
                  img: '画像（この端末だけに保存）'
                }[o.kind] + (o.tmp ? '（この画面を閉じるまで）' : '')
              ),
              o.kind === 'img'
                ? null
                : h(
                    'div',
                    { class: 'sw', role: 'group', 'aria-label': '色' },
                    h('button', { class: 'src', 'aria-pressed': String(o.col === 'src'), onclick: () => chg(o, { col: 'src' }, 1) }, '元の色'),
                    SW.map(c => {
                      const b = h('button', { 'aria-label': '色 ' + c, 'aria-pressed': String(o.col === c), onclick: () => chg(o, { col: c }, 1) });
                      b.style.background = c;
                      return b;
                    })
                  ),
              h(
                'label',
                { class: 'f' },
                '濃さ',
                h('input', {
                  type: 'range',
                  min: 0.15,
                  max: 1,
                  step: 0.05,
                  value: o.op ?? 0.9,
                  oninput: e => {
                    o.op = +e.target.value;
                    map.redraw();
                  },
                  onchange: () => saveOver(o)
                })
              ),
              h(
                'div',
                { class: 'row' },
                h('button', { class: 'btn sm', onclick: () => align('over', o) }, '位置を合わせる'),
                o.d && (o.d.texts.length || o.d.marks.some(m => m.n))
                  ? h(
                      'button',
                      { class: 'btn sm', 'aria-pressed': String(o.txt !== false), onclick: () => chg(o, { txt: o.txt === false }, 1) },
                      '文字'
                    )
                  : null
              ),
              o.d && o.kind !== 'csv' && o.d.layers.length > 1 && o.d.layers.length < 40
                ? h(
                    'div',
                    { class: 'row', role: 'group', 'aria-label': 'レイヤ' },
                    o.d.layers.map((n, i) =>
                      o.d.groups.some(g => g.l === i + 1) || o.d.texts.some(t => t.l === i + 1) || o.d.marks.some(t => t.l === i + 1)
                        ? h(
                            'button',
                            {
                              class: 'btn sm',
                              style: 'min-height:36px;font-size:13px',
                              'aria-pressed': String(!(o.hide || []).includes(i + 1)),
                              onclick: () => {
                                const q = new Set(o.hide || []);
                                q.has(i + 1) ? q.delete(i + 1) : q.add(i + 1);
                                chg(o, { hide: [...q] }, 1);
                              }
                            },
                            n
                          )
                        : null
                    )
                  )
                : null
            ]
      )
    ),
    LIVE
      ? h(
          'p',
          { class: 'note' },
          h('b', {}, '道路と建物の線は、もう出ている　'),
          '「地図」にすると、国土地理院の線がどの現場でも自動で重なる。自分で持っている図や、別の1/2500の図を重ねたいときだけ、ここを使う。'
        )
      : null,
    h(
      'p',
      { class: 'note' },
      h('b', {}, '1/2500の地図のもらい方　'),
      '国土地理院の基盤地図情報は無料（登録・ログインが必要）。都市部は1/2500相当で、形式はSFCではなくGML。',
      ll ? ['ダウンロードするときのメッシュ番号は ', h('b', {}, G.mesh2(...ll)), '。落としたzipをそのまま上に入れればいい。'] : '',
      h('br'),
      h('a', { href: 'https://service.gsi.go.jp/kiban/', target: '_blank', rel: 'noopener' }, '基盤地図情報のダウンロード（国土地理院）')
    ),
    h('h3', {}, '地図に出すもの'),
    h(
      'div',
      { class: 'row' },
      tg('num', '地番'),
      tg('names', '点番号'),
      s.kpl.length ? tg('kp', '基準点') : null,
      s.base || (LIVE && s.geo) ? tg('line', '道路・建物の線') : null,
      tg('around', 'まわりの筆'),
      s.rd.length ? tg('road', '道路の路線名') : null,
      tg('grid', 'トンボ'),
      tg('north', '方位')
    ),
    map.show.grid
      ? h(
          'p',
          { class: 'note' },
          `トンボは、${s.geo ? `公共座標${s.zone}系` : '元の図面の任意座標'}の十字。間隔は、拡大に合わせて変わる。${s.geo && s.fit !== 'exact' ? '筆の位置のほうは推定。' : ''}`
        )
      : null,
    h('p', { class: 'note' }, '図面（PDF）のトンボ・方位・地図の種類は、「出力」で選ぶ。'),
    h('h3', {}, '筆の塗り分け'),
    h(
      'div',
      { class: 'segs', role: 'group', 'aria-label': '塗り分け' },
      [
        ['kind', '区分'],
        ['chimoku', '地目'],
        ['owner', '所有者'],
        ['tachi', '立会']
      ].map(([k, n]) =>
        h(
          'button',
          {
            'aria-pressed': String(A.color === k),
            onclick: () => {
              A.color = k;
              render();
            }
          },
          n
        )
      )
    ),
    s.fit !== 'exact' ? h('h3', {}, '筆の位置') : null,
    s.fit !== 'exact' ? h('p', { class: 'note' }, !s.geo ? '任意座標の図面なので、実際の場所はまだ決まっていない。' : Site.pos(s)) : null,
    s.fit !== 'exact'
      ? h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn', onclick: () => align('lots') }, '筆の位置を直す'),
          h('button', { class: 'btn', onclick: setPlace }, s.geo ? '場所を決め直す' : '場所を決める'),
          A.sites.get(A.sid)?.geom ? h('button', { class: 'btn', onclick: joinSheet }, 'となりの図面をくっつける') : null,
          A.sites.get(A.sid)?.T
            ? h(
                'button',
                {
                  class: 'btn',
                  onclick: () => {
                    saveSite({ T: null, geo: null, c: null, zone: null, rough: null });
                    openSite(A.sid);
                    toast('筆の位置を元に戻した');
                  }
                },
                '元の位置に戻す'
              )
            : null
        )
      : null
  ];
};
/** 任意座標の現場を、緯度経度で実際の場所に置く */
const PREF = {
  1: 12,
  2: 10,
  3: 10,
  4: 10,
  5: 10,
  6: 10,
  7: 9,
  8: 9,
  9: 9,
  10: 9,
  11: 9,
  12: 9,
  13: 9,
  14: 9,
  15: 8,
  16: 7,
  17: 7,
  18: 6,
  19: 8,
  20: 8,
  21: 7,
  22: 8,
  23: 7,
  24: 6,
  25: 6,
  26: 6,
  27: 6,
  28: 5,
  29: 6,
  30: 6,
  31: 5,
  32: 3,
  33: 5,
  34: 3,
  35: 3,
  36: 4,
  37: 4,
  38: 4,
  39: 4,
  40: 2,
  41: 2,
  42: 1,
  43: 2,
  44: 2,
  45: 2,
  46: 2,
  47: 15
};
const setPlace = () => {
  if (LIVE) return livePlace();
  const s = A.site,
    z0 = s.zone || PREF[+String(s.code || '').slice(0, 2)] || 2,
    inp = h('input', { id: 'pl', placeholder: '33.540843, 130.428793', inputmode: 'text', autocomplete: 'off' }),
    zs = h(
      'select',
      { 'aria-label': '平面直角座標系' },
      G.ZONES.map((_, i) => (i ? h('option', { value: i, selected: i === z0 }, i + '系') : null))
    ),
    er = h('p', { class: 'note', role: 'alert' });
  dlg('場所を決める', [
    h('p', {}, `Googleマップで ${s.lot} のあたりを長押し（パソコンは右クリック）すると、「緯度, 経度」が出る。それを貼りつける。`),
    h('label', { class: 'f' }, '緯度, 経度', inp),
    h('label', { class: 'f' }, '座標系（福岡は2系）', zs),
    er,
    h(
      'button',
      {
        class: 'btn go',
        onclick: () => {
          const m = /(-?\d+\.\d+)[^\d-]+(-?\d+\.\d+)/.exec(G.z2h(inp.value));
          if (!m || +m[1] < 20 || +m[1] > 46 || +m[2] < 122 || +m[2] > 154) {
            er.textContent = '「33.54, 130.42」のような形で入れて';
            return;
          }
          const zone = +zs.value,
            [X, Y] = G.ll2xy(+m[1], +m[2], zone),
            e = G.centroid(Site.target(s).en),
            k = s.geo && s.T !== G.I ? s.T : G.I,
            p = G.ap(k, e),
            T = G.mul([1, 0, 0, 1, Y - p[0], X - p[1]], k),
            r = v => Math.round(v * 1000) / 1000;
          saveSite({ T, geo: true, zone, c: [r(Y), r(X)], rough: true });
          $('#dlg').close();
          const t = A.tab;
          openSite(A.sid).then(() => {
            A.tab = t;
            render();
            toast('仮の場所に置いた。地図や1/2500を重ねて「筆の位置を直す」で合わせて', 5200);
          });
        }
      },
      'ここに置く'
    ),
    h('p', { class: 'note' }, '向きや細かいずれは、あとから「筆の位置を直す」で合わせる。')
  ]);
  inp.focus();
};

/* ================= 出力 ================= */
let dlc;
const saveFile = async (name, data) => {
  if (dlc === undefined) {
    try {
      dlc = window.claude?.use ? await window.claude.use('downloads') : null;
    } catch {
      dlc = null;
    }
  }
  if (dlc && /\.ics$/.test(name)) {
    data = W.zip({ [name]: new TextEncoder().encode(data) });
    name = name.replace(/ics$/, 'zip');
  } // artifactでは .ics のまま保存できない
  if (dlc) {
    try {
      await dlc.save({ filename: name, data });
      toast(`${name} を保存した`);
      return true;
    } catch (e) {
      if (e?.code !== 'declined')
        dlg('保存できなかった', [
          h(
            'p',
            {},
            {
              rate_limited: '保存の確認がもう出ている。少し待ってから、もう一度押して。',
              host_unavailable: 'このアプリでは保存できない。ブラウザやパソコンで開くと保存できる。',
              unavailable: 'この画面では保存できない。',
              not_granted: 'この画面では保存できない。'
            }[e?.code] || String(e?.message || e)
          )
        ]);
      return false;
    }
  }
  if (window.claude) {
    dlg('保存できない', [h('p', {}, 'この開き方では、ファイルの保存が使えない。Claudeにログインして開くと保存できる。')]);
    return false;
  }
  if (LIVE && shareFile(name, data)) return true;
  const a = h('a', { href: URL.createObjectURL(new Blob([data])), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  toast(`${name} を保存した`);
  return true;
};
const sharpen = (c, w, hh) => {
  const q = document.createElement('canvas'),
    k = 7;
  q.width = Math.ceil(w / k);
  q.height = Math.ceil(hh / k);
  const g = q.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(c.canvas, 0, 0, q.width, q.height);
  const b = document.createElement('canvas');
  b.width = w;
  b.height = hh;
  const B = b.getContext('2d');
  B.imageSmoothingQuality = 'high';
  B.drawImage(q, 0, 0, w, hh);
  const x = c.getImageData(0, 0, w, hh),
    y = B.getImageData(0, 0, w, hh).data,
    d = x.data;
  for (let i = 0; i < d.length; i++) if (i % 4 !== 3) d[i] = d[i] + 0.5 * (d[i] - y[i]);
  c.putImageData(x, 0, 0);
};
/** 写真を、紙の窓に合わせて切り出す */
const ortho = async (s, id, V, px) => {
  if (LIVE) return liveOrtho(s, id, V, px);
  const L = s.img?.[id];
  if (!L) return null;
  const cv = document.createElement('canvas'),
    H2 = Math.round((px * V.h) / V.w);
  cv.width = px;
  cv.height = H2;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.fillStyle = '#fff';
  c.fillRect(0, 0, px, H2);
  const im = map.image(L.src);
  await im.done;
  if (!im.ok) throw new Error('写真を読み込めない');
  const f = px / (V.box[2] - V.box[0]),
    m = L.m,
    [ox, oy] = s.c;
  c.imageSmoothingQuality = 'high';
  c.setTransform(f * m[0], -f * m[1], f * m[2], -f * m[3], f * (m[4] - ox - V.box[0]), f * (V.box[3] - (m[5] - oy)));
  c.drawImage(im, 0, 0);
  if (!/^(z17|osm)/.test(id)) sharpen(c, px, H2);
  return cv;
};
A.pages = new Set(['map', 'photo', 'calc', 'list']);
A.all = false;
A.date = true;
const today = () => {
    const d = new Date();
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  },
  setOf = () => ({ office: A.set.office, author: A.set.author, date: A.date ? '作成日 ' + today() : '' });
/** いまの現場（または全部）を、書き出せる形にする */
const pack = async () => {
  if (!A.all) return [{ s: A.site, data: D, over: map.over }];
  const ids = [...BUILT.map(b => b[0]), ...[...A.sites].filter(([, d]) => d.geom).map(([i]) => i)],
    out = [];
  for (const i of ids) {
    if (i === A.sid) {
      out.push({ s: A.site, data: D, over: map.over });
      continue;
    }
    const s = buildSite(await rawSite(i), i),
      m = await Store.list(`sites/${i}/lots`);
    out.push({ s, data: q => m.get(q) || {}, over: [] });
  }
  return out;
};
const base = j => (j.length > 1 ? '筆マップ_全現場' : W.fname(`${j[0].s.city}${j[0].s.town}${j[0].s.lot}`));
let work = false;
const run = async (b, fn) => {
  if (work) return;
  work = true;
  const t = [...b.childNodes],
    w = b.offsetWidth;
  b.style.minWidth = w + 'px';
  b.replaceChildren('作成中…');
  b.disabled = true;
  await new Promise(r => setTimeout(r, 30));
  try {
    await fn(m => b.replaceChildren(m));
  } catch (e) {
    console.error(e);
    dlg('作れなかった', [h('p', {}, e.message)]);
  } finally {
    work = false;
    b.disabled = false;
    b.style.minWidth = '';
    b.replaceChildren(...t);
  }
};
/* ================= 現場ファイル（ほかの端末や、GitHubに置いた版に移す） ================= */
const SET = ['target', 'adj', 'near', 'T', 'geo', 'zone', 'c', 'rough', 'year', 'name', 'tol', 'roads', 'rmap', 'pn', 'sim', 'sh', 'split'],
  allIds = () => siteIds().filter(i => !isView(i));
/** もうある現場に上書きするとき、ファイルに入っていなければ、この端末で決めたものを残す */
const KEEP = ['year', 'name', 'tol', 'roads', 'rmap', 'pn', 'sim', 'sh', 'split'];
const exportSites = async (ids, bare) => {
  const sites = [];
  for (const i of ids) {
    const { img, id, ...geom } = await rawSite(i),
      o = A.sites.get(i) || {},
      lots = i === A.sid ? A.data : await Store.list(`sites/${i}/lots`),
      over = [];
    for (const [k, m] of await Store.list(`sites/${i}/over`)) {
      if (m.kind === 'img') continue;
      let z = '';
      for (let p = 0; p < m.n; p++) z += (await Store.get(`sites/${i}/over/${k}/part/p${p}`))?.d || '';
      over.push({ k, m, z });
    }
    sites.push({
      id: BUILT.some(b => b[0] === i) ? 'u' + i : i,
      title: geom.title || o.title,
      made: madeOf(i),
      set: Object.fromEntries(SET.filter(k => o[k] !== undefined && o[k] !== null).map(k => [k, o[k]])),
      geom,
      lots: Object.fromEntries(lots),
      over,
      ...(!bare && Photo.has(i) ? { photos: await Photo.out(i) } : {})
    });
  }
  return JSON.stringify({ app: 'fudemap', v: 1, at: new Date().toISOString(), sites });
};
/** keep: もうこの端末にある現場には上書きしない（合言葉で開くとき） */
const importSites = async (files, keep0) => {
  toast('現場ファイルを読み込み中…', 60000);
  let n = 0,
    up = 0,
    old = 0;
  const done = [];
  const okId = k => /^[A-Za-z0-9_\-.~:@+]{1,80}$/.test(k);
  try {
    for (const f of files) {
      const u8 = new Uint8Array(await f.arrayBuffer()),
        no = `${f.name} は現場ファイルではない。「現場ファイル_…」という名前の .json を選んで`;
      let L = [u8];
      if (!u8.length) throw new Error(`${f.name} は中身が空。保存し直してから選んで`);
      if (u8[0] === 0x50 && u8[1] === 0x4b) {
        const names = [];
        L = Object.values(
          fflate.unzipSync(u8, {
            filter: e => {
              names.push(e.name);
              return /\.json$/i.test(e.name) && e.originalSize < 8e7;
            }
          })
        );
        if (!L.length && names.some(n => /\.xml$/i.test(n))) {
          $('#toast').classList.remove('on');
          return newSite(files);
        }
      } // zipで固めた現場ファイルもOK。地図XMLなら「現場を足す」へ
      let j = null;
      for (const b of L) {
        try {
          const q = JSON.parse(new TextDecoder().decode(b));
          if (Vault.is(q)) {
            $('#toast').classList.remove('on');
            return vaultDlg(q);
          }
          if (q?.app === 'fudemap' && Array.isArray(q.sites)) {
            j = q;
            break;
          }
        } catch {
          /* つぎを見る */
        }
      }
      if (!j) throw new Error(no);
      for (const q of j.sites) {
        if (!q?.geom || !Array.isArray(q.geom.lots) || !q.geom.target) continue;
        const id = okId(q.id || '') && !BUILT.some(b => b[0] === q.id) ? q.id : 'u' + Date.now().toString(36) + n,
          g = { ...q.geom };
        if (keep0 && A.sites.get(id)?.geom) {
          old++;
          done.push(id);
          continue;
        }
        let z = Store.zip(g);
        if (Store.mode === 'db' && z.length > 235000) {
          delete g.base;
          const keep = new Set([g.target, ...g.adj, ...g.near]);
          z = Store.zip(g);
          if (z.length > 235000) {
            g.lots = g.lots.filter(l => keep.has(l.i));
            z = Store.zip(g);
          }
        }
        const had = A.sites.get(id),
          set = Object.fromEntries(SET.map(k => [k, q.set?.[k] ?? (had?.geom && KEEP.includes(k) ? had[k] : null) ?? null])),
          d = { title: String(q.title || g.title || '現場'), geom: z, made: q.made || new Date().toISOString(), ...set };
        if (A.sites.get(id)?.geom) up++;
        putLocal(id, d);
        cache.delete(id);
        await Store.save(`sites/${id}`, d, true);
        for (const [k, v] of Object.entries(q.lots || {})) if (okId(k) && v && typeof v === 'object') await Store.save(`sites/${id}/lots/${k}`, v);
        for (const o of q.over || []) {
          if (!okId(o.k) || !o.z) continue;
          const N = 180000,
            m = Math.ceil(o.z.length / N);
          for (let p = 0; p < m; p++) await Store.save(`sites/${id}/over/${o.k}/part/p${p}`, { d: o.z.slice(p * N, (p + 1) * N) }, true);
          await Store.save(`sites/${id}/over/${o.k}`, { ...o.m, n: m }, true);
        }
        if (q.photos?.length) await Photo.in(id, q.photos);
        n++;
        done.push(id);
      }
    }
    if (!n && !old) throw new Error('現場が入っていない');
    if (!old) bakMark(done);
    if ($('#dlg').open) $('#dlg').close();
    siteTabs();
    await openSite(done[0]);
    toast(
      old && !n
        ? `${old}か所とも、この端末にあるものを開いた`
        : `${n}か所の現場を読み込んだ${up ? `（うち${up}か所は上書き）` : old ? `（${old}か所は、この端末にあるものをそのまま）` : ''}`,
      old ? 5000 : 3200
    );
  } catch (e) {
    console.warn(e);
    toast('読み込めなかった');
    dlg('読み込めなかった', [h('p', {}, e.message), h('div', { class: 'row' }, siteBtn('btn go'))]);
  }
};
/* ----- ファイルを使わずに移す： 現場のデータを文字にしてコピーし、公開版で貼りつける ----- */
const PASTE = 'fudemap1:',
  PUB = 'https://bb117010.github.io/kijunten-map/fude/';
/** 文字にした現場。道路・建物の線は、公開版が国土地理院から読み込むので、のせない */
const copyText = async ids => {
  const j = JSON.parse(await exportSites(ids, true));
  for (const q of j.sites) delete q.geom.base;
  return PASTE + Store.zip(j);
};
const copyDlg = () => {
  const all = allIds(),
    one = A.sid && A.sid !== 'sample' ? A.sid : null;
  let ids = all,
    t = '',
    n = 0;
  const go = h('button', { class: 'btn go', disabled: true }, '用意している…'),
    st = h('p', { class: 'note', role: 'status' }),
    box = h('div', { style: 'display:grid;gap:10px' }),
    pick = h('div', { class: 'segs', role: 'group', 'aria-label': 'どの現場を移す？', hidden: !(one && all.length > 1) });
  const name = () => (ids.length > 1 ? `${ids.length}か所をコピー` : 'この現場をコピー'),
    ready = async () => {
      const me = ++n;
      pick.replaceChildren(
        ...[
          [all, `全部（${all.length}か所）`],
          [[one], 'この現場だけ']
        ].map(([L, w]) =>
          h(
            'button',
            {
              'aria-pressed': String(L.length === ids.length),
              onclick: () => {
                ids = L;
                ready();
              }
            },
            w
          )
        )
      );
      go.disabled = true;
      go.replaceChildren('用意している…');
      box.replaceChildren();
      st.textContent = '';
      try {
        const v = await copyText(ids);
        if (me !== n) return;
        t = v;
        go.disabled = false;
        go.replaceChildren(ic('copy'), name());
        go.focus({ preventScroll: true });
      } catch (e) {
        if (me === n) st.textContent = '用意できなかった：' + e.message;
      }
    };
  const pass = h('div', { class: 'pass', hidden: true });
  if (!LIVE)
    fetch('data/pass.json')
      .then(r => (r.ok ? r.json() : null))
      .then(j => {
        if (!j?.p) return;
        pass.hidden = false;
        pass.replaceChildren(
          h('b', {}, `はじめの${j.n}か所は、合言葉だけで開ける`),
          h('p', { class: 'pw', lang: 'ja' }, j.p),
          h(
            'div',
            { class: 'row' },
            h('button', { class: 'btn sm go', onclick: () => copy(j.p, '合言葉をコピーした') }, ic('copy'), '合言葉をコピー'),
            lk(PUB, '公開サイトを開く', 'btn sm')
          ),
          h(
            'p',
            { class: 'note' },
            '公開サイトのはじめの画面か、「現場を足す」の「合言葉で開く」に入れる。どの端末でも同じ。見せていい人にだけ伝える。'
          )
        );
      })
      .catch(() => {});
  dlg(LIVE ? 'コピーで移す' : '公開サイトへ移す', [
    pass,
    h(
      'p',
      {},
      LIVE
        ? '現場を、書き込んだ内容ごとほかの端末の筆マップに入れる。ファイルは使わない。'
        : '自分で足した現場や、書き込んだ内容もいっしょに移すときは、こちら。'
    ),
    pick,
    h(
      'ol',
      { class: 'steps' },
      h('li', {}, go, st, box),
      h('li', {}, LIVE ? 'ほかの端末やブラウザで、筆マップを開く' : lk(PUB, '公開サイトを開く', 'btn')),
      h('li', {}, '「コピーした現場を貼りつける」を押す（はじめの画面か、「現場を足す」の中）')
    ),
    touchy
      ? h(
          'p',
          { class: 'note' },
          h('b', {}, 'スマホは、いつも使う開き方で貼りつける　'),
          'ホーム画面のアイコンから開いたときと、ブラウザやほかのアプリの中で開いたときでは、保存先が別になる。'
        )
      : null,
    h(
      'p',
      { class: 'note' },
      'コピーした中身には、地番や、書き込んだ所有者の名前も入っている。メッセージなど、ほかの所には貼らないように。写真は入らないので、移すときは「現場ファイル」で。'
    )
  ]);
  const ok = () => {
    st.textContent = 'コピーした。つぎは、移す先で貼りつける';
    go.replaceChildren(ic('copy'), 'もう一度コピー');
  };
  go.onclick = () => {
    const x = h('textarea', { readonly: true, rows: 3, 'aria-label': 'コピーする文字' });
    x.value = t;
    const byHand = () => {
      st.textContent = '';
      box.replaceChildren(h('p', { class: 'note' }, 'ここを長押しして「すべてを選択」→「コピー」（パソコンは Ctrl+C）'), x);
      x.focus();
      x.select();
    };
    const old = () => {
      let done = false;
      box.replaceChildren(x);
      x.focus();
      x.select();
      x.setSelectionRange(0, t.length);
      try {
        done = document.execCommand('copy');
      } catch {
        done = false;
      }
      if (done) {
        box.replaceChildren();
        ok();
      } else byHand();
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(t).then(ok, old);
    else old();
  };
  ready();
};
/** コピーした現場を読み込む。読み取れないときは、貼りつける欄を出す */
const pasteSites = async () => {
  const take = async t => {
    t = String(t || '').trim();
    const i = t.indexOf(PASTE),
      z = i < 0 ? '' : t.slice(i + PASTE.length).replace(/\s/g, '');
    if (!/^[A-Za-z0-9+/]{20,}=*$/.test(z)) return false;
    let j;
    try {
      j = Store.unzip(z);
    } catch {
      throw new Error('コピーが途中で切れている。もう一度コピーしてから');
    }
    await importSites([new File([JSON.stringify(j)], 'コピーした現場.json')]);
    return true;
  };
  let t = null;
  try {
    t = await navigator.clipboard.readText();
  } catch {
    t = null;
  }
  try {
    if (t && (await take(t))) return;
  } catch (e) {
    toast(e.message, 5000);
  }
  const x = h('textarea', { rows: 4, 'aria-label': '貼りつける欄', placeholder: 'ここに貼りつける' }),
    m = h('p', { class: 'note', role: 'status' }, t === null ? '' : 'コピーしてあるのは、現場のデータではないみたい。');
  x.addEventListener('input', async () => {
    if (!x.value.trim()) return;
    try {
      if (!(await take(x.value))) m.textContent = '現場のデータではないみたい。コピーし直してから貼りつけて';
    } catch (e) {
      m.textContent = e.message;
    }
  });
  dlg('コピーした現場を貼りつける', [
    h(
      'p',
      {},
      'もとの筆マップで「出力」→「公開サイトへ移す」（公開版は「コピーで移す」）を押すと、現場をコピーできる。コピーしたら、下の欄を長押しして「ペースト」（パソコンは Ctrl+V）。'
    ),
    x,
    m,
    h('p', { class: 'note' }, '読み込んだ現場は、この端末の中だけに入る。')
  ]);
  x.focus();
};
const DO = {
  copy: async () => copyDlg(),
  link: async () => linkDlg(),
  lock: async () => lockDlg(A.all ? allIds() : [A.sid]),
  file: b =>
    run(b, async () => {
      const ids = A.all ? allIds() : [A.sid];
      return keepCopy(`現場ファイル_${ids.length > 1 ? `${ids.length}か所` : W.fname(nameOf(A.sid))}.json`, ids);
    }),
  pdf: b =>
    run(b, async say => {
      const j = await pack(),
        r = await Pdf.make(
          j,
          Object.keys(Pdf.PAGES).filter(k => A.pages.has(k)),
          { set: setOf(), ortho, prog: say }
        );
      const ok = await saveFile(`面積付き隣接図_${base(j)}.pdf`, r.bytes),
        n = [
          r.bad.length ? `PDFの字体にない字は〓にした：${r.bad.join('、')}` : '',
          r.miss.length ? `図に入りきらなかった地番：${r.miss.join('、')}（面積表にはある）` : ''
        ].filter(Boolean);
      if (ok && n.length)
        dlg(
          'PDFの確認',
          n.map(t => h('p', {}, t))
        );
    }),
  xlsx: b =>
    run(b, async () => {
      const j = await pack();
      if (j.length === 1) return saveFile(`筆一覧_${base(j)}.xlsx`, Site.xlsx(j[0].s, j[0].data));
      return saveFile('筆一覧_全現場.zip', W.zip(Object.fromEntries(j.map(q => [`筆一覧_${base([q])}.xlsx`, Site.xlsx(q.s, q.data)]))));
    }),
  sima: b =>
    run(b, async () => {
      const j = await pack(),
        f = {};
      for (const q of j) for (const x of Site.simaFiles(q.s)) f[x.name] = x.data();
      return saveFile(`SIMA_${base(j)}.zip`, W.zip(f));
    }),
  dxf: b =>
    run(b, async () => {
      const j = await pack();
      return saveFile(`DXF_${base(j)}.zip`, W.zip(Object.fromEntries(j.map(q => [base([q]) + '.dxf', Site.dxf(q.s)]))));
    }),
  kml: b =>
    run(b, async () => {
      const j = (await pack()).filter(q => q.s.geo && q.s.zone);
      if (!j.length) throw new Error('任意座標のままなので、Googleアースには出せない。「重ねる」で場所を決めてから');
      return saveFile(
        `Googleアース用_${base(j)}.zip`,
        W.zip({
          [`${base(j)}.kml`]: Site.kml(
            j.map(q => q.s),
            s => j.find(q => q.s === s).data
          )
        })
      );
    }),
  csv: b =>
    run(b, async () => {
      const j = await pack();
      if (j.length === 1) return saveFile(`座標_${base(j)}.csv`, Site.csv(j[0].s));
      return saveFile('座標_全現場.zip', W.zip(Object.fromEntries(j.map(q => [`座標_${base([q])}.csv`, Site.csv(q.s)]))));
    }),
  png: b =>
    run(b, async () => {
      const m = $('#map'),
        d = map.dpr,
        cv = h('canvas', { width: m.width, height: Math.round((map.h - map.inset.b) * d) }),
        c = cv.getContext('2d'),
        t = $('#credit').textContent + (/OpenStreetMap/.test($('#credit').textContent) ? '（openstreetmap.org/copyright）' : '');
      c.drawImage(m, 0, 0);
      c.scale(d, d);
      c.font = `11px ${FONT}`;
      const w1 = c.measureText(t).width + 12,
        H1 = map.h - map.inset.b;
      c.fillStyle = 'rgba(255,255,255,.88)';
      c.fillRect(map.w - w1, H1 - 18, w1, 18);
      c.fillStyle = '#33414f';
      c.textBaseline = 'middle';
      c.fillText(t, map.w - w1 + 6, H1 - 8.5);
      const w = await new Promise(r => cv.toBlob(r, 'image/png'));
      return saveFile(`地図_${base([{ s: A.site }])}.png`, new Uint8Array(await w.arrayBuffer()));
    })
};
let pvN = 0;
const previews = async s => {
  const n = ++pvN;
  for (const k of Object.keys(Pdf.PAGES)) {
    const c = $(`#pv-${k}`);
    if (!c || !Pdf.can(s, k)) continue;
    await new Promise(r => setTimeout(r, 30));
    if (n !== pvN || A.tab !== 'out') return;
    let first = true;
    try {
      await Pdf.preview(
        () => {
          const cv = first ? c : document.createElement('canvas');
          first = false;
          cv.width = 560;
          cv.height = 396;
          return cv.getContext('2d');
        },
        { s, data: D, over: map.over },
        k,
        { set: setOf(), ortho }
      );
    } catch (e) {
      console.error(e);
    }
  }
};
const zoomPage = async k => {
  const cv = h('canvas', { style: 'width:max(100%, 1080px);display:block;background:#fff' });
  dlg(Pdf.PAGES[k][0], [h('div', { class: 'scroll', style: 'margin:0 -12px' }, cv)], true);
  let first = true;
  await Pdf.preview(
    () => {
      const c = first ? cv : document.createElement('canvas');
      first = false;
      c.width = 2400;
      c.height = 1697;
      return c.getContext('2d');
    },
    { s: A.site, data: D, over: map.over },
    k,
    { set: setOf(), ortho }
  );
};
/** 図面の見た目（方位・トンボ・地図の下地）。選んだものは、事務所名と一緒におぼえておく */
const figLoad = () => {
  const f = A.set;
  Object.assign(Pdf.fig, {
    north: f.north in Pdf.NORTH || f.north === 'none' ? f.north : 'duo',
    grid: [0, 1, 2].includes(f.grid) ? f.grid : null,
    bg: ['gsi', 'osm', 'none'].includes(f.bg) ? f.bg : 'gsi'
  });
};
const figSet = p => {
  Object.assign(A.set, p);
  figLoad();
  Store.save('app/settings', p).catch(() => toast('保存できなかった'));
  render();
  map.redraw();
};
const figBox = s => {
  const off = Store.mode === 'wait',
    seg = (label, L, cur, key, ng = {}) =>
      h(
        'div',
        { class: 'segs', role: 'group', 'aria-label': label },
        L.map(([k, n]) => h('button', { 'aria-pressed': String(cur === k), disabled: off || !!ng[k], onclick: () => figSet({ [key]: k }) }, n))
      ),
    osm = Pdf.hasOsm(s),
    g = Pdf.fig.grid ?? (s.fit === 'exact' ? 2 : 0);
  return h(
    'div',
    { class: 'fig' },
    h('h4', {}, '方位'),
    h(
      'div',
      { class: 'norths', role: 'group', 'aria-label': '方位の形' },
      [...Object.entries(Pdf.NORTH).map(([k, v]) => [k, v[0]]), ['none', 'なし']].map(([k, n]) => {
        const c = h('canvas', { width: 76, height: 128, 'aria-hidden': 'true' });
        if (k !== 'none') {
          const pp = new Pdf.CanvasPainter(() => c.getContext('2d'));
          pp.page(20, 33.7);
          Pdf.north(pp, 10, 31.6, 0.97, k);
        }
        return h('button', { 'aria-pressed': String(Pdf.fig.north === k), disabled: off, onclick: () => figSet({ north: k }) }, c, h('span', {}, n));
      })
    ),
    h('h4', {}, 'トンボ（座標の十字）'),
    seg(
      'トンボ',
      [
        [0, 'なし'],
        [1, '十字だけ'],
        [2, '座標つき']
      ],
      g,
      'grid'
    ),
    g && s.fit !== 'exact'
      ? h(
          'p',
          { class: 'note' },
          s.geo
            ? `公共座標${s.zone}系の十字。この図面は任意座標なので、筆の位置のほうは推定（図にもそう書く）。`
            : '場所を決めていないので、元の図面の任意座標の十字になる。'
        )
      : null,
    h('h4', {}, '地図の下地'),
    seg(
      '地図の下地',
      [['gsi', '国土地理院'], ...(LIVE || osm ? [['osm', 'OSM']] : []), ['none', 'なし']],
      Pdf.fig.bg === 'osm' && !osm ? 'gsi' : Pdf.fig.bg,
      'bg',
      { osm: !osm }
    ),
    Pdf.fig.bg === 'osm' && osm
      ? h(
          'p',
          { class: 'note' },
          '隣接図・案内図・今の地図が、OpenStreetMapになる。絵の地図なので、大きく刷ると国土地理院より粗い。住宅地では、建物があまり描かれていない所も多い。'
        )
      : !LIVE && !osm
        ? h('p', { class: 'note' }, 'OpenStreetMapは、公開サイトのほうで選べる（Claudeの中では、外の地図を読み込めない）。')
        : LIVE && !osm
          ? h('p', { class: 'note' }, 'OSMは、「重ねる」で場所を決めると選べる。')
          : null
  );
};
/** たたんでおける区切り。開いたかどうかは、この端末がおぼえておく */
const fold = (key, title, sub, ...kids) => {
  const F = Store.pref('fold') || {},
    d = h(
      'details',
      { class: 'fold', id: 'fd-' + key, open: !!(F.all || F[key]) },
      h('summary', {}, h('b', {}, title), sub ? h('small', {}, sub) : null),
      h('div', { class: 'fb' }, kids)
    );
  d.addEventListener('toggle', () => {
    const q = Store.pref('fold') || {};
    if (!q.all && !!q[key] !== d.open) Store.pref('fold', { ...q, [key]: d.open });
  });
  return d;
};
PANEL.out = s => {
  const line = (n, t, k, lab) =>
      h('div', {}, h('b', {}, n), h('button', { class: 'btn sm', onclick: e => DO[k](e.currentTarget) }, lab || '保存'), h('p', {}, t)),
    ks = Object.keys(Pdf.PAGES).filter(k => Pdf.can(s, k)),
    far = Site.simaFiles(s),
    off = Store.mode === 'wait';
  setTimeout(() => previews(s));
  const go = h('button', { id: 'pdfGo', class: 'btn go', onclick: e => DO.pdf(e.currentTarget) }),
    cnt = () => {
      const n = ks.filter(k => A.pages.has(k)).length;
      go.disabled = !A.pages.size;
      go.replaceChildren(ic('file'), `PDFを作る（${n}ページ）`);
    };
  cnt();
  const name = (id, k, n) =>
    h(
      'label',
      { class: 'f' },
      n,
      h('input', {
        id,
        autocomplete: 'off',
        value: A.set[k] || '',
        disabled: off,
        onchange: e => {
          A.set[k] = e.target.value;
          Store.save('app/settings', { [k]: e.target.value });
          previews(s);
        }
      })
    );
  return [
    s.rough
      ? h(
          'p',
          { class: 'note', style: 'border-left:4px solid var(--or);padding-left:11px' },
          h('b', {}, 'まだ位置合わせ前　'),
          '地図・写真との重なりと、Googleアース・DXFの位置は当てにならない。「重ねる」の「筆の位置」で合わせてから出して。'
        )
      : null,
    h(
      'div',
      { class: 'gos' },
      go,
      h(
        'label',
        { class: 'chk' },
        h('input', {
          type: 'checkbox',
          checked: A.all,
          onchange: e => {
            A.all = e.target.checked;
          }
        }),
        h('span', {}, '全部の現場をまとめて出す')
      )
    ),
    h(
      'div',
      { class: 'pages', role: 'group', 'aria-label': 'PDFに入れるページ（A3・同じ縮尺で印刷できる）' },
      ks.map(k =>
        h(
          'div',
          { class: 'pg' },
          h('canvas', { id: 'pv-' + k, role: 'img', 'aria-label': Pdf.PAGES[k][0] + 'の見本。押すと大きく出る', onclick: () => zoomPage(k) }),
          h(
            'label',
            {},
            h('input', {
              type: 'checkbox',
              checked: A.pages.has(k),
              onchange: e => {
                e.target.checked ? A.pages.add(k) : A.pages.delete(k);
                cnt();
              }
            }),
            Pdf.PAGES[k][0]
          )
        )
      )
    ),
    h(
      'div',
      { class: 'outs' },
      line(
        'SIMA',
        'いつもの形式（zip）。' +
          (far.length > 1
            ? '元の座標' +
              (far.some(f => f.k === 'join') ? '、別図面も合成' : '') +
              (far.some(f => f.k === 'map') ? '、公共座標に合わせた推定' : '') +
              'の' +
              far.length +
              '種類'
            : '元の座標のまま'),
        'sima'
      ),
      line('Excel', '筆一覧・求積表・座標。地目や所有者を書き込んで使える', 'xlsx')
    ),
    h(
      'div',
      { class: 'folds' },
      fold('fig', '図面の見た目', '方位・トンボ・地図の下地', figBox(s)),
      fold(
        'name',
        '図面に入れる名前',
        '事務所名・作成者・日付',
        h('div', { class: 'grid2' }, name('s-off', 'office', '事務所名'), name('s-aut', 'author', '作成者')),
        h(
          'label',
          { class: 'chk' },
          h('input', {
            type: 'checkbox',
            checked: A.date,
            onchange: e => {
              A.date = e.target.checked;
              previews(s);
            }
          }),
          '今日の日付を入れる'
        )
      ),
      fold(
        'more',
        'ほかの形で出す',
        'Googleアース・DXF・CSV・画像',
        h(
          'div',
          { class: 'outs' },
          line(
            'Googleアース',
            s.geo
              ? 'KML（zip）。Googleアースに読み込むと、筆がそのまま重なる'
              : 'まだ場所が決まっていないので出せない。「重ねる」で場所を決めると出せる',
            'kml'
          ),
          line(
            'DXF',
            s.geo
              ? `CAD用（zip）。公共座標${s.zone}系・メートル${s.rough ? '・位置合わせ前' : s.fit !== 'exact' ? '・位置は推定' : ''}`
              : 'CAD用（zip）。元の任意座標・メートル',
            'dxf'
          ),
          line('座標のCSV', '全部の筆の点名とXY' + (s.geo ? '、緯度経度' : ''), 'csv'),
          line('今の地図の画像', '左に見えている地図をそのままPNGに'.replace('左に', phone.matches ? '上に' : '右に'), 'png')
        )
      ),
      fold(
        'move',
        LIVE ? 'ほかの端末に移す・控え' : '公開サイトへ移す・控え',
        'コピー・現場ファイル・リンク・QR',
        h(
          'div',
          { class: 'outs' },
          line(
            LIVE ? 'コピーで移す' : '公開サイトへ移す',
            LIVE
              ? 'ファイルを使わずに、コピーと貼りつけで、ほかの端末やブラウザの筆マップに移す'
              : 'ファイルを使わずに、合言葉か、コピーと貼りつけで、公開版の筆マップに移す',
            'copy',
            'ひらく'
          ),
          line(
            '現場ファイル',
            LIVE
              ? 'ほかの端末に移す用。書き込んだ内容・重ねた図・写真も入る。読み込むときは「現場を足す」から'
              : 'GitHubに置いた版や、ほかの端末に移す用。書き込んだ内容・重ねた図・写真も入る',
            'file'
          ),
          line('合言葉つきファイル', '現場ファイルに暗号をかける。メールやLINEで送っても、合言葉がないと開けない', 'lock', '作る'),
          line('見るだけリンク・QR', 'この土地の形・面積・場所だけを、LINEなどで見せる。所有者やメモは入らない', 'link', '作る')
        )
      ),
      fold(
        'src',
        'もとのデータ・注意',
        '',
        h('p', { class: 'note' }, '面積・辺長は、図上測量の座標から計算した値。登記簿の地積や実測値ではない。'),
        A.sid === 'sample' ? null : srcLinks(s)
      ),
      fold(
        'etc',
        'おまけ' + (BUILT.some(b => b[0] === A.sid) ? '' : '・現場を消す'),
        '',
        simChk(),
        !BUILT.some(b => b[0] === A.sid)
          ? h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => delSite() }, ic('trash'), 'この現場を消す'))
          : null
      )
    )
  ];
};
const delSite = (id = A.sid) =>
  dlg('この現場を消す？', [
    h('p', {}, `「${nameOf(id)}」と、書き込んだ地目・所有者・立会の記録${Photo.has(id) ? '・写真' : ''}が消える。元には戻せない。`),
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn', onclick: () => $('#dlg').close() }, 'やめる'),
      h(
        'button',
        {
          class: 'btn go',
          onclick: () => {
            $('#dlg').close();
            dropSite(id);
          }
        },
        '消す'
      )
    )
  ]);
/** 現場と、その中の書き込み・重ねた図をぜんぶ消す */
const dropSite = async id => {
  for (const [i, e] of pend)
    if (e.sid === id) {
      clearTimeout(e.t);
      pend.delete(i);
    }
  const list = A.listing;
  if (id === A.sid) {
    const L = byYear().find(e => e[1].includes(id))?.[1] || [],
      k = L.indexOf(id);
    await openSite(L[k + 1] || L[k - 1] || siteIds().find(i => i !== id) || null);
    if (list) showList(true);
  }
  const del = p => Store.del(p).catch(() => {}),
    lots = await Store.list(`sites/${id}/lots`).catch(() => new Map()),
    over = await Store.list(`sites/${id}/over`).catch(() => new Map());
  for (const i of lots.keys()) await del(`sites/${id}/lots/${i}`);
  for (const [k, m] of over) {
    for (let i = 0; i < (m.n || 0); i++) await del(`sites/${id}/over/${k}/part/p${i}`);
    await del(`sites/${id}/over/${k}`);
    if (m.kind === 'img') Store.kv.del(`img/${id}/${k}`).catch(() => {});
  }
  await Photo.drop(id).catch(() => {});
  A.sites.delete(id);
  fresh.delete(id);
  cache.delete(id);
  for (const k of ['rec/', 'keep/']) Store.kv.del(k + id).catch(() => {});
  try {
    await Store.del(`sites/${id}`);
    toast('消した');
  } catch {
    toast('消せなかった');
  }
  if (!siteIds().length) showList(false);
  siteTabs();
};

/* ================= 現場を足す ================= */
const newSite = async files => {
  const st = h('div', { style: 'display:grid;gap:12px' }),
    bar = h('i'),
    pr = h('div', { hidden: true }, h('p', { class: 'note', id: 'nsP' }, '読み込み中'), h('div', { class: 'bar' }, bar)),
    found = h('div', { style: 'display:grid;gap:12px', hidden: true });
  let rad = 50,
    t = 0;
  const hits = h('div', { class: 'hits', hidden: true }),
    cnt = h('p', { class: 'note', role: 'status' }),
    q = h('input', {
      id: 'ns-q',
      type: 'search',
      placeholder: '例：中央1丁目2-3',
      autocomplete: 'off',
      oninput: () => {
        clearTimeout(t);
        t = setTimeout(find, 160);
      }
    });
  const find = async () => {
    const v = q.value.trim();
    if (!v) {
      hits.hidden = true;
      cnt.textContent = '';
      return;
    }
    const r = await call('search', { q: v });
    if (q.value.trim() !== v) return;
    hits.hidden = !r.total;
    cnt.textContent = r.total
      ? `${G.fmt(r.total, 0)}筆${r.total > r.hits.length ? `（はじめの${r.hits.length}筆を表示）` : ''}`
      : 'その地番は見つからない。となりの番号のXMLかもしれない';
    hits.replaceChildren(
      ...r.hits.map(x =>
        h(
          'button',
          { onclick: () => make(x) },
          h('b', {}, `${G.z2h(x.o)}${G.z2h(x.c)}${x.k} ${x.n}`),
          h('span', {}, x.a === undefined ? '' : G.m2(x.a) + ' ㎡'),
          h(
            'small',
            {},
            x.b === undefined
              ? `${x.city}・${x.cs}${x.s ? '・図面 ' + x.s.trim() : ''}${x.u ? `・筆界未定（${x.u.length}筆）` : ''}`
              : `${x.file}${x.s ? '・' + x.s : ''}`
          )
        )
      )
    );
  };
  let busy = false;
  const make = async x => {
    if (busy) return;
    busy = true;
    try {
      if (x.b !== undefined) {
        const p = $('#nsP'),
          say = t => v => {
            p.textContent = t;
            bar.style.width = v * 100 + '%';
          };
        pr.hidden = false;
        say('その地図を開いている')(0.2);
        const o = await call('open', { b: x.b, i: x.i }, say('その地図を開いている'));
        await call('around', { ...o, rad }, say('まわりの地図をたしかめている'));
        x = { ...x, ...o };
      }
      const j = await call('extract', { f: x.f, id: x.id, rad });
      j.geod = j.geod || '';
      let geom = Store.zip(j);
      if (geom.length > 235000) {
        const keep = new Set([j.target, ...j.near]);
        j.lots = j.lots.filter(l => keep.has(l.i));
        geom = Store.zip(j);
      }
      if (geom.length > 250000) throw new Error('筆が多すぎて保存できない。範囲を小さくして');
      const id = 'u' + Date.now().toString(36),
        d = { title: j.title, geom, made: new Date().toISOString() };
      putLocal(id, d);
      Store.save(`sites/${id}`, d, true).catch(() => toast('現場を保存できなかった。この画面を閉じるまでは使える'));
      $('#dlg').close();
      siteTabs();
      await openSite(id);
      A.tab = 'lot';
      render();
      toast(`${j.title} を作った（隣接 ${j.adj.length}筆・まわり ${j.near.length}筆）`);
      if (LIVE && !A.site.geo) livePlace(true);
    } catch (e) {
      cnt.textContent = e.message;
    }
    busy = false;
    pr.hidden = true;
  };
  const list = r => {
    const big = r.big || [];
    found.hidden = !r.files.length && !big.length;
    st.replaceChildren(
      ...big.map(b =>
        h(
          'p',
          { class: 'note' },
          h('b', {}, b.name),
          `　${b.town.match(/^.*?(?:市.+?区|[市区]|郡.+?[町村]|[町村])/)?.[0] || ''}の地図 ${b.maps}枚・${G.fmt(b.lots, 0)}筆${/^\d{6}/.test(b.at) ? `（${b.at.slice(0, 4)}年${+b.at.slice(4, 6)}月の時点）` : ''}`
        )
      ),
      ...r.files.map(f => h('p', { class: 'note' }, h('b', {}, f.name), `　${f.city} ${f.map}・${f.cs}・${G.fmt(f.lots, 0)}筆`)),
      ...r.bad.map(b => h('p', { class: 'note' }, `${b} には地図XMLが入っていない`))
    );
    if (!found.hidden) {
      guide.open = false;
      q.focus();
      find();
    }
  };
  const load = async f => {
    if (f.every(e => /\.json$/i.test(e.name))) return importSites(f);
    pr.hidden = false;
    const p = $('#nsP');
    try {
      list(
        await call('xml', { files: f }, v => {
          bar.style.width = v * 100 + '%';
          p.textContent = `読み込み中 ${Math.round(v * 100)}%`;
        })
      );
    } catch (e) {
      st.replaceChildren(h('p', {}, '読み込めなかった：' + e.message));
    }
    pr.hidden = true;
  };
  found.append(
    h('label', { class: 'f' }, '申請地の地番', q),
    cnt,
    hits,
    h(
      'label',
      { class: 'f' },
      'まわりの筆を取る範囲（申請地の中心から）',
      h(
        'select',
        {
          onchange: e => {
            rad = +e.target.value;
          }
        },
        [30, 50, 80, 100, 150].map(v => h('option', { value: v, selected: v === 50 }, v + 'm以内'))
      )
    )
  );
  const guide = xmlGuide(!files && !wk);
  dlg('現場を足す', [
    h('p', {}, '法務省の地図XMLから、申請地と隣接・まわりの筆を取り出して、新しい現場を作る。'),
    fileZone(
      'ns-f',
      '.zip,.xml,.json',
      '地図XMLを選ぶ',
      '市区町村まるごとのzipでも、番号ごとのzipでも、開かずにそのままでOK。いくつかまとめてでもいい。書き出した「現場ファイル」もここから',
      load
    ),
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn sm', onclick: pasteSites }, ic('copy'), 'コピーした現場を貼りつける'),
      LIVE ? h('button', { class: 'btn sm', onclick: () => vaultDlg() }, ic('key'), '合言葉で開く') : null
    ),
    pr,
    st,
    found,
    guide
  ]);
  if (files) load(files);
  else if (wk)
    call('xml', { files: [] }).then(r => {
      if (r.files.length || r.big?.length) list(r);
    });
};

/* ================= ファイルを落として読み込む ================= */
{
  let n = 0;
  const has = e => [...(e.dataTransfer?.types || [])].includes('Files');
  addEventListener('dragenter', e => {
    if (has(e)) {
      n++;
      $('#drop').hidden = false;
    }
  });
  addEventListener('dragleave', e => {
    if (has(e) && --n <= 0) {
      n = 0;
      $('#drop').hidden = true;
    }
  });
  addEventListener('dragover', e => {
    if (has(e)) e.preventDefault();
  });
  addEventListener('drop', e => {
    if (!has(e)) return;
    e.preventDefault();
    n = 0;
    $('#drop').hidden = true;
    const f = [...e.dataTransfer.files];
    if (!f.length) return;
    if ($('#dlg').open && $('#ns-f')) newSite(f);
    else if (A.site && (($('#dlg').open && $('#bk-f')) || f.every(q => /\.(pdf|xlsx)$/i.test(q.name)))) bulkDlg(f);
    else addOver(f);
  });
}

/* ================= パソコンのアプリとして入れる ================= */
const appIcon = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#1f3a5f';
  g.beginPath();
  g.roundRect(0, 0, 256, 256, 56);
  g.fill();
  const P = L => {
    g.beginPath();
    L.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
    g.closePath();
  };
  g.lineJoin = 'round';
  P([
    [46, 96],
    [128, 52],
    [212, 90],
    [184, 206],
    [70, 194]
  ]);
  g.fillStyle = '#fbfaf5';
  g.fill();
  P([
    [128, 52],
    [212, 90],
    [184, 206],
    [112, 198]
  ]);
  g.fillStyle = '#ff9a4d';
  g.fill();
  P([
    [46, 96],
    [128, 52],
    [212, 90],
    [184, 206],
    [70, 194]
  ]);
  g.lineWidth = 11;
  g.strokeStyle = '#ffffff';
  g.stroke();
  return c.toDataURL('image/png');
};
const desktopApp = async () => {
  try {
    const d = window.claude?.use ? await window.claude.use('desktop') : null;
    if (!d) return;
    if (d.app?.dock) return void d.app.dock.setIcon(appIcon()).catch(() => {});
    const st = await d.install?.state(),
      b = $('#inst');
    if (st === 'available') {
      b.hidden = false;
      b.onclick = () =>
        d.install.request().then(
          r => {
            if (r === 'installed') b.hidden = true;
          },
          () => {}
        );
    } else if (st === 'installed' && d.install.open) {
      b.hidden = false;
      b.textContent = 'アプリで開く';
      b.onclick = () => d.install.open().catch(() => {});
    }
  } catch {
    /* 使えない所では何も出さない */
  }
};
