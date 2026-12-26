/* 現場の一覧： 年ごとに分けて、現場をカードで並べる */
const LS = { q: '', shut: new Map(), rec: new Map(), io: null, last: Promise.resolve() };
const showList = on => {
  if (on === !!A.listing || (on && !siteIds().length)) return;
  const L = $('#list');
  A.listing = on;
  L.hidden = !on;
  $('#year').setAttribute('aria-expanded', String(on));
  if (!on) {
    LS.io?.disconnect();
    LS.io = null;
    L.replaceChildren();
    map.redraw();
    return;
  }
  if (map.tool) closeTool();
  LS.q = '';
  LS.shut.clear();
  const many = siteIds().length > 5;
  L.replaceChildren(
    h(
      'div',
      { class: 'in' },
      h(
        'div',
        { class: 'lh' },
        h('h2', {}, '現場の一覧'),
        many
          ? h('input', {
              type: 'search',
              id: 'ls-q',
              placeholder: '現場名・町名・地番でさがす',
              'aria-label': '現場をさがす',
              autocomplete: 'off',
              oninput: e => {
                LS.q = e.target.value;
                drawYears();
              }
            })
          : null,
        h('button', { class: 'btn go', onclick: () => newSite() }, ic('plus'), '現場を足す'),
        siteBtn(),
        LIVE
          ? h('button', { class: 'btn', onclick: pasteSites }, ic('copy'), '貼りつける')
          : h('button', { class: 'btn', onclick: () => copyDlg() }, ic('copy'), '公開サイトへ移す')
      ),
      h('div', { id: 'bak', hidden: true }),
      h('div', { id: 'next' }),
      gmStrip(),
      h('div', { id: 'years' }),
      Store.mode === 'local'
        ? h(
            'p',
            { class: 'note', style: 'margin-top:26px' },
            '現場のデータは、この端末の中だけにある。ときどき「控えを取る」でファイルに残しておくと安心。'
          )
        : null
    )
  );
  drawBak();
  drawNext();
  LS.io = new IntersectionObserver(
    E => {
      for (const e of E)
        if (e.isIntersecting) {
          LS.io?.unobserve(e.target);
          const c = e.target;
          LS.last = LS.last.then(() => (c.isConnected ? Promise.race([c.fill(), new Promise(z => setTimeout(z, 5000))]) : null)).catch(() => {});
        }
    },
    { root: L, rootMargin: '300px' }
  );
  drawYears();
  L.scrollTop = 0;
  const on1 = $('.site.on', L);
  if (on1 && on1.offsetTop > L.clientHeight) on1.scrollIntoView({ block: 'center' });
  L.focus({ preventScroll: true });
};
/** 年の見出しと、その年の現場。さがしているときは、当てはまる現場だけ */
const drawYears = () => {
  const W = $('#years');
  if (!W) return;
  const key = t =>
      G.z2h(String(t || ''))
        .toLowerCase()
        .replace(/\s/g, ''),
    q = key(LS.q),
    Y = byYear(),
    now = A.sid ? yearOf(A.sid) : 0,
    few = siteIds().length <= 12;
  LS.io?.disconnect();
  const top = $('#list').scrollTop;
  const hit = i => !q || [nameOf(i), titleOf(i), LS.rec.get(i)?.city].some(t => key(t).includes(q)),
    out = [];
  Y.forEach(([y, all], k) => {
    const ids = all.filter(hit);
    if (!ids.length) return;
    const open = q ? true : LS.shut.has(y) ? !LS.shut.get(y) : few || k === 0 || y === now;
    out.push(
      h(
        'section',
        { class: 'yr' },
        h(
          'header',
          {},
          h(
            'h3',
            {},
            h(
              'button',
              {
                'aria-expanded': String(open),
                onclick: () => {
                  LS.shut.set(y, open);
                  drawYears();
                }
              },
              ic('down'),
              `${y}年`,
              h('small', {}, `${ids.length}か所`)
            )
          ),
          h('button', { class: 'btn sm', onclick: () => cardsDlg(all, y) }, 'ならべてPDF'),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: e =>
                run(e.currentTarget, async () => {
                  if (await keepCopy(`現場ファイル_${y}年_${all.length}か所.json`, all)) drawBak();
                })
            },
            '控えを取る'
          )
        ),
        open ? h('div', { class: 'sites' }, ids.map(siteCard)) : null
      )
    );
  });
  W.replaceChildren(...(out.length ? out : [h('p', { style: 'padding:30px 0' }, '当てはまる現場がない')]));
  $('#list').scrollTop = top;
  for (const c of $$('.site', W)) LS.io?.observe(c);
};
const siteCard = id => {
  let pic = null;
  const d = A.sites.get(id) || {},
    n = nameOf(id),
    th = h('span', { class: 'th' }),
    sub = h('small', {}, d.name ? titleOf(id) : '　'),
    more = h('span', { style: 'display:contents' }),
    put = (r, m) => {
      const V = 'http://www.w3.org/2000/svg',
        s = document.createElementNS(V, 'svg');
      s.setAttribute('viewBox', `${-r.W * 1.5} ${-r.W} ${r.W * 3} ${r.W * 2}`);
      s.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      s.setAttribute('aria-hidden', 'true');
      for (const k of ['r', 'o', 'a', 't']) {
        const p = document.createElementNS(V, 'path');
        p.setAttribute('class', k);
        p.setAttribute('d', r[k]);
        s.append(p);
      }
      th.replaceChildren(...[s, pic].filter(Boolean));
      sub.textContent = d.name ? `${titleOf(id)}・${G.m2(r.area)}㎡` : `${r.city}・${G.m2(r.area)}㎡`;
      const i = h('i'),
        [done, need] = m;
      i.style.width = (done / Math.max(1, need)) * 100 + '%';
      i.style.background = 'var(--ok)';
      more.replaceChildren(
        need ? h('span', { class: 'mt' }, `立会 ${done}/${need}`, h('span', { class: 'prog' }, i)) : '',
        r.pos
          ? h('span', { class: 'pill', style: 'background:var(--orbg);color:var(--orink)' }, r.pos === 'none' ? '場所がまだ' : '位置合わせ前')
          : ''
      );
    },
    el = h(
      'div',
      { class: 'site' + (id === A.sid ? ' on' : '') },
      h(
        'button',
        {
          class: 'open',
          'aria-current': id === A.sid ? 'true' : null,
          onclick: () => {
            if (id === A.sid && A.site) showList(false);
            else openSite(id);
          }
        },
        th,
        h('span', { class: 'tx' }, h('b', {}, n), sub, more)
      ),
      id === 'sample' || isView(id)
        ? h(
            'button',
            {
              class: 'icon dots',
              'aria-label': isView(id) ? '閉じる' : '見本を消す',
              title: isView(id) ? '閉じる' : '見本を消す',
              onclick: () => dropSite(id)
            },
            ic(isView(id) ? 'x' : 'trash')
          )
        : h('button', { class: 'icon dots', 'aria-label': `${n} の設定`, onclick: () => siteSet(id) }, ic('dots'))
    );
  if (Photo.has(id))
    Photo.list(id).then(L => {
      const q = L.at(-1);
      if (!q || !el.isConnected) return;
      const u = URL.createObjectURL(q.th);
      pic = h('img', { class: 'pic', src: u, alt: '' });
      pic.onload = () => URL.revokeObjectURL(u);
      th.append(pic);
    });
  el.fill = async () => {
    const r = await recOf(id);
    put(r, r.m || [0, r.adj.length]);
    put(r, await meetOf(id, r.adj));
  };
  const r = LS.rec.get(id);
  if (r && r.v === recKey(id)) put(r, r.m || [0, r.adj.length]);
  return el;
};
/** 一覧に出す小さい図と数字。作ったものは、この端末にとっておく */
const recKey = id => {
  const o = A.sites.get(id) || {};
  return ['3', o.geom?.length || 0, o.target || '', (o.adj || []).join(), (o.T || []).map(n => n.toFixed(2)).join(), !!o.rough].join('|');
};
const recOf = async id => {
  const v = recKey(id);
  let r = LS.rec.get(id);
  if (r?.v === v) return r;
  r = await Store.kv.get('rec/' + id).catch(() => null);
  if (r?.v !== v) {
    const had = cache.has(id),
      s = buildSite(await rawSite(id), id);
    if (!had && id !== A.sid) cache.delete(id);
    r = siteRec(s, v);
    Store.kv.set('rec/' + id, r).catch(() => {});
    await new Promise(z => setTimeout(z));
  }
  LS.rec.set(id, r);
  return r;
};
const siteRec = (s, v) => {
  const t = Site.target(s),
    b = t.bb,
    C = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2],
    W = Math.max(17, Math.min(110, Math.max((b[2] - b[0]) / 1.5, b[3] - b[1]) * 0.95)),
    P = L =>
      L.map(l =>
        [l.ring, ...l.holes].map(r => 'M' + r.map(p => `${(p[0] - C[0]).toFixed(1)} ${(C[1] - p[1]).toFixed(1)}`).join('L') + 'Z').join('')
      ).join(''),
    near = s.list.filter(l => l.bb[0] < C[0] + W * 1.6 && l.bb[2] > C[0] - W * 1.6 && l.bb[1] < C[1] + W * 1.1 && l.bb[3] > C[1] - W * 1.1),
    adj = new Set(s.adj);
  return {
    v,
    W: +W.toFixed(1),
    city: s.city,
    area: t.area,
    adj: s.adj.slice(),
    nm: Object.fromEntries(s.adj.map(i => [i, s.by.get(i)?.n || ''])),
    pos: s.fit === 'none' ? 'none' : s.rough ? 'rough' : '',
    ll: Site.ll(s, Site.center(t))?.map(v => +v.toFixed(6)) || null,
    t: P([t]),
    a: P(near.filter(l => adj.has(l.i))),
    r: P(near.filter(l => l.k !== 'lot' && !adj.has(l.i))),
    o: P(near.filter(l => l !== t && !adj.has(l.i)))
  };
};
/** 立会の [済, 必要な数] */
const meetOf = async (id, adj) => {
  const m = id === A.sid && A.ready ? A.data : await Store.list(`sites/${id}/lots`);
  let done = 0,
    na = 0;
  for (const i of adj) {
    const t = m.get(i)?.tachi;
    if (t === 'done') done++;
    else if (t === 'na') na++;
  }
  const r = [done, adj.length - na],
    c = LS.rec.get(id);
  if (c) c.m = r;
  return r;
};
/** 現場名と年を変える */
const siteSet = id => {
  const d = A.sites.get(id) || {},
    y0 = yearOf(id),
    now = new Date().getFullYear(),
    hi = Math.max(now + 1, y0),
    lo = Math.min(now - 10, y0),
    nm = h('input', { id: 'st-n', value: d.name || '', placeholder: titleOf(id), autocomplete: 'off', maxlength: 60 }),
    yr = h(
      'select',
      { id: 'st-y' },
      Array.from({ length: hi - lo + 1 }, (_, i) => hi - i).map(y => h('option', { value: y, selected: y === y0 }, y + '年'))
    );
  const save = async () => {
    $('#dlg').close();
    await saveOf(id, { name: nm.value.trim() || null, year: +yr.value });
    siteTabs();
    toast(+yr.value !== y0 ? `${yr.value}年に移した` : '保存した');
  };
  nm.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) save();
  });
  dlg('現場の設定', [
    h('label', { class: 'f' }, '現場名（空なら地番のまま）', nm),
    h('label', { class: 'f' }, 'どの年に入れる？', yr),
    h('div', { class: 'row' }, h('button', { class: 'btn go', onclick: save }, '保存')),
    h(
      'div',
      { class: 'row', style: 'border-top:1px solid var(--line);padding-top:15px' },
      h(
        'button',
        {
          class: 'btn sm',
          onclick: e =>
            run(e.currentTarget, async () => {
              if (await keepCopy(`現場ファイル_${W.fname(nameOf(id))}.json`, [id])) drawBak();
            })
        },
        'この現場の控えを取る'
      ),
      BUILT.some(b => b[0] === id) ? null : h('button', { class: 'btn sm', onclick: () => delSite(id) }, ic('trash'), 'この現場を消す')
    )
  ]);
};
/* ----- 控え（この端末にしか無いときだけ気にする） ----- */
const bakMark = ids => {
  for (const i of ids) Store.kv.set('bak/' + i, Date.now() + 1500).catch(() => {});
};
/** 現場ファイルに書き出して、控えを取った時刻をおぼえる */
const keepCopy = async (name, ids) => {
  const ok = await saveFile(name, await exportSites(ids));
  if (ok) bakMark(ids);
  return ok;
};
{
  const last = new Map();
  Store.onSave = path => {
    const i = /^sites\/([^/]+)/.exec(path)?.[1];
    if (!i || Store.mode !== 'local' || Date.now() - (last.get(i) || 0) < 1000) return;
    last.set(i, Date.now());
    Store.kv.set('mod/' + i, Date.now()).catch(() => {});
  };
}
/** 控えがまだ、または控えのあとに変わった現場 */
const bakNeed = async () => {
  const [b, m] = await Promise.all(['bak/', 'mod/'].map(p => Store.kv.list(p))),
    ids = siteIds().filter(i => i !== 'sample' && !isView(i));
  return { need: ids.filter(i => !b.has(i) || (m.get(i) || 0) > b.get(i)), all: ids, last: Math.max(0, ...ids.map(i => b.get(i) || 0)) };
};
const drawBak = async () => {
  const e = $('#bak');
  if (!e || Store.mode !== 'local') return;
  const { need, all, last } = await bakNeed();
  if (!e.isConnected) return;
  e.hidden = !all.length;
  const md = t => {
    const d = new Date(t);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  };
  e.replaceChildren(
    ...(need.length
      ? [
          h('span', {}, h('b', {}, `控えがまだの現場 ${need.length}か所`), last ? `　最後に取ったのは ${md(last)}` : ''),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: b =>
                run(b.currentTarget, async () => {
                  if (await keepCopy(`現場ファイル_${isoDay().slice(5).replace('-', '')}_${need.length}か所.json`, need)) drawBak();
                })
            },
            'まとめて控えを取る'
          )
        ]
      : [h('span', { style: 'color:var(--soft)' }, `控えは全部取ってある（最後 ${md(last)}）`)])
  );
};
/** 開いたときに、しばらく控えを取っていなければ1日1回だけ知らせる */
setTimeout(async () => {
  if (Store.mode !== 'local') return;
  const day = isoDay();
  if (Store.pref('bakAsk') === day) return;
  const { need, last } = await bakNeed().catch(() => ({ need: [] }));
  if (!need.length) return;
  const old = last || Math.min(...need.map(i => +new Date(madeOf(i)) || Date.now()));
  if (Date.now() - old < 7 * 864e5) return;
  Store.pref('bakAsk', day);
  toast(`控えがまだの現場が${need.length}か所ある。左上の「年」から取っておくと安心`, 6000);
}, 9000);
/* ----- これからの立会（全部の現場） ----- */
const drawNext = async () => {
  const e = $('#next');
  if (!e) return;
  const day = isoDay(),
    G2 = new Map();
  for (const i of siteIds()) {
    const m = i === A.sid && A.ready ? A.data : await Store.list(`sites/${i}/lots`).catch(() => new Map());
    let r = null;
    for (const [k, d] of m) {
      if (!d.date || d.date < day || ['done', 'na'].includes(d.tachi)) continue;
      r ||= await recOf(i).catch(() => null);
      if (!r?.nm?.[k]) continue;
      const key = [d.date, d.time || '99', i].join('|');
      if (!G2.has(key)) G2.set(key, { i, d, n: [], o: new Set() });
      const g = G2.get(key);
      g.n.push(r.nm[k]);
      if (d.owner) g.o.add(d.owner);
    }
  }
  if (!e.isConnected) return;
  const L = [...G2].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(q => q[1]);
  if (!L.length) return e.replaceChildren();
  const all = siteIds();
  e.replaceChildren(
    h(
      'div',
      { class: 'ov' },
      h(
        'header',
        {},
        h('b', {}, `これからの立会 ${L.length}件`),
        h('button', { class: 'btn sm', onclick: b => run(b.currentTarget, meetOut('pdf', all)) }, '日程表'),
        h('button', { class: 'btn sm', onclick: b => run(b.currentTarget, meetOut('ics', all)) }, 'カレンダーへ')
      ),
      ...L.slice(0, 6).map(g =>
        h(
          'button',
          {
            class: 'nx',
            onclick: async () => {
              if (g.i !== A.sid) await openSite(g.i);
              showList(false);
              tab('meet');
            }
          },
          h('b', {}, dayS(g.d.date) + (g.d.time ? ' ' + g.d.time : '')),
          h('span', {}, nameOf(g.i)),
          h('small', {}, g.n.sort(G.ncmp).join('・') + (g.o.size ? '　' + [...g.o].join('、') : ''))
        )
      ),
      L.length > 6 ? h('p', { class: 'note' }, `ほか ${L.length - 6}件`) : ''
    )
  );
};
$('#year').onclick = () => showList(!A.listing);
addEventListener('keydown', e => {
  if (e.key === 'Escape' && A.listing && !$('#dlg').open && A.site) showList(false);
});
