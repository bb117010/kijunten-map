/* ファイルを書く係： SIMA / KML / DXF / Excel / CSV / zip */
const W = {};
(() => {
  /* ---- Shift_JIS（SIMA・DXF・CSV用） ---- */
  let SJ = null;
  W.sjis = str => {
    if (!SJ) {
      SJ = new Map();
      const td = new TextDecoder('shift_jis');
      for (let h = 0x81; h <= 0xfc; h++) {
        if ((h > 0x9f && h < 0xe0) || h === 0xed || h === 0xee) continue;
        for (let l = 0x40; l <= 0xfc; l++) {
          if (l === 0x7f) continue;
          const s = td.decode(new Uint8Array([h, l]));
          if (s.length === 1 && s !== '\uFFFD' && s.charCodeAt(0) > 127 && !SJ.has(s) && !(s >= '\uE000' && s <= '\uF8FF')) SJ.set(s, (h << 8) | l);
        }
      }
      for (const [a, b] of [
        ['−', '－'],
        ['〜', '～'],
        ['‖', '∥'],
        ['—', '―'],
        ['‐', '‐']
      ])
        if (SJ.has(b)) SJ.set(a, SJ.get(b));
    }
    const o = [];
    for (const ch of str) {
      const c = ch.codePointAt(0);
      if (c < 128) o.push(c);
      else if (c >= 0xff61 && c <= 0xff9f) o.push(c - 0xff61 + 0xa1);
      else {
        const v = SJ.get(ch) ?? 0x3f;
        if (v > 255) o.push(v >> 8, v & 255);
        else o.push(v);
      }
    }
    return new Uint8Array(o);
  };
  const pad = (s, w) => s + ' '.repeat(Math.max(0, w - W.sjis(s).length)),
    num = (v, w, d) => v.toFixed(d).padStart(w);
  const dms = deg => {
    const t = Math.round((((deg % 360) + 360) % 360) * 3600) % 1296000;
    return `${Math.floor(t / 3600)}.${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}${String(t % 60).padStart(2, '0')}`;
  };
  const cban = n => (/^[\d-]+$/.test(n) ? (n.includes('-') ? n.replace('-', '番') : n + '番') : n);

  /** SIMA（いつもの形式）。lots=[{n, xy:[[X,Y]…], p:[点名…]}]（申請地が先頭）, kp=[[名称,X,Y]…] */
  W.sima = ({ title, town, lots, kp = [] }) => {
    const no = new Map(),
      nm = new Map(),
      L = [`G00,01,${title},`, 'Z00, /* 座標データ */,', 'A00,'],
      key = p => p[0].toFixed(3) + ',' + p[1].toFixed(3),
      put = (k, i, n, p) => {
        no.set(k, i);
        nm.set(k, n);
        L.push(`A01,${String(i).padStart(5)},${pad(n, 20)},${num(p[0], 11, 3)},${num(p[1], 11, 3)},,`);
      };
    kp.forEach(([n, x, y], i) => put(key([x, y]), i + 1, n, [x, y]));
    let i = 1001;
    for (const f of lots)
      f.xy.forEach((p, j) => {
        const k = key(p);
        if (!no.has(k)) put(k, i++, f.p[j] || 'P' + (i - 1), p);
      });
    L.push('A99,', 'Z00, /* 画地データ */,', `D00,${'1'.padStart(5)},${pad(town, 10)},2,`, 'D99,');
    lots.forEach((f, q) => {
      L.push(`D00,${String(q + 2).padStart(5)},${pad(cban(f.n), 10)},1,`);
      f.xy.forEach((p, j) => {
        const w = f.xy[(j + 1) % f.xy.length],
          dx = w[0] - p[0],
          dy = w[1] - p[1];
        L.push(
          `B01,${String(no.get(key(p))).padStart(5)},${pad(nm.get(key(p)), 20)},`,
          `C03,${num(Math.hypot(dx, dy), 9, 3)},${dms((Math.atan2(dy, dx) * 180) / Math.PI).padStart(8)},`
        );
      });
      L.push('D99,');
    });
    return W.sjis(L.join('\r\n') + '\r\n');
  };
  /** SIMAでの並び順：申請地 → 数字の地番 → 大字・丁目 → 地番順 */
  W.simaSort = (lots, target) =>
    lots
      .slice()
      .sort(
        (a, b) =>
          (b.i === target) - (a.i === target) ||
          /^\d/.test(b.n) - /^\d/.test(a.n) ||
          (a.o < b.o ? -1 : a.o > b.o ? 1 : 0) ||
          (a.c < b.c ? -1 : a.c > b.c ? 1 : 0) ||
          G.ncmp(a.n, b.n)
      );

  /* ---- KML（Googleアース・マイマップ） ---- */
  const X = s =>
    String(s ?? '')
      .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c])
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  W.xml = X;
  /** sites=[{title,note,lots:[{n,rings:[[緯度,経度]…][],label:[緯度,経度],role,desc}],kp:[{n,ll}]}] */
  W.kml = (sites, name) => {
    const st = (id, line, w, fill, lab, sc) =>
      `<Style id="${id}"><IconStyle><scale>0</scale></IconStyle><LabelStyle><color>${lab}</color><scale>${sc}</scale></LabelStyle><LineStyle><color>${line}</color><width>${w}</width></LineStyle><PolyStyle><color>${fill}</color></PolyStyle></Style>`;
    const co = r => [...r, r[0]].map(p => `${p[1].toFixed(8)},${p[0].toFixed(8)},0`).join(' ');
    const o = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<kml xmlns="http://www.opengis.net/kml/2.2">',
      '<Document>',
      `<name>${X(name)}</name>`,
      st('t', 'ff0c59e8', 4, '665cb3ff', 'ffffffff', 1.1),
      st('a', 'fff5a742', 2.5, '4df5a742', 'ffffffff', 0.9),
      st('o', 'ccffffff', 1.2, '00ffffff', 'ffe8e8e8', 0.7),
      st('r', '99d0d0d0', 1, '26d0d0d0', 'ffcfcfcf', 0.6),
      st('w', 'ffffffff', 1, '00ffffff', 'ff7fe0ff', 0.8),
      '<Style id="k"><IconStyle><color>ff4de1ff</color><scale>0.7</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/triangle.png</href></Icon></IconStyle><LabelStyle><scale>0.6</scale></LabelStyle></Style>'
    ];
    for (const s of sites) {
      const E = s.ll;
      o.push(
        '<Folder>',
        `<name>${X(s.title)}</name>`,
        `<description>${X(s.note)}</description>`,
        `<LookAt><longitude>${E[1].toFixed(7)}</longitude><latitude>${E[0].toFixed(7)}</latitude><altitude>0</altitude><heading>0</heading><tilt>0</tilt><range>220</range><altitudeMode>relativeToGround</altitudeMode></LookAt>`
      );
      for (const [f, role] of [
        ['申請地', 't'],
        ['隣接', 'a'],
        ['周辺の筆', 'o'],
        ['道・水路', 'r']
      ]) {
        const L = s.lots.filter(l => l.role === role);
        if (!L.length) continue;
        o.push('<Folder>', `<name>${f}</name>`);
        for (const l of L)
          o.push(
            `<Placemark><name>${X(l.n)}</name><description>${X(l.desc)}</description><styleUrl>#${role}</styleUrl><MultiGeometry><Point><coordinates>${l.label[1].toFixed(8)},${l.label[0].toFixed(8)},0</coordinates></Point><Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>${co(l.rings[0])}</coordinates></LinearRing></outerBoundaryIs>${l.rings
              .slice(1)
              .map(h => `<innerBoundaryIs><LinearRing><coordinates>${co(h)}</coordinates></LinearRing></innerBoundaryIs>`)
              .join('')}</Polygon></MultiGeometry></Placemark>`
          );
        o.push('</Folder>');
      }
      if (s.kp?.length) {
        o.push('<Folder>', '<name>基準点</name>');
        for (const k of s.kp)
          o.push(
            `<Placemark><name>${X(k.n)}</name><styleUrl>#k</styleUrl><Point><coordinates>${k.ll[1].toFixed(8)},${k.ll[0].toFixed(8)},0</coordinates></Point></Placemark>`
          );
        o.push('</Folder>');
      }
      if (s.rd?.length) {
        o.push('<Folder>', '<name>道路の路線名</name>');
        for (const k of s.rd)
          o.push(
            `<Placemark><name>${X(k.n)}</name><styleUrl>#w</styleUrl><Point><coordinates>${k.ll[1].toFixed(8)},${k.ll[0].toFixed(8)},0</coordinates></Point></Placemark>`
          );
        o.push('</Folder>');
      }
      o.push('</Folder>');
    }
    return o.concat('</Document>', '</kml>').join('\n') + '\n';
  };

  /* ---- DXF（R12・メートル単位。x=東, y=北） ---- */
  /** items: {layer,poly:[[x,y]…],closed} / {layer,text,x,y,h,rot} / {layer,point:[x,y]} */
  W.dxf = (layers, items) => {
    const o = [],
      p = (c, v) => o.push(String(c), String(v)),
      f = v => v.toFixed(4),
      b = G.bbox(items.flatMap(i => i.poly || [i.point || [i.x, i.y]]));
    p(0, 'SECTION');
    p(2, 'HEADER');
    p(9, '$ACADVER');
    p(1, 'AC1009');
    p(9, '$DWGCODEPAGE');
    p(3, 'ANSI_932');
    p(9, '$EXTMIN');
    p(10, f(b[0]));
    p(20, f(b[1]));
    p(30, '0.0');
    p(9, '$EXTMAX');
    p(10, f(b[2]));
    p(20, f(b[3]));
    p(30, '0.0');
    p(0, 'ENDSEC');
    p(0, 'SECTION');
    p(2, 'TABLES');
    p(0, 'TABLE');
    p(2, 'LTYPE');
    p(70, 1);
    p(0, 'LTYPE');
    p(2, 'CONTINUOUS');
    p(70, 0);
    p(3, 'Solid line');
    p(72, 65);
    p(73, 0);
    p(40, '0.0');
    p(0, 'ENDTAB');
    p(0, 'TABLE');
    p(2, 'LAYER');
    p(70, layers.length + 1);
    p(0, 'LAYER');
    p(2, '0');
    p(70, 0);
    p(62, 7);
    p(6, 'CONTINUOUS');
    for (const [n, c] of layers) {
      p(0, 'LAYER');
      p(2, n);
      p(70, 0);
      p(62, c);
      p(6, 'CONTINUOUS');
    }
    p(0, 'ENDTAB');
    p(0, 'TABLE');
    p(2, 'STYLE');
    p(70, 1);
    p(0, 'STYLE');
    p(2, 'STANDARD');
    p(70, 0);
    p(40, '0.0');
    p(41, '1.0');
    p(50, '0.0');
    p(71, 0);
    p(42, '1.0');
    p(3, 'txt');
    p(4, 'extfont2');
    p(0, 'ENDTAB');
    p(0, 'ENDSEC');
    p(0, 'SECTION');
    p(2, 'ENTITIES');
    for (const i of items) {
      if (i.poly) {
        p(0, 'POLYLINE');
        p(8, i.layer);
        p(66, 1);
        p(10, '0.0');
        p(20, '0.0');
        p(30, '0.0');
        p(70, i.closed ? 1 : 0);
        for (const q of i.poly) {
          p(0, 'VERTEX');
          p(8, i.layer);
          p(10, f(q[0]));
          p(20, f(q[1]));
          p(30, '0.0');
        }
        p(0, 'SEQEND');
        p(8, i.layer);
      } else if (i.text) {
        p(0, 'TEXT');
        p(8, i.layer);
        p(10, f(i.x));
        p(20, f(i.y));
        p(30, '0.0');
        p(40, f(i.h));
        p(1, i.text.replace(/[\r\n]/g, ' '));
        p(50, f(i.rot || 0));
        p(7, 'STANDARD');
        p(72, 1);
        p(11, f(i.x));
        p(21, f(i.y));
        p(31, '0.0');
        p(73, 2);
      } else if (i.point) {
        p(0, 'POINT');
        p(8, i.layer);
        p(10, f(i.point[0]));
        p(20, f(i.point[1]));
        p(30, '0.0');
      }
    }
    p(0, 'ENDSEC');
    p(0, 'EOF');
    return W.sjis(o.join('\r\n') + '\r\n');
  };

  /* ---- CSV / zip ---- */
  W.csv = rows =>
    W.sjis(
      rows
        .map(r =>
          r
            .map(v => {
              const s = String(v ?? '');
              return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
            })
            .join(',')
        )
        .join('\r\n') + '\r\n'
    );
  W.u8 = s => (typeof s === 'string' ? new TextEncoder().encode(s) : s);
  W.zip = files => fflate.zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [W.u8(v), { level: 6 }]])));

  /* ---- Excel ---- */
  const COLN = i => {
    let s = '';
    for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
    return s;
  };
  W.col = COLN;
  /* 書式番号。 表の種類(0=ふつう 1=申請地 2=隣接) × 中身 */
  const FMT = ['text', 'n2', 'n3', 'n6', 'int', 'c', 'date'],
    ST = { h: 1, title: 2, note: 3 };
  for (let t = 0; t < 3; t++)
    FMT.forEach((k, j) => {
      ST[k + (t || '')] = 4 + t * FMT.length + j;
    });
  FMT.forEach((k, j) => {
    ST[k + 'in'] = 4 + 3 * FMT.length + j;
  });
  const styles = () => {
    const f = (fo, fi, bo, nf, al) =>
      `<xf numFmtId="${nf}" fontId="${fo}" fillId="${fi}" borderId="${bo}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center"${al}/></xf>`;
    const xs = [f(0, 0, 0, 0, ''), f(1, 2, 1, 0, ' horizontal="center" wrapText="1"'), f(2, 0, 0, 0, ''), f(3, 0, 0, 0, '')],
      nf = [49, 164, 165, 166, 1, 49, 14],
      al = [' horizontal="left" indent="1"', '', '', '', ' horizontal="center"', ' horizontal="center"', ' horizontal="center"'];
    for (const fill of [0, 3, 4, 5]) nf.forEach((n, j) => xs.push(f(fill === 3 ? 4 : 0, fill, 1, n, al[j])));
    const fill = c => `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`,
      font = (z, c, b) =>
        `<font>${b ? '<b/>' : ''}<sz val="${z}"/><color rgb="${c}"/><name val="游ゴシック"/><family val="3"/><charset val="128"/></font>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="0.000"/><numFmt numFmtId="166" formatCode="#,##0.000000"/></numFmts><fonts count="5">${font(11, 'FF1D2733')}${font(10, 'FFFFFFFF', 1)}${font(16, 'FF1D2733', 1)}${font(9, 'FF6B7682')}${font(11, 'FF7A2800', 1)}</fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('FF1F3A5F')}${fill('FFFFE8CC')}${fill('FFEAF3FC')}${fill('FFFFFBE6')}</fills><borders count="2"><border/><border><left style="thin"><color rgb="FFAAB4C0"/></left><right style="thin"><color rgb="FFAAB4C0"/></right><top style="thin"><color rgb="FFAAB4C0"/></top><bottom style="thin"><color rgb="FFAAB4C0"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xs.length}">${xs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="標準" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  };
  /** sheets=[{name,cols:[幅…],rows:[[セル…]…],head:見出し行番号,land}]。セル=値 | {v,s,f} */
  W.xlsx = sheets => {
    const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n',
      files = {},
      NS = 'http://schemas.openxmlformats.org/',
      names = sheets.map(s => s.name.replace(/[\\/?*[\]:]/g, '・').slice(0, 31)),
      dn = [];
    sheets.forEach((s, k) => {
      const rows = s.rows
        .map(
          (r, i) =>
            `<row r="${i + 1}"${s.h?.[i] ? ` ht="${s.h[i]}" customHeight="1"` : ' ht="20" customHeight="1"'}>` +
            r
              .map((c, j) => {
                if (c === null || c === undefined) return '';
                const o = typeof c === 'object' ? c : { v: c },
                  a = `${COLN(j)}${i + 1}`,
                  st = ST[o.s || 'text'] ?? 0,
                  z = o.raw ? '' : ` s="${st}"`;
                if (o.f)
                  return `<c r="${a}"${z}${typeof o.v === 'string' ? ' t="str"' : ''}><f>${X(o.f)}</f>${o.v === undefined ? '' : `<v>${X(o.v)}</v>`}</c>`;
                if (typeof o.v === 'number' && isFinite(o.v)) return `<c r="${a}"${z}><v>${o.v}</v></c>`;
                if (o.v === '' || o.v === undefined) return `<c r="${a}"${z}/>`;
                return `<c r="${a}"${z} t="inlineStr"><is><t xml:space="preserve">${X(o.v)}</t></is></c>`;
              })
              .join('') +
            '</row>'
        )
        .join('');
      const hr = s.head || 1,
        w = s.cols.length;
      if (s.head) dn.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${k}">'${X(names[k])}'!$${hr}:$${hr}</definedName>`);
      files[`xl/worksheets/sheet${k + 1}.xml`] =
        H +
        `<worksheet xmlns="${NS}spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"${k ? '' : ' tabSelected="1"'}>${s.head ? `<pane ySplit="${hr}" topLeftCell="A${hr + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><cols>${s.cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${s.filter ? `<autoFilter ref="A${hr}:${COLN(w - 1)}${s.filter}"/>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${s.land ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
      if (s.area)
        dn.push(`<definedName name="_xlnm.Print_Area" localSheetId="${k}">'${X(names[k])}'!$A$1:$${COLN(s.area - 1)}$${s.rows.length}</definedName>`);
      if (s.filter)
        dn.push(
          `<definedName name="_xlnm._FilterDatabase" localSheetId="${k}" hidden="1">'${X(names[k])}'!$A$${hr}:$${COLN(w - 1)}$${s.filter}</definedName>`
        );
    });
    files['[Content_Types].xml'] =
      H +
      `<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, k) => `<Override PartName="/xl/worksheets/sheet${k + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
    files['_rels/.rels'] =
      H +
      `<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    files['xl/workbook.xml'] =
      H +
      `<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="14000"/></bookViews><sheets>${names.map((n, k) => `<sheet name="${X(n)}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join('')}</sheets>${dn.length ? `<definedNames>${dn.join('')}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
    files['xl/_rels/workbook.xml.rels'] =
      H +
      `<Relationships xmlns="${NS}package/2006/relationships">${sheets.map((_, k) => `<Relationship Id="rId${k + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${k + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    files['xl/styles.xml'] = styles();
    return W.zip(files);
  };
  /** ファイル名に使える文字だけにする */
  W.fname = s =>
    G.z2h(s)
      .replace(/[（(]/g, '_')
      .replace(/[）)]/g, '')
      .replace(/[\\/:*?"<>|&#'\s]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
})();
if (typeof module !== 'undefined') module.exports = W;
