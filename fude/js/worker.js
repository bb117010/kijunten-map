/* 裏で動く係。大きいファイルを読んでも、画面が固まらないようにする */
importScripts('../lib/fflate.js', 'geo.js', 'readers.js');
const MODELS = [];
/** 「地区外-…」「別図-…」： その地図の外だという目印の形。本当の筆は、別の地図に入っている */
const HOLD = n => /^(地区外|別図)/.test(n);
/** ファイル（zipなら中身も）を、少しずつ取り出して one(名前, 受け取り関数) に流す */
async function feed(file, one, prog) {
  const step = 1 << 20,
    n = file.size,
    isZip = /\.zip$/i.test(file.name);
  let u = null,
    sink = null,
    err = null,
    found = 0;
  const open = () => {
    const v = new fflate.Unzip(f => {
      const nm = f.name.split('/').pop();
      if (/\.zip$/i.test(nm)) {
        const w = open();
        f.ondata = (e, d, fin) => {
          if (e) err = e;
          else w.push(d, fin);
        };
        return f.start();
      }
      const s = one(nm);
      if (!s) return;
      found++;
      f.ondata = (e, d, fin) => {
        if (e) err = e;
        else s(d, fin);
      };
      f.start();
    });
    v.register(fflate.UnzipInflate);
    return v;
  };
  if (isZip)
    u = open(); // zipの中のzipも、そのまま続けて開く
  else {
    sink = one(file.name);
    if (sink) found++;
    else return 0;
  }
  for (let i = 0; i < n || i === 0; i += step) {
    const b = new Uint8Array(await file.slice(i, i + step).arrayBuffer()),
      fin = i + step >= n;
    if (u) u.push(b, fin);
    else sink(b, fin);
    if (err) throw err;
    prog(Math.min(1, (i + step) / n));
  }
  return found;
}
/* ---- 市区町村まるごとのzip ----
   G空間情報センターで落とすzipには、番号ごとのzipと「…-search-list.csv」（どの地番がどのzipに入っているか）が入っている。
   ぜんぶ開くと何GBにもなるので、リストで地番をさがして、いる分だけ開く */
