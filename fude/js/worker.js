/* 裏で動く係。大きいファイルを読んでも、画面が固まらないようにする */
importScripts('../lib/fflate.js', 'geo.js', 'readers.js');
const MODELS = [];
/** ファイル（zipなら中身も）を、少しずつ取り出して one(名前, 受け取り関数) に流す */
async function feed(file, one, prog) {
  const step = 1 << 20,
    n = file.size,
    isZip = /\.zip$/i.test(file.name);
  let u = null,
    sink = null,
    err = null,
    found = 0;
  if (isZip) {
    u = new fflate.Unzip(f => {
      const s = one(f.name.split('/').pop());
      if (!s) return;
      found++;
      f.ondata = (e, d, fin) => {
        if (e) err = e;
        else s(d, fin);
      };
      f.start();
    });
    u.register(fflate.UnzipInflate);
  } else {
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
const OPS = {
  /** 地図XMLを開く（複数いっぺんでもよい） */
  async xml({ files }, prog) {
    const out = [],
      bad = [];
    for (let k = 0; k < files.length; k++) {
      const f = files[k],
        got = [];
      const n = await feed(
        f,
        name => {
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
        },
        p => prog((k + p) / files.length)
      );
      if (!got.length) bad.push(f.name);
      for (const [name, c] of got) {
        const i = MODELS.findIndex(m => m.name === name);
        const m = { name, c };
        if (i >= 0) MODELS[i] = m;
        else MODELS.push(m);
      }
    }
    for (const m of MODELS) out.push({ name: m.name, ...m.c.info() });
    return { files: out, bad };
  },
  clear() {
    MODELS.length = 0;
    return true;
  },
  search({ q }) {
    let total = 0;
    const hits = [];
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
          T = m.ringEN(t.R[0]),
          pre = k + '-',
          r3 = v => Math.round(v * 1000) / 1000;
        for (const l of o.c.lots) {
          const P = o.c.ringEN(l.R[0]),
            b = G.bbox(P);
          if (b[0] > s.c[0] + rad + 300 || b[2] < s.c[0] - rad - 300 || b[1] > s.c[1] + rad + 300 || b[3] < s.c[1] - rad - 300) continue;
          const dc = G.inside(s.c, P) ? 0 : G.ringDist(s.c, P),
            dt = G.polyDist(T, P);
          if (dc > rad + 70 && dt >= 0.01) continue;
          if (dt < 0.01) s.adj.push(pre + l.id);
          if (dc <= rad || dt < 0.01) s.near.push(pre + l.id);
          s.lots.push({
            i: pre + l.id,
            n: l.n,
            o: l.o,
            c: l.c,
            s: '',
            k: G.kind(l.n),
            r: l.R[0].flatMap(v => [r3(o.c.X[v]), r3(o.c.Y[v])]),
            p: l.R[0].map(v => o.c.nm[v]),
            ...(l.R.length > 1 ? { h: l.R.slice(1).map(h => h.flatMap(v => [r3(o.c.X[v]), r3(o.c.Y[v])])) } : {})
          });
          if (!s.src.includes(o.name) && (dc <= rad || dt < 0.01)) s.src += '・' + o.name;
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
    return s;
  },
  /** 重ねるデータを読む */
  async over({ file, zone, c, geo, raw }, prog) {
    const res = [],
      notes = [];
    let gml = null;
    const rad = 450;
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
