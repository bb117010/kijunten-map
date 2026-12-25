/* 地目・地積・所有者・住所を、まとめて読み取る： 登記情報のPDF・Excel・CSV・貼りつけた表。
   読み取るだけで、書き込みは画面（fillui.js）で確かめてから */
const Fill = {};
(() => {
  const CH =
      '宅地 田 畑 山林 原野 雑種地 公衆用道路 用悪水路 水道用地 ため池 池沼 堤 井溝 保安林 公園 墓地 境内地 学校用地 鉄道用地 牧場 運河用地 鉱泉地 塩田'.split(
        ' '
      ),
    RX_CH = new RegExp(
      '^(' +
        CH.slice()
          .sort((a, b) => b.length - a.length)
          .join('|') +
        ')'
    );
  const nz = s =>
      String(s ?? '')
        .replace(/[①-⑳]/g, '')
        .normalize('NFKC')
        .replace(/[\u2500-\u257F|￤¦]/g, ' ')
        .replace(/[‐‑‒–—―−]/g, '-')
        .replace(/\s+/g, ' ')
        .trim(),
    sq = s => nz(s).replace(/\s/g, '');
  const KD = { 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 },
    kan = s =>
      s.replace(/[一二三四五六七八九十]+(?=丁目)/g, m => {
        const [a, b] = m.includes('十') ? m.split('十') : [null, m];
        return a === null ? (KD[b] ?? b) : (a ? KD[a] : 1) * 10 + (b ? KD[b] : 0);
      });
  /** 地番の書き方をそろえる： 12番3・１２－３・12の3 → 12-3 */
  Fill.num = s => {
    const m = /(\d+)(?:番地?)?(?:[-の](\d+))?(?:[-の](\d+))?(?:[-の](\d+))?/.exec(sq(s).replace(/番地?の?(?=\d)/, '-'));
    return m
      ? m
          .slice(1)
          .filter(v => v !== undefined)
          .join('-')
      : '';
  };
  /** 町名の書き方をそろえる： 大字・字・丁目の数字 */
  Fill.town = s => kan(sq(s)).replace(/大字|字/g, '');
  const area = s => {
    const m = /^(\d[\d,]*)\s*[.:・]?\s*(\d{1,2})?(?![\d年月日番号])/.exec(s);
    if (!m) return '';
    return m[1].replace(/,/g, '') + (m[2] ? '.' + m[2].padEnd(2, '0') : '');
  };
  /** 名前の字の間の空きをつめる。「田 中 太 郎」→「田中太郎」 */
  const name = s => {
    const t = nz(s);
    return /(^|\s)\S(\s\S)+(\s|$)/.test(t) || !/\s/.test(t) ? t.replace(/\s/g, '') : t.replace(/\s+/g, ' ');
  };

  /* ================= 表（Excel・CSV・貼りつけ） ================= */
  const COL = [
      ['num', /地番/],
      ['chi', /地目/],
      ['toki', /登記地積|公簿|^地積/],
      ['addr', /住所/],
      ['owner', /所有者|氏名|名義人|権利者/],
      ['mo', /持分/],
      ['jis', /^実測(?!.*差)/],
      ['memo', /メモ|備考/],
      ['date', /立会日/],
      ['tachi', /^立会$/]
    ],
    TA = { まだ: '', 依頼中: 'req', 日程決定: 'set', 済: 'done', 不要: 'na' };
  /** 立会日の列： 2027-01-08 10:00 ・ 2027/1/8 ・ Excelの日付の数字 */
  const when = v => {
    const t = nz(v);
    if (/^\d{5}(\.\d+)?$/.test(t)) {
      const d = new Date(Math.round((+t - 25569) * 1440) * 60000).toISOString();
      return { date: d.slice(0, 10), time: +t % 1 ? d.slice(11, 16) : '' };
    }
    const m = /(\d{4})\s*[-\/.年]\s*(\d{1,2})\s*[-\/.月]\s*(\d{1,2})/.exec(t),
      c = /(\d{1,2})\s*[:時]\s*(\d{1,2})?/.exec(t.slice(m ? m.index + m[0].length : 0));
    return m
      ? {
          date: `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`,
          time: c ? `${c[1].padStart(2, '0')}:${(c[2] || '0').padStart(2, '0')}` : ''
        }
      : {};
  };
  Fill.table = rows => {
    const R = rows.map(r => r.map(c => nz(c))).filter(r => r.some(Boolean)),
      hi = R.slice(0, 12).findIndex(r => r.some(c => /地番/.test(c)) && r.filter(Boolean).length > 1),
      C = {};
    let B = R;
    if (hi >= 0) {
      B = R.slice(hi + 1);
      for (const [k, x] of COL) {
        const i = R[hi].findIndex((c, j) => x.test(c.replace(/\s/g, '')) && !Object.values(C).includes(j) && !(k === 'owner' && /住所/.test(c)));
        if (i >= 0) C[k] = i;
      }
      if (C.toki === undefined) {
        const i = R[hi].findIndex(c => /面積/.test(c));
        if (i >= 0 && !R[hi].some(c => /坪/.test(c))) C.toki = i;
      }
    } else {
      // 見出しがないときは、中身で決める
      const n = Math.max(...R.map(r => r.length)),
        best = f => {
          let k = -1,
            v = 0.5;
          for (let j = 0; j < n; j++) {
            if (Object.values(C).includes(j)) continue;
            const c = R.map(r => r[j] || '').filter(Boolean),
              p = c.length ? c.filter(f).length / c.length : 0;
            if (p > v) {
              v = p;
              k = j;
            }
          }
          return k;
        },
        set = (k, f) => {
          const i = best(f);
          if (i >= 0) C[k] = i;
        };
      set('chi', c => CH.includes(c.replace(/\s/g, '')));
      set('addr', c => /[都道府県市区町村郡]/.test(c) && /\d|丁目|番/.test(c) && c.length > 6);
      set('num', c => /^\D{0,16}\d+(番地?)?([-の]?\d+)*$/.test(c.replace(/\s/g, '')));
      set('toki', c => /^[\d,]+(\.\d+)?$/.test(c));
      set('owner', c => !/\d/.test(c));
    }
    if (C.num === undefined) throw new Error('地番の列が見つからない。1行目に「地番」「地目」「所有者」などの見出しを付けて');
    const g = (r, k) => (C[k] === undefined ? '' : r[C[k]] || ''),
      out = [];
    for (const r of B) {
      const num = Fill.num(g(r, 'num'));
      if (!num) continue;
      const own = g(r, 'owner'),
        mo = g(r, 'mo');
      out.push({
        num,
        town: g(r, 'num').replace(/\s*\d+(番地?)?([-の]?\d+)*\s*$/, ''),
        chi: CH.includes(sq(g(r, 'chi'))) ? sq(g(r, 'chi')) : g(r, 'chi'),
        toki: g(r, 'toki').replace(/[,㎡\s]|m2/g, ''),
        owner: own && mo ? `${own}（${mo}）` : own,
        addr: g(r, 'addr'),
        jis: g(r, 'jis').replace(/[,㎡\s]|m2/g, ''),
        memo: g(r, 'memo'),
        ...(TA[g(r, 'tachi')] !== undefined ? { tachi: TA[g(r, 'tachi')], ...when(g(r, 'date')) } : {})
      });
    }
    if (!out.length) throw new Error('地番のある行が見つからない');
    return out;
  };
  Fill.xlsx = u8 => {
    const z = fflate.unzipSync(u8),
      T = n => (z[n] ? new DOMParser().parseFromString(new TextDecoder().decode(z[n]), 'application/xml') : null),
      txt = e =>
        [...e.getElementsByTagName('t')]
          .filter(t => t.parentNode.localName !== 'rPh')
          .map(t => t.textContent)
          .join(''),
      ss = [...(T('xl/sharedStrings.xml')?.getElementsByTagName('si') || [])].map(txt),
      names = Object.keys(z)
        .filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
        .sort((a, b) => +a.match(/\d+/) - +b.match(/\d+/));
    if (!names.length) throw new Error('Excel（.xlsx）として読めない');
    for (const n of names) {
      const rows = [...T(n).getElementsByTagName('row')].map(r => {
        const o = [];
        let k = 0;
        for (const c of r.getElementsByTagName('c')) {
          const ref = /^[A-Z]+/.exec(c.getAttribute('r') || '');
          if (ref) k = [...ref[0]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
          const t = c.getAttribute('t'),
            v = c.getElementsByTagName('v')[0]?.textContent;
          o[k++] = t === 's' ? (ss[+v] ?? '') : t === 'inlineStr' ? txt(c) : (v ?? '');
        }
        return Array.from(o, v => v ?? '');
      });
      try {
        return Fill.table(rows);
      } catch (e) {
        if (n === names[names.length - 1]) throw e;
      }
    }
  };

  /* ================= 登記情報のPDF ================= */
  let lib = null;
  const load = () =>
    (lib ||= (async () => {
      await new Promise((ok, ng) => {
        const e = document.createElement('script');
        e.src = 'lib/pdfread.min.js';
        e.onload = ok;
        e.onerror = () => ng(new Error('PDFを読む部品を読み込めない'));
        document.head.append(e);
      });
      const L = window.pdfjsLib || window['pdfjs-dist/build/pdf'];
      L.GlobalWorkerOptions.workerSrc = 'lib/pdfread.worker.min.js';
      const cm = await (await fetch('lib/cmaps-jp.json')).json();
      L.CM = class {
        async fetch({ name: n }) {
          if (!cm[n]) throw new Error('cmap ' + n);
          return { cMapData: Uint8Array.from(atob(cm[n]), c => c.charCodeAt(0)), compressionType: 1 };
        }
      };
      return L;
    })().catch(e => {
      lib = null;
      throw e;
    }));
  /** PDF → ページごとの行。行=[{x, c}…] 1文字ずつの位置つき */
  Fill.pdfLines = async u8 => {
    const L = await load(),
      doc = await L.getDocument({
        data: u8,
        isEvalSupported: false,
        useWorkerFetch: false,
        CMapReaderFactory: L.CM,
        disableFontFace: true,
        useSystemFonts: false
      }).promise,
      out = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const pg = await doc.getPage(p),
        t = await pg.getTextContent({ disableCombineTextItems: true }),
        it = [];
      for (const i of t.items) {
        if (!i.str) continue;
        const h = Math.hypot(i.transform[2], i.transform[3]) || 8,
          ch = [...i.str],
          w = (i.width || h * ch.length) / ch.length;
        ch.forEach((c, k) => it.push({ c, x: i.transform[4] + w * k, w, y: i.transform[5], h }));
      }
      it.sort((a, b) => b.y - a.y || a.x - b.x);
      const G1 = [];
      for (const c of it) {
        const g = G1.at(-1);
        if (g && Math.abs(g.y - c.y) < Math.max(2, c.h * 0.45)) g.c.push(c);
        else G1.push({ y: c.y, c: [c] });
      }
      out.push({ w: pg.view[2] - pg.view[0], lines: G1.map(g => g.c.sort((a, b) => a.x - b.x)) });
    }
    doc.destroy();
    return out;
  };
  const BOX = /[\u2500-\u257F|￤¦]/,
    VB = /[│┃|￤¦┆┇┊┋╎╏]/,
    cells = cs => {
      const o = [[]];
      for (const c of cs)
        if (VB.test(c.c)) o.push([]);
        else o.at(-1).push(c);
      if (o.length > 1 && VB.test(cs.find(c => /\S/.test(c.c))?.c || '')) o.shift();
      if (o.length > 1 && !o.at(-1).some(c => /\S/.test(c.c))) o.pop();
      return o;
    },
    str = cs => {
      let s = '',
        p = null;
      for (const c of cs) {
        if (BOX.test(c.c) || /\s/.test(c.c)) {
          if (s && !s.endsWith(' ')) s += ' ';
          p = null;
          continue;
        }
        if (p && c.x - p.x - p.w > p.w * 0.55 && !s.endsWith(' ')) s += ' ';
        s += c.c;
        p = c;
      }
      return nz(s);
    };
  const STOP =
    /^(原因|順位\d|平成|昭和|大正|明治|令和|代位|会社法人等番号|受託者|信託|移記|目的|特約|国内(における|の)?連絡先|検索用|法人識別|管理者|持分以外|登記識別|\d+番の?登記)/;
  /** 「所有者 住所 … 氏名」「共有者 住所 持分 氏名 …」の行を、人ごとに分ける */
  const people = lines => {
    const L = [];
    let on = false;
    for (const l of lines) {
      const s = nz(l),
        k = s.replace(/\s/g, ''),
        m = /^(所\s*有\s*者|共\s*有\s*者)\s*/.exec(s);
      if (m) {
        on = true;
        const r = s.slice(m[0].length).trim();
        if (r) L.push(r);
        continue;
      }
      if (!on) continue;
      if (STOP.test(k)) {
        if (/^会社法人等番号/.test(k)) continue;
        on = false;
        continue;
      }
      if (k) L.push(s);
    }
    const P = [];
    let ad = [],
      mo = '';
    const isM = s => /^(持分)?\d+分の\d+$|^(持分)?[一二三四五六七八九十百千万億]+分の[一二三四五六七八九十百千万億]+$/.test(s.replace(/\s/g, '')),
      adr = s => /\d|番|号|丁目|[都道府県市区郡町村]/.test(s);
    if (L.some(isM)) {
      for (const s of L) {
        if (isM(s)) {
          mo = s.replace(/\s/g, '').replace(/^持分/, '');
          continue;
        }
        if (mo) {
          P.push({ addr: ad.join('').replace(/\s/g, '') || P.at(-1)?.addr || '', mo, name: name(s) });
          ad = [];
          mo = '';
        } else ad.push(s);
      }
      if (P.length && ad.length) P.rest = ad.join('');
      return P;
    }
    if (L.length === 1) {
      const m = /^(.*(?:\d|号|番地|番|丁目)\S*)\s+(\D.*)$/.exec(L[0]);
      return m ? [{ addr: m[1].replace(/\s/g, ''), mo: '', name: name(m[2]) }] : [{ addr: '', mo: '', name: name(L[0]) }];
    }
    for (const s of L) {
      if (!adr(s) && ad.length) {
        P.push({ addr: ad.join('').replace(/\s/g, ''), mo: '', name: name(s) });
        ad = [];
      } else ad.push(s);
    }
    if (!P.length && L.length) P.push({ addr: L.slice(0, -1).join('').replace(/\s/g, ''), mo: '', name: name(L.at(-1)) });
    return P;
  };
  const LAB =
      /^(所有権の?登記名義人|登記名義人|所有者(?!の)|共有者(?!の)|所有者の|共有者の|及び|又は|の|住\s*所|事\s*務\s*所|氏\s*名|名\s*称|持\s*分(?!\s*\d)|[・:（）()、/])\s*/,
    isP = s => /^(持分)?\d+分の\d+$/.test(s.replace(/\s/g, '')),
    isA = s => /[都道府県市区郡町村]/.test(s) && /\d|番|丁目/.test(s);
  const loose = (lines, place) => {
    const P = [];
    let ad = [],
      mo = '',
      nm = '';
    const put = () => {
      if (nm) P.push({ addr: ad.join('') || P.at(-1)?.addr || '', mo, name: name(nm) });
      ad = [];
      mo = '';
      nm = '';
    };
    for (let s of lines) {
      s = nz(s);
      const k = s.replace(/\s/g, '');
      if (
        !k ||
        /現在の情報|所有者事項|所有権に関する事項|順位番号|^所在|^地番|^番号|^土地$|^\d+\/\d+$|^(平成|令和|昭和|大正|明治|\d{4}[\/年])|受付|原因|登記の目的|以下余白|^余白$/.test(
          k
        ) ||
        (place && Fill.town(k).replace(/\D/g, '') === place.replace(/\D/g, '') && /^\D*[\d番の-]+$/.test(k.replace(/^.*丁目/, '')) && !/号$/.test(k))
      )
        continue;
      for (let i = 0, b = ''; i < 8 && b !== s; i++) {
        b = s;
        s = s.replace(LAB, '');
      }
      if (!s) continue;
      const m =
        /^(.*?[都道府県市区郡町村].*?\d+(?:番地?(?:の\d+)?|号|-\d+)*(?:\S*号室?|\S*室)?)\s+(\D.*?)(?:\s+((?:持分)?\s*\d+\s*分の\s*\d+))?$/.exec(s);
      if (m) {
        put();
        ad = [m[1].replace(/\s/g, '')];
        nm = m[2];
        mo = (m[3] || '').replace(/\s|持分/g, '');
        put();
        continue;
      }
      const q = /^(?:持分)?\s*(\d+\s*分の\s*\d+)\s+(\D.*)$/.exec(s);
      if (q) {
        if (nm) put();
        mo = q[1].replace(/\s/g, '');
        nm = q[2];
        put();
        continue;
      }
      if (isP(s)) {
        mo = k.replace(/[^\d分の]/g, '').replace(/^分/, '');
        if (nm) put();
        continue;
      }
      if (isA(s)) {
        if (nm) put();
        ad.push(s.replace(/\s/g, ''));
        continue;
      }
      if (ad.length || mo) {
        if (nm) put();
        nm = s;
        if (mo) put();
      }
    }
    put();
    return P;
  };
  /** 登記情報1通ぶんの行 → 地番・地目・地積・所有者 */
  Fill.touki = pages => {
    const w = pages[0].w,
      all = pages.flatMap(p => p.lines),
      S = all.map(str),
      Q = S.map(s => s.replace(/\s/g, '')),
      text = Q.join('\n'),
      o = { num: '', town: '', chi: '', toki: '', owner: '', addr: '', memo: '', warn: [], raw: S.filter(Boolean).join('\n') },
      kind = /所有者事項/.test(text.slice(0, 900)) ? 'own' : 'all';
    if (!/(全部事項|所有者事項|現在事項|表題部|権利部)/.test(text)) throw new Error('登記情報のPDFではないみたい（画像だけのPDFは読めない）');
    if (/建物の表示|家屋番号/.test(text) && !/土地の表示/.test(text)) throw new Error('建物の登記情報。土地のPDFを入れて');
    // 上の見出し「○○市…２丁目１２－３ 全部事項」から地番と町名
    for (const s of Q.slice(0, 14)) {
      const m = /^(?:.*(?:情報です。?))?(\D*?(?:\d+丁目)?\D*?)(\d+(?:番地?)?(?:[-の]?\d+)*)(?:全部事項|所有者事項|現在事項|\(?土地|$)/.exec(
        s.replace(/\(土地\)/, '')
      );
      if (m && /[都道府県市区郡町村]/.test(m[1]) && !/^(令和|平成|\d{4}[\/年])/.test(s)) {
        o.num = Fill.num(m[2]);
        o.town = Fill.town(m[1]);
        break;
      }
    }
    const at = (re, from = 0) => {
        for (let i = from; i < Q.length; i++) if (re.test(Q[i])) return i;
        return -1;
      },
      iH = at(/地番.*地目.*地積/),
      iK = at(/権利部.*甲区|^甲区|所有権に関する事項/),
      iO = at(/権利部.*乙区|^乙区|所有権以外の権利|共同担保目録|信託目録/, Math.max(iK, 0) + 1);
    const pl = at(/^所在(?!地番)/);
    if (pl >= 0 && !o.town)
      o.town = Fill.town(
        Q[pl]
          .replace(/^所在(及び地番)?/, '')
          .replace(/余白.*$/, '')
          .replace(/\d+番.*$/, '')
      );
    if (iH >= 0)
      for (let i = iH + 1; i < (iK > 0 ? iK : S.length); i++) {
        if (/^(所有者|権利部|所有権)/.test(Q[i])) break;
        let s = S[i].replace(/余\s*白/g, ' ').trim();
        const m = /^(\d+)\s*番(?:地)?\s*(?:の?\s*(\d+)(?:\s*の\s*(\d+))?)?(?=\s|$|\D)/.exec(s);
        if (m) {
          if (!o.num) o.num = m.slice(1).filter(Boolean).join('-');
          s = s.slice(m[0].length).trim();
        }
        const u = s.replace(/^((?:\S\s){0,4}\S)(?=\s|$)/, t => t.replace(/\s/g, '')),
          c = RX_CH.exec(u);
        if (c) {
          o.chi = c[1];
          s = u.slice(c[0].length).trim();
        }
        const a = area(s);
        if (a && !/^\d+\s*番/.test(s)) o.toki = a;
      }
    // 所有者
    let P = [];
    if (iK >= 0) {
      const R = all.slice(iK + 1, iO > 0 ? iO : all.length),
        T = S.slice(iK + 1, iO > 0 ? iO : S.length);
      let xR = Infinity;
      R.forEach(cs => {
        const t = cs.filter(c => !BOX.test(c.c) && /\S/.test(c.c)),
          j = t.map(c => c.c).join('');
        for (const k of ['所有者', '共有者', '原因']) {
          let i = -1;
          while ((i = j.indexOf(k, i + 1)) >= 0) if (t[i].x > w * 0.4) xR = Math.min(xR, t[i].x);
        }
      });
      if (xR === Infinity) xR = w * 0.5;
      const E = [];
      R.forEach((cs, i) => {
        const Z = cells(cs),
          four = Z.length >= 4,
          l = four ? Z.slice(0, 3).map(str).filter(Boolean).join(' ') : str(cs.filter(c => c.x < xR - 2)),
          r = four ? Z.slice(3).map(str).filter(Boolean).join(' ') : str(cs.filter(c => c.x >= xR - 2)),
          m = /^(\d+)(?=\s|$|\D)(?!\s*[年月日])/.exec(l),
          f = /^付\s*記\s*(\d+)\s*号/.exec(l);
        if (/順位番号|登記の?目的|権利者その他/.test(T[i].replace(/\s/g, ''))) return;
        if (m && !/^\d+番/.test(l)) E.push({ no: m[1], l: l.slice(m[0].length), r: [] });
        else if (f) E.push({ no: E.at(-1)?.no, f: f[1], l: l.slice(f[0].length), r: [] });
        else if (E.length) E.at(-1).l += ' ' + l;
        if (E.length && r) E.at(-1).r.push(r);
      });
      for (const e of E) {
        const p = e.l.replace(/\s/g, '').replace(/(昭和|平成|令和|大正|明治)[^年]{1,3}年.*$/, ''),
          N = people(e.r),
          full = /^(所有権保存|所有権移転|共有者全員持分全部移転|合[併体筆]による所有権登記|所有権登記|共有者全員持分)/;
        if (/仮登記|予約|請求権/.test(p)) continue;
        if (/抹消/.test(p)) {
          if (/所有権|持分/.test(p)) o.warn.push('所有権の抹消がある');
          continue;
        }
        if (full.test(p) && !/一部移転/.test(p)) {
          if (N.length) P = N;
        } else if (/(.+?)持分全部移転/.test(p)) {
          const w1 = RegExp.$1,
            left = P.filter(q => !w1.includes(q.name));
          P = [...left, ...N];
          o.warn.push('持分の移転があるので、持分は元のPDFで確認');
        } else if (/一部移転/.test(p)) {
          P = [...P, ...N];
          o.warn.push('一部移転があるので、持分は元のPDFで確認');
        } else if (/名義人.*(住所|氏名|名称|本店|表示).*(変更|更正)|(住所|氏名|名称|本店).*(変更|更正)/.test(p)) {
          const t = e.r.map(v => nz(v));
          let hit = false;
          for (let i = 0; i < t.length; i++) {
            const m = /^(?:共有者)?(.*?)(?:の)?(住\s*所|氏\s*名|名\s*称|商\s*号|本\s*店)\s+(.+)$/.exec(t[i]);
            if (!m) continue;
            let v = m[3];
            while (t[i + 1] && !STOP.test(t[i + 1].replace(/\s/g, '')) && !/(住\s*所|氏\s*名|名\s*称|商\s*号|本\s*店)\s/.test(t[i + 1])) v += t[++i];
            const who = m[1].replace(/\s|共有者/g, ''),
              q = P.length === 1 ? P[0] : P.find(z => who && who.includes(z.name));
            if (q) {
              if (/氏|名|商/.test(m[2])) q.name = name(v);
              else q.addr = v.replace(/\s/g, '');
              hit = true;
            }
          }
          if (!hit && P.length) o.warn.push('住所や氏名の変更があるので、元のPDFで確認');
        }
      }
    }
    if (!P.length) {
      const i = kind === 'own' ? 0 : at(/^所有者/);
      if (i >= 0) {
        P = people(S.slice(i, iK > 0 && kind !== 'own' ? iK : undefined).filter(s => !/所有者事項|の住所|及び氏名$/.test(s.replace(/\s/g, ''))));
        if (P.length && kind !== 'own') o.warn.push('表題部の所有者（権利の登記がない）');
      }
      if (kind === 'own') {
        const X = P.length && P.every(p => p.name && !/\d|住所|氏名/.test(p.name)) ? P : [];
        P = X.length ? X : loose(S.slice(1), o.num);
      }
    }
    if (P.rest) o.warn.push('読み切れない行がある');
    if (P.length) {
      o.owner = P.map(p => (P.length > 1 && p.mo ? `${p.name}（${p.mo}）` : p.name)).join('、');
      o.addr = new Set(P.map(p => p.addr)).size === 1 ? P[0].addr : P.map(p => p.addr || '（住所なし）').join('／');
    } else o.warn.push('所有者を読み取れなかった');
    if (!o.num) o.warn.push('地番を読み取れなかった');
    if (kind === 'all' && !o.chi) o.warn.push('地目を読み取れなかった');
    if (kind === 'all' && !o.toki) o.warn.push('地積を読み取れなかった');
    o.people = P.map(p => ({ ...p }));
    return o;
  };
  Fill.isTouki = t => /(表\s*題\s*部|権\s*利\s*部|所\s*有\s*者\s*事\s*項|全\s*部\s*事\s*項)/.test(nz(t));
  Fill.text = t => {
    const L = t
        .replace(/\r/g, '')
        .split('\n')
        .map(l => {
          let x = 0;
          return [...l].map(c => {
            const w = /[\x20-\x7e]/.test(c) ? 1 : 2,
              o = { c, x, w };
            x += w;
            return o;
          });
        }),
      w = Math.max(...L.map(l => (l.length ? l.at(-1).x : 0))),
      G2 = [[]];
    for (const l of L) {
      const k = str(l).replace(/\s/g, '');
      if (
        /\d/.test(k) &&
        /(全部事項|所有者事項)/.test(k) &&
        G2.at(-1).some(
          q => /(全部事項|所有者事項)/.test(str(q).replace(/\s/g, '')) && str(q).replace(/\s|\d+\/\d+$/g, '') !== k.replace(/\d+\/\d+$/, '')
        )
      )
        G2.push([]);
      G2.at(-1).push(l);
    }
    return G2.map(lines => Fill.touki([{ w, lines }]));
  };
  /** 1つのPDFに何通も入っているときは、見出しの地番が変わる所で分ける */
  Fill.pdf = async u8 => {
    const pg = await Fill.pdfLines(u8);
    if (!pg.some(p => p.lines.length)) throw new Error('文字が入っていないPDF（画像だけ）は読めない');
    const G2 = [];
    let last = null;
    for (const p of pg) {
      const head = p.lines
          .slice(0, 10)
          .map(str)
          .map(s => s.replace(/\s/g, '')),
        t = head.find(s => /(全部事項|所有者事項|現在事項)/.test(s) && /\d/.test(s)),
        pageOne = p.lines.some(l => /表題部.*土地の表示/.test(str(l).replace(/\s/g, '')));
      if (
        !G2.length ||
        (t && last && t.replace(/\d+\/\d+.*$/, '') !== last && pageOne) ||
        (!t && pageOne && G2.at(-1).some(q => q.lines.some(l => /表題部.*土地の表示/.test(str(l).replace(/\s/g, '')))))
      )
        G2.push([p]);
      else G2.at(-1).push(p);
      if (t) last = t.replace(/\d+\/\d+.*$/, '');
    }
    return G2.map(Fill.touki);
  };
})();
if (typeof module !== 'undefined') module.exports = Fill;
