/* まとめて入れる： 登記情報のPDF・Excel・貼りつけた表を読んで、確かめてから筆に書き込む */
const BK = {
  list: [],
  ng: [],
  F: [
    ['chi', 'chimoku', '地目'],
    ['toki', 'toki', '登記地積（㎡）'],
    ['owner', 'owner', '所有者'],
    ['addr', 'addr', '所有者の住所'],
    ['jis', 'jis', '実測（㎡）'],
    ['memo', 'memo', 'メモ']
  ]
};
/** 読んだ1件に当てはまる筆。町名が分かるときは、町名も見る */
const bulkHit = (s, r) => {
  const N = Fill.num(r.num),
    T = Fill.town(r.town || '').replace(/^\d+$/, ''),
    key = l => Fill.town(l.o + G.z2h(l.c)),
    rank = { t: 0, a: 1, o: 2 },
    L = s.list.filter(l => l.k === 'lot' && Fill.num(l.n) === N).sort((a, b) => rank[Site.role(s, a)] - rank[Site.role(s, b)]),
    ok = L.filter(l => {
      const k = key(l);
      return !T || !k || T.includes(k) || k.includes(T);
    });
  return { L, ok, near: ok.length ? ok.filter(l => key(l) === key(ok[0])) : [] };
};
const bulkFile = async f => {
  if (/^(image|video|audio)\//.test(f.type) || /\.(jpe?g|png|heic|tiff?|zip|docx?)$/i.test(f.name))
    throw new Error('この種類のファイルは読めない。PDF・Excel（.xlsx）・CSVを入れて');
  const u = new Uint8Array(await f.arrayBuffer()),
    m = String.fromCharCode(...u.subarray(0, 5));
  if (m.startsWith('%PDF')) return Fill.pdf(u);
  if (m.startsWith('PK')) return Fill.xlsx(u);
  if (/\.xls$/i.test(f.name)) throw new Error('古い形のExcel（.xls）は読めない。.xlsx で保存し直して');
  const t = R.decode(u);
  return Fill.isTouki(t) ? Fill.text(t) : Fill.table(R.csvRows(t));
};
/** 同じ地番が何度も出てきたら1つにまとめる（あとから入れたほうを使う。空の欄では消さない） */
const bulkAdd = (rs, from) => {
  for (const r of rs) {
    const k = Fill.num(r.num) + '|' + Fill.town(r.town || ''),
      o = BK.list.find(q => Fill.num(q.num) + '|' + Fill.town(q.town || '') === k && r.num),
      v = Object.fromEntries(Object.entries({ ...r, from }).filter(([, x]) => x !== '' && x !== undefined));
    if (o) {
      const w = [...new Set([...(o.warn || []), ...(r.warn || [])])];
      Object.assign(o, v, { warn: w, on: undefined, to: undefined });
    } else BK.list.push({ chi: '', toki: '', owner: '', addr: '', jis: '', memo: '', ...v });
  }
};
/** 今の内容と、ちがう所があるか */
const bulkSame = (k, a, b) => (k === 'toki' || k === 'jis' ? toN(a) === toN(b) : String(a) === String(b || '')),
  bulkDiff = (r, d) =>
    BK.F.some(([k, f]) => r[k] && !bulkSame(k, r[k], d[f])) ||
    (r.tachi !== undefined && (r.tachi !== (d.tachi || '') || (!!r.date && (r.date !== d.date || (r.time || '') !== (d.time || '')))));
const bulkDlg = async files => {
  const s = A.site;
  if (!s) return;
  if (!A.ready) return toast('保存してある内容を確認中。少し待って');
  BK.list = [];
  BK.ng = [];
  const out = h('div', { style: 'display:grid;gap:13px' }),
    st = h('p', { class: 'note', role: 'status' }),
    tx = h('textarea', {
      id: 'bk-t',
      rows: 4,
      placeholder: '例：Excelで「地番・地目・地積・所有者・住所」の列を選んでコピー → ここに貼りつけ',
      'aria-label': '貼りつける所',
      oninput: () => {
        go.hidden = !tx.value.trim();
      }
    }),
    go = h(
      'button',
      {
        class: 'btn',
        hidden: true,
        onclick: () => {
          try {
            const t = tx.value;
            bulkAdd(Fill.isTouki(t) ? Fill.text(t) : Fill.table(R.csvRows(t)), '貼りつけた文');
            tx.value = '';
            go.hidden = true;
          } catch (e) {
            BK.ng.push(e.message);
          }
          draw();
        }
      },
      '貼りつけた文を読み取る'
    );
  const load = async fs => {
    let n = 0;
    for (const f of fs) {
      st.textContent = `読み取り中 ${++n} / ${fs.length}　${f.name}`;
      await new Promise(r => setTimeout(r));
      try {
        bulkAdd(await bulkFile(f), f.name);
      } catch (e) {
        console.warn(e);
        BK.ng.push(`${f.name}：${e?.name === 'PasswordException' ? 'パスワードのかかったPDFは読めない' : e.message}`);
      }
    }
    st.textContent = '';
    draw();
  };
  const draw = () => {
    for (const r of BK.list)
      if (r.on === undefined) {
        const q = bulkHit(s, r);
        r.hit = q;
        r.to = q.near.map(l => l.i);
        r.on = !!q.near.length;
        r.same = r.to.length > 0 && !r.to.some(i => bulkDiff(r, D(i)));
      }
    const same = BK.list.filter(r => r.same),
      M = BK.list.filter(r => !r.same && (r.to.length || r.hit.L.length)),
      X = BK.list.filter(r => !r.to.length && !r.hit.L.length),
      n = () => M.filter(r => r.on && r.to.length).length,
      goB = h('button', { id: 'bk-go', class: 'btn go', onclick: () => write(M.filter(r => r.on && r.to.length)) }),
      cnt = () => {
        goB.textContent = `${n()}筆に書き込む`;
        goB.disabled = !n();
      };
    cnt();
    out.replaceChildren(
      ...[
        BK.ng.length
          ? h(
              'div',
              { class: 'note', style: 'border-left:4px solid var(--or);padding-left:11px' },
              BK.ng.map(t => h('p', {}, t))
            )
          : null,
        BK.list.length ? h('h3', {}, M.length ? `読み取った内容（${M.length}件）` : '新しく書き込むものはない') : null,
        M.length
          ? h(
              'p',
              { class: 'note' },
              h('b', {}, '読みまちがいがないか、元の書類と見くらべてから書き込んで。'),
              'ここで直してもいい。空の欄は書き込まない。'
            )
          : null,
        ...M.map(r => bulkCard(s, r, cnt)),
        X.length ? h('p', { class: 'note' }, h('b', {}, 'この現場にない地番　'), X.map(r => r.num || '（地番が読めない）').join('、')) : null,
        same.length ? h('p', { class: 'note' }, `もう入っている内容と同じ・空の筆　${same.length}件（書き込まない）`) : null,
        M.length ? h('div', { class: 'row bkgo' }, goB) : null
      ].filter(Boolean)
    );
  };
  const write = L => {
    const undo = [],
      fields = r => Object.fromEntries(BK.F.filter(([k]) => r[k]).map(([k, f]) => [f, r[k]]));
    for (const r of L)
      for (const i of r.to) {
        const p = fields(r),
          o = D(i);
        if (r.tachi !== undefined) Object.assign(p, { tachi: r.tachi }, r.date ? { date: r.date, time: r.time || '' } : {});
        undo.push([i, Object.fromEntries(Object.keys(p).map(k => [k, o[k] || '']))]);
        edit(i, p, true);
      }
    render();
    const done = h(
      'div',
      { style: 'display:grid;gap:14px' },
      h('p', { style: 'font-size:18px;font-weight:700' }, `${L.length}筆に書き込んだ`),
      h('p', { class: 'note' }, L.map(r => r.num).join('、')),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn go', onclick: () => $('#dlg').close() }, 'とじる'),
        h(
          'button',
          {
            class: 'btn',
            onclick: () => {
              for (const [i, p] of undo.reverse()) edit(i, p, true);
              render();
              $('#dlg').close();
              toast('書き込む前に戻した');
            }
          },
          '書き込む前に戻す'
        )
      )
    );
    dlg('まとめて入れる', [done]);
  };
  dlg('まとめて入れる', [
    h('p', {}, '登記情報のPDFやExcelから、地目・地積・所有者・住所を読み取って、地番の合う筆に入れる。'),
    fileZone(
      'bk-f',
      '.pdf,.xlsx,.csv,.txt',
      'PDF・Excelを選ぶ',
      '登記情報提供サービスのPDFは、何通まとめて選んでもOK。このアプリで出したExcelに書き込んで戻してもいい。読むのはこの端末の中だけで、どこにも送らない',
      load
    ),
    h(
      'details',
      {},
      h('summary', {}, '表をコピーして貼りつける'),
      h('div', { style: 'display:grid;gap:9px;padding-top:9px' }, tx, h('div', { class: 'row' }, go))
    ),
    st,
    out
  ]);
  if (files?.length) load(files);
};
const bulkCard = (s, r, cnt) => {
  const L = r.to.map(i => s.by.get(i)),
    l = L[0],
    d = l ? D(l.i) : {},
    off = !l,
    other = r.hit.L.filter(q => !r.to.includes(q.i)),
    ck = h('input', {
      type: 'checkbox',
      checked: r.on,
      'aria-label': `${r.num} を書き込む`,
      onchange: e => {
        r.on = e.target.checked;
        box.classList.toggle('off', !r.on);
        cnt();
      }
    }),
    chg = [],
    note = h('p', { class: 'note' });
  const was = () => {
    chg.length = 0;
    for (const [k, f, n] of BK.F) if (r[k] && d[f] && !bulkSame(k, r[k], d[f])) chg.push(`${n} ${d[f]}`);
    note.replaceChildren(...(chg.length ? [h('b', {}, '今の内容を上書き　'), chg.join('／')] : []));
    note.hidden = !chg.length;
  };
  const inp = (k, n, wide) =>
    h(
      'label',
      { class: 'f', style: wide ? 'grid-column:1/-1' : null },
      n,
      k === 'chi'
        ? h(
            'select',
            {
              onchange: e => {
                r.chi = e.target.value;
                was();
              }
            },
            h('option', { value: '' }, '—'),
            ...(r.chi && !CHI.includes(r.chi) ? [r.chi] : []).concat(CHI).map(c => h('option', { value: c, selected: c === r.chi }, c))
          )
        : h('input', {
            value: r[k],
            autocomplete: 'off',
            inputmode: k === 'toki' || k === 'jis' ? 'decimal' : null,
            oninput: e => {
              r[k] = e.target.value.trim();
              was();
            }
          })
    );
  const box = h(
    'div',
    { class: 'ov bk' + (r.on ? '' : ' off') },
    h(
      'header',
      {},
      h('label', { class: 'chk', style: 'flex:1' }, ck, h('b', { style: 'font-size:18px' }, l ? l.n : r.num), l ? roleP(Site.role(s, l)) : null),
      l && toN(r.toki) !== null ? h('span', { class: 'note' }, `図面 ${G.m2(l.area)}㎡`) : null
    ),
    (r.warn || []).length ? h('p', { class: 'note', style: 'color:var(--or);font-weight:700' }, r.warn.join('。') + '。') : null,
    off || other.length
      ? h(
          'label',
          { class: 'f' },
          off ? '町名がちがうみたい。入れるなら筆を選んで' : '同じ地番がほかにもある',
          h(
            'select',
            {
              onchange: e => {
                r.to = e.target.value ? e.target.value.split(' ') : [];
                r.on = !!r.to.length;
                box.replaceWith(bulkCard(s, r, cnt));
                cnt();
              }
            },
            h('option', { value: '', selected: off }, '入れない'),
            ...(l ? [h('option', { value: r.to.join(' '), selected: true }, `${l.o + G.z2h(l.c) || s.town} ${l.n}`)] : []),
            ...other.map(q => h('option', { value: q.i }, `${q.o + G.z2h(q.c) || s.town} ${q.n}${q.s ? '（図面 ' + q.s + '）' : ''}`))
          )
        )
      : null,
    h(
      'div',
      { class: 'grid2' },
      inp('chi', '地目'),
      inp('toki', '登記地積（㎡）'),
      inp('owner', '所有者', true),
      inp('addr', '所有者の住所', true),
      r.jis ? inp('jis', '実測（㎡）') : null,
      r.memo ? inp('memo', 'メモ', true) : null
    ),
    r.tachi !== undefined
      ? h('p', { class: 'note' }, `立会 ${TS.find(t => t[0] === r.tachi)?.[1] || ''}　${[r.date, r.time].filter(Boolean).join(' ')}`)
      : null,
    note,
    r.raw ? h('details', {}, h('summary', {}, '読み取った元の文を見る'), h('pre', { class: 'raw' }, r.raw)) : null,
    h('p', { class: 'note' }, r.from || '')
  );
  was();
  return box;
};