const BIG = [];
const slice = async (file, a, n) => new Uint8Array(await file.slice(a, a + n).arrayBuffer());
/** zipの目次を読む → Map(名前 → {at, n, m}) */
async function toc(file) {
  const tail = await slice(file, Math.max(0, file.size - 66000), 66000),
    u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0,
    u16 = (b, i) => b[i] | (b[i + 1] << 8);
  let e = tail.length - 22;
  while (e >= 0 && u32(tail, e) !== 0x06054b50) e--;
  if (e < 0) return null;
  const n = u16(tail, e + 10),
    size = u32(tail, e + 12),
    at = u32(tail, e + 16);
  if (n === 0xffff || at === 0xffffffff) return null;
  const b = await slice(file, at, size),
    td = new TextDecoder('utf-8'),
    out = new Map();
  let i = 0;
  while (i + 46 <= b.length && u32(b, i) === 0x02014b50) {
    const nl = u16(b, i + 28),
      xl = u16(b, i + 30),
      cl = u16(b, i + 32),
      name = td.decode(b.subarray(i + 46, i + 46 + nl));
    if (!name.endsWith('/')) out.set(name.split('/').pop(), { at: u32(b, i + 42), n: u32(b, i + 20), m: u16(b, i + 10) });
    i += 46 + nl + xl + cl;
  }
  return out;
}
const entry = async (file, e) => {
  const h = await slice(file, e.at, 30),
    b = await slice(file, e.at + 30 + (h[26] | (h[27] << 8)) + (h[28] | (h[29] << 8)), e.n);
  return e.m === 8 ? fflate.inflateSync(b) : b;
};
/** 検索用リスト → 町ごと・zipごとの番号と、地番の並び */
const listOf = t => {
  const B = { zip: [], town: [], z: [], t: [], n: [], at: '' },
    zi = new Map(),
    ti = new Map(),
    id = (m, L, v) => {
      let i = m.get(v);
      if (i === undefined) {
        m.set(v, (i = L.length));
        L.push(v);
      }
      return i;
    };
  let p = t.indexOf('\n') + 1;
  while (p < t.length) {
    let q = t.indexOf('\n', p);
    if (q < 0) q = t.length;
    const c = t.slice(p, q).replace(/\r$/, '').split(',');
    p = q + 1;
    if (c.length < 4 || !c[3] || /^地区外/.test(c[3])) continue;
    B.at ||= c[1];
    const z = id(zi, B.zip, c[0]);
    if (c[5]) {
      B.z.push(z);
      B.t.push(id(ti, B.town, c[4] || c[2]));
      B.n.push(c[5] + '\t' + c[3]);
    } else {
      B.z.push(z);
      B.t.push(id(ti, B.town, c[2]));
      B.n.push(c[3]);
    }
  }
  B.tn = B.town.map(R.normAddr);
  B.nn = B.n.map(v => R.normAddr(v.split('\t')[0]));
  return B;
};
const isBig = t => t && [...t.keys()].some(n => /search-list\.csv$/i.test(n)) && [...t.keys()].some(n => /\.zip$/i.test(n));
/** 番号ごとのzipを1つ開いて、読みこんだ一覧に足す。すでにあれば、その番号を返す */
async function openPart(b, zip) {
  const nm = zip.replace(/\.zip$/i, '.xml');
  let i = MODELS.findIndex(m => m.name === nm);
  if (i >= 0) return i;
  const e = b.ents.get(zip);
  if (!e) throw new Error(`${zip} が見つからない`);
  const got = [];
  await feed(new File([await entry(b.file, e)], zip), xmlSink(got), () => {});
  if (!got.length) throw new Error(`${zip} に地図XMLが入っていない`);
  for (const [name, c] of got) {
    i = MODELS.findIndex(m => m.name === name);
    if (i < 0) {
      MODELS.push({ name, c });
      i = MODELS.length - 1;
    }
  }
  return i;
}
const join = L => {
  const n = L.reduce((s, b) => s + b.length, 0),
    o = new Uint8Array(n);
  let i = 0;
  for (const b of L) {
    o.set(b, i);
    i += b.length;
  }
  return o;
};
/** 検索用リストから地番でさがす。番号がぴったり → 枝番 → はじめが同じ、の順 */
const findList = (b, q, skip, max = 60) => {
  q = R.normAddr(q);
  const m = /^(.*?)(\d+(?:-\d+)*-?)?$/.exec(q),
    town = m[1],
    num = m[2] || '';
  if (!town && !num) return { total: 0, hits: [] };
  const ok = b.tn.map(t => !town || t.includes(town) || town.endsWith(t)),
    sk = b.zip.map(z => skip.has(z)),
    out = [],
    pre = num.endsWith('-') ? num : num + '-';
  for (let i = 0; i < b.nn.length; i++) {
    if (!ok[b.t[i]] || sk[b.z[i]]) continue;
    const n = b.nn[i];
    let s;
    if (!num) s = 3;
    else if (n === num) s = 0;
    else if (n.startsWith(pre)) s = 1;
    else if (n.startsWith(num)) s = 2;
    else continue;
    out.push([s, i]);
  }
  out.sort((x, y) => x[0] - y[0] || b.t[x[1]] - b.t[y[1]] || G.ncmp(b.nn[x[1]], b.nn[y[1]]));
  return { total: out.length, hits: out.slice(0, max).map(e => e[1]) };
};
/** 地図XMLを受け取って、読めたものを got に入れる係 */
const xmlSink = got => name => {
  if (!/\.xml$/i.test(name)) return null;
  const c = new R.Chizu(),
    td = new TextDecoder('utf-8');
  let first = true,
    use = true;
  return (d, fin) => {
    if (!use) return;
    const s = td.decode(d, { stream: !fin });
    if (first && s.length > 40) {
      first = false;
      if (!/tizuxml|<地図[\s>]/.test(s.slice(0, 3000))) {
        use = false;
        return;
      }
    }
    c.push(s);
    if (fin) got.push([name, c.end()]);
  };
};
const OPS = {
  /** 地図XMLを開く（複数いっぺんでもよい） */
  async xml({ files }, prog) {
    const out = [],
      bad = [];
    for (let k = 0; k < files.length; k++) {
      const f = files[k],
        got = [],
        t = /\.zip$/i.test(f.name) ? await toc(f).catch(() => null) : null;
      if (isBig(t)) {
        const nm = [...t.keys()].find(n => /search-list\.csv$/i.test(n)),
          B = listOf(R.decode(await entry(f, t.get(nm))));
        prog((k + 0.9) / files.length);
        if (B.n.length) {
          const o = { name: f.name, file: f, ents: t, ...B },
            i = BIG.findIndex(b => b.name === f.name);
          if (i >= 0) BIG[i] = o;
          else BIG.push(o);
          continue;
        }
      }
      await feed(f, xmlSink(got), p => prog((k + p) / files.length));
      if (!got.length) bad.push(f.name);
      for (const [name, c] of got) {
        const i = MODELS.findIndex(m => m.name === name);
        const m = { name, c };
        if (i >= 0) MODELS[i] = m;
        else MODELS.push(m);
      }
    }
    for (const m of MODELS) out.push({ name: m.name, ...m.c.info() });
    return { files: out, bad, big: BIG.map(b => ({ name: b.name, maps: b.zip.length, lots: b.n.length, at: b.at, town: b.town[0] || '' })) };
  },
  clear() {
    MODELS.length = 0;
    BIG.length = 0;
    return true;
  },
  /** 検索用リストで見つけた筆の、地図を開く → 筆のIDなど */
  async open({ b, i }, prog) {
    const B = BIG[b],
      f = await openPart(B, B.zip[B.z[i]]),
      town = B.tn[B.t[i]],
      [, wait] = B.n[i].split('\t'),
      no = R.normAddr(wait || B.n[i]);
    prog(0.8);
    const L = MODELS[f].c.lots.filter(l => R.normAddr(l.n) === no),
      l =
        L.find(l => town.endsWith(R.normAddr(l.o + l.c + l.k))) ||
        L.find(l => town.endsWith(R.normAddr(l.o + l.c))) ||
        (L.length === 1 ? L[0] : null);
    if (!l) throw new Error('リストにはあるけど、地図の中に見つからない');
    return { f, id: l.id, b, i };
  },
  /** 申請地のまわりが、開いた地図の端で切れていたら、同じ町の地図を開いて足す（公共座標のときだけ） */
  async around({ f, id, b, i, rad }, prog) {
    const B = BIG[b],
      m = MODELS[f].c;
    if (!m.zone || !B) return { n: 0 };
    const t = m.lots.find(l => l.id === id),
      T = m.ringEN(t.R[0]),
      C = G.centroid(T),
      r1 = Math.max(rad, ...T.map(p => G.dist(p, C) + 6)),
      pts = [];
    for (let r = r1 / 8; r <= r1 * 1.001; r += r1 / 8) {
      const k = Math.max(8, Math.round((r * 2 * Math.PI) / (r1 / 8)));
      for (let q = 0; q < k; q++) pts.push([C[0] + Math.cos((q / k) * 2 * Math.PI) * r, C[1] + Math.sin((q / k) * 2 * Math.PI) * r]);
    }
    const left = (c, P) => {
      if (c.zone !== m.zone) return P;
      c.bb ||= c.lots.map(l => G.bbox(c.ringEN(l.R[0])));
      const L = c.lots
        .filter((l, k) => {
          const x = c.bb[k];
          return !HOLD(l.n) && x[0] <= C[0] + r1 && x[2] >= C[0] - r1 && x[1] <= C[1] + r1 && x[3] >= C[1] - r1;
        })
        .map(l => c.ringEN(l.R[0]));
      return P.filter(p => !L.some(r => G.inside(p, r)));
    };
    let miss = pts,
      n = 0;
    for (const o of MODELS) miss = left(o.c, miss);
    if (miss.length < 3) return { n }; // 道や水路のすきま1〜2点は気にしない
    const mine = B.z[i],
      town = B.t[i],
      cnt = new Map(),
      big = B.tn[town].replace(/\d+丁目$/, '');
    B.z.forEach((z, k) => {
      if (z === mine) return;
      const s = B.t[k] === town ? 1 : B.tn[B.t[k]].startsWith(big) ? 0.001 : 0;
      if (s) cnt.set(z, (cnt.get(z) || 0) + s);
    });
    const num = z => +(/(\d+)\.zip$/i.exec(B.zip[z])?.[1] || 0),
      L = [...cnt].sort((x, y) => (y[1] >= 1) - (x[1] >= 1) || Math.abs(num(x[0]) - num(mine)) - Math.abs(num(y[0]) - num(mine))).slice(0, 12),
      t0 = Date.now();
    for (let k = 0; k < L.length && miss.length > 2 && Date.now() - t0 < 15000; k++) {
      prog(k / L.length);
      const had = MODELS.length,
        j = await openPart(B, B.zip[L[k][0]]).catch(() => -1);
      if (j < 0) continue;
      const m2 = left(MODELS[j].c, miss);
      if (m2.length < miss.length) {
        miss = m2;
        n++;
      } else if (MODELS.length > had) MODELS.length = had;
    }
    return { n };
  },
  search({ q }) {
    let total = 0;
    const hits = [],
      done = new Set(MODELS.map(m => m.name.replace(/\.xml$/i, '.zip')));
    BIG.forEach((b, i) => {
      const r = findList(b, q, done);
      total += r.total;
      for (const k of r.hits) {
        const [n, w] = b.n[k].split('\t');
        hits.push({ b: i, i: k, o: b.town[b.t[k]], c: '', k: '', n, s: w ? '筆界未定地' : '', file: b.zip[b.z[k]], city: '', cs: '' });
      }
    });
    MODELS.forEach((m, i) => {
      const r = m.c.search(q);
      total += r.total;
      r.hits.forEach(h => hits.push({ ...h, f: i, file: m.name, city: m.c.meta['市区町村名'] || '', cs: m.c.meta['座標系'] || '' }));
    });
    const nq = R.normAddr(q).replace(/^.*?(\d+(?:-\d+)*)$/, '$1');
    hits.sort((a, b) => (R.normAddr(b.n) === nq) - (R.normAddr(a.n) === nq));
    return { total, hits: hits.slice(0, 60) };
  },
  extract({ f, id, rad }) {
    const m = MODELS[f].c,
      s = m.extract(id, rad);
    s.src = MODELS[f].name;
    if (m.zone)
      MODELS.forEach((o, k) => {
        // となりのXMLに続きがあれば足す（公共座標のときだけ）
        if (k === f || o.c.zone !== m.zone) return;
        const t = m.lots.find(l => l.id === id),
          T = t.R.map(r => m.ringEN(r)),
          pre = k + '-',
          r3 = v => Math.round(v * 1000) / 1000;
        for (const l of o.c.lots) {
          if (HOLD(l.n)) continue;
          const P = l.R.map(r => o.c.ringEN(r)),
            b = G.bbox(P[0]);
          if (b[0] > s.c[0] + rad + 300 || b[2] < s.c[0] - rad - 300 || b[1] > s.c[1] + rad + 300 || b[3] < s.c[1] - rad - 300) continue;
          const dc = G.lotPt(s.c, P),
            dt = G.lotDist(T, P);
          if (dc > rad + 70 && dt >= 0.15) continue;
          if (dt < 0.15) s.adj.push(pre + l.id);
          if (dc <= rad || dt < 0.15) s.near.push(pre + l.id);
          s.lots.push({
            i: pre + l.id,
            n: l.n,
            o: l.o,
            c: l.c,
            s: '',
            k: G.kind(l.n),
            r: l.R[0].flatMap(v => [r3(o.c.X[v]), r3(o.c.Y[v])]),
            p: l.R[0].map(v => o.c.nm[v]),
            ...(l.u ? { u: l.u } : {}),
            ...(l.R.length > 1 ? { h: l.R.slice(1).map(h => h.flatMap(v => [r3(o.c.X[v]), r3(o.c.Y[v])])) } : {})
          });
          if (!s.src.includes(o.name) && (dc <= rad || dt < 0.15)) s.src += '・' + o.name;
        }
        const seen = new Set(s.kp.map(q => q.join()));
        for (const [q, n] of o.c.kn) {
          const e = o.c.en(q);
          if (G.dist(e, s.c) < rad + 70) {
            const z = [n, r3(o.c.X[q]), r3(o.c.Y[q])];
            if (!seen.has(z.join())) {
              seen.add(z.join());
              s.kp.push(z);
            }
          }
        }
      });
    // となりの地図の筆が入った所は、「地区外」などの目印をはずす
    const en = l => {
        const r = [];
        for (let q = 0; q < l.r.length; q += 2) r.push([l.r[q + 1], l.r[q]]);
        return r;
      },
      add = s.lots
        .filter(l => /^\d+-H?/.test(l.i) && l.i.includes('-'))
        .map(l => {
          const r = en(l);
          return { r, b: G.bbox(r) };
        });
    if (add.length) {
      const far = 60 + Math.max(rad, ...en(s.lots.find(l => l.i === id)).map(p => G.dist(p, s.c))),
        gone = new Set(
          s.lots
            .filter(l => HOLD(l.n))
            .filter(l => {
              const r = en(l),
                q = G.bbox(r),
                b = [Math.max(q[0], s.c[0] - far), Math.max(q[1], s.c[1] - far), Math.min(q[2], s.c[0] + far), Math.min(q[3], s.c[1] + far)];
              let n = 0,
                c = 0;
              if (b[0] >= b[2] || b[1] >= b[3]) return false;
              for (let x = 1; x < 16; x++)
                for (let y = 1; y < 16; y++) {
                  const p = [b[0] + ((b[2] - b[0]) * x) / 16, b[1] + ((b[3] - b[1]) * y) / 16];
                  if (!G.inside(p, r)) continue;
                  n++;
                  if (add.some(a => p[0] >= a.b[0] && p[0] <= a.b[2] && p[1] >= a.b[1] && p[1] <= a.b[3] && G.inside(p, a.r))) c++;
                }
              return n && c / n > 0.3;
            })
            .map(l => l.i)
        );
      if (gone.size) {
        s.lots = s.lots.filter(l => !gone.has(l.i));
        s.adj = s.adj.filter(q => !gone.has(q));
        s.near = s.near.filter(q => !gone.has(q));
      }
    }
    return s;
  },
  /** 重ねるデータを読む */
  async over({ file, zone, c, geo, raw }, prog) {
    const res = [],
      notes = [];
    let gml = null;
    const rad = 450;
    if (
      /\.zip$/i.test(file.name) &&
      [...((await toc(file).catch(() => null)) || new Map()).keys()].some(n => /search-list\.csv$|^\d{5}-\d{4}-\d+\.zip$/i.test(n))
    )
      return { res, notes: ['TIZU'] };
    const n = await feed(
      file,
      name => {
        const ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1]?.toLowerCase();
        if (!/^(sfc|sim|csv|txt|xml|gml)$/.test(ext || '')) {
          if (/^(p21|sfz|p2z|jww|dxf|dwg|dm|shp)$/.test(ext || '')) notes.push(`${name} はまだ読めない形式`);
          return null;
        }
        const L = [],
          td = new TextDecoder('utf-8');
        let txt = '',
          tail = '';
        if (ext === 'xml' || ext === 'gml')
          return (d, fin) => {
            let s = tail + td.decode(d, { stream: !fin });
            if (!fin) {
              const p = s.lastIndexOf('</'),
                q = p < 0 ? -1 : s.lastIndexOf('>', p);
              txt += s;
              tail = '';
              if (txt.length > 8e6) {
                const m =
                  /[\s\S]*<\/(?:RdEdg|RdCompt|RdASL|RdArea|RdSgmtA|RdMgtBdry|RailCL|BldA|BldL|WA|WL|WStrL|WStrA|LeveeEdge|RvrMgtBdry|Cstline|Cntr|ElevPt|GCP|AdmBdry|CommBdry|AdmPt|CommPt|SBBdry|SBAPt)>/.exec(
                    txt
                  );
                if (m && zone) {
                  gml = R.gml(m[0], zone, c, rad, gml);
                  txt = txt.slice(m[0].length);
                }
              }
            } else {
              txt += s;
              if (/tizuxml/.test(txt.slice(0, 2000))) {
                notes.push('TIZU');
                return;
              }
              if (!zone || !geo) {
                notes.push('NOGEO');
                return;
              }
              gml = R.gml(txt, zone, c, rad, gml);
              txt = '';
            }
          };
        return (d, fin) => {
          L.push(d.slice());
          if (!fin) return;
          const t = R.decode(join(L));
          let o;
          if (ext === 'sfc') {
            o = R.sfc(t);
            const p = geo ? R.place(o, c) : null;
            if (p) {
              o.T = p.T;
              o.dist = p.d;
              R.clip(o, p.T, c, rad);
            } else o.manual = true;
          } else if (ext === 'sim') {
            o = R.sima(t);
            const x = R.extent(o),
              mid = [(x[0] + x[2]) / 2, (x[1] + x[3]) / 2];
            if (G.dist(mid, c) < 3000) o.T = G.I;
            else if (raw && G.dist(mid, raw) < 3000) o.sheet = true;
            else o.manual = true;
          } else {
            o = R.csv(t, zone || 2, geo ? c : null, 1500);
            if (geo) o.T = G.I;
            else o.manual = true;
            if (!o.count) throw new Error(`${name}：この現場から1.5km以内に点がない（全${o.all}点）`);
          }
          res.push({ name, o });
        };
      },
      prog
    );
    if (gml) {
      if (gml.count + gml.marks.length) {
        gml.T = G.I;
        res.push({ name: file.name, o: gml });
      } else notes.push(gml.all ? 'この現場のまわりのデータが入っていない（べつの場所のメッシュ）' : '基盤地図情報の中身が見つからない');
    }
    if (!n && !notes.length) notes.push('読める形式のファイルが入っていない');
    return { res, notes };
  }
};
onmessage = async e => {
  const { id, op, a } = e.data;
  try {
    postMessage({ id, ok: await OPS[op](a, p => postMessage({ id, p })) });
  } catch (x) {
    postMessage({ id, ng: String(x?.message || x) });
  }
};
