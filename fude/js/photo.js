/* 現地の写真： 土地ごとに写真をつけて、形と景色を一緒に見る。360度の写真は、指で回して見られる。
   写真は小さくしてから、この端末の中（IndexedDB）だけに保存する。撮った場所（GPS）などの情報は、ここで落ちる。
   保存の形： photo/現場のID/写真のID → { id, th:小さい写真, w, h, at:撮った日時, t:ひとこと, p:360度か }、 pic/現場のID/写真のID → 大きい写真
   写真は Blob ではなく ArrayBuffer で入れる（Safariのプライベートブラウズでは、Blobを保存できないため） */
const Photo = (() => {
  const P = { have: new Set(), sid: null, L: [] },
    urls = new Map();
  const jb = b => new Blob([b], { type: 'image/jpeg' }),
    buf = async b => (b instanceof Blob ? b.arrayBuffer() : b),
    touch = sid => Store.onSave?.(`sites/${sid}`),
    gone = u => {
      if (urls.has(u)) {
        URL.revokeObjectURL(urls.get(u));
        urls.delete(u);
      }
    };
  /** 写真のある現場を調べておく */
  P.init = async () => {
    for (const k of await Store.kv.keys('photo/')) P.have.add(k.split('/')[1]);
  };
  P.has = sid => P.have.has(sid);
  P.list = async sid =>
    [...(await Store.kv.list(`photo/${sid}/`)).values()]
      .filter(q => q?.th)
      .map(q => ({ ...q, th: jb(q.th) }))
      .sort((a, b) => ((a.at || '') < (b.at || '') ? -1 : (a.at || '') > (b.at || '') ? 1 : a.id < b.id ? -1 : 1));
  /** 小さい写真の住所 */
  P.url = (sid, q) => {
    const u = `${sid}/${q.id}/th`;
    if (!urls.has(u)) urls.set(u, URL.createObjectURL(q.th));
    return urls.get(u);
  };
  /** 大きい写真。見るときだけ読み込む */
  P.big = async (sid, q) => {
    const b = await Store.kv.get(`pic/${sid}/${q.id}`);
    if (!b) throw new Error('写真が見つからない');
    return jb(b);
  };
  P.burl = async (sid, q) => {
    const u = `${sid}/${q.id}/b`;
    if (!urls.has(u)) {
      const o = URL.createObjectURL(await P.big(sid, q));
      if (urls.has(u)) URL.revokeObjectURL(o);
      else urls.set(u, o);
    }
    return urls.get(u);
  };
  /** いまの現場の写真を読み込む */
  P.load = async sid => {
    const L = P.has(sid) ? await P.list(sid) : [];
    if (!L.length) P.have.delete(sid);
    if (P.sid !== sid) for (const u of [...urls.keys()]) if (!u.startsWith(sid + '/')) gone(u);
    P.sid = sid;
    P.L = L;
    return L;
  };
  /** 保存する。大きい写真 b は、はじめの1回だけ渡す */
  P.put = async (sid, { b, ...q }) => {
    if (b) await Store.kv.set(`pic/${sid}/${q.id}`, await buf(b));
    await Store.kv.set(`photo/${sid}/${q.id}`, { ...q, th: await buf(q.th) });
    P.have.add(sid);
    touch(sid);
  };
  P.del = async (sid, id) => {
    await Store.kv.del(`photo/${sid}/${id}`);
    await Store.kv.del(`pic/${sid}/${id}`);
    gone(`${sid}/${id}/b`);
    gone(`${sid}/${id}/th`);
    touch(sid);
  };
  P.drop = async sid => {
    for (const p of ['photo/', 'pic/']) for (const k of await Store.kv.keys(`${p}${sid}/`)) await Store.kv.del(k).catch(() => {});
    P.have.delete(sid);
    if (P.sid === sid) {
      P.sid = null;
      P.L = [];
    }
  };
  /** JPEGの中から、撮った日時と、360度の印だけを読む */
  P.exif = u8 => {
    const o = {},
      dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength),
      as = (p, n) => String.fromCharCode(...u8.subarray(p, p + n));
    if (u8.length < 12 || dv.getUint16(0) !== 0xffd8) return o;
    const tiff = (z, end) => {
      const le = as(z, 2) === 'II',
        u16 = p => dv.getUint16(p, le),
        u32 = p => dv.getUint32(p, le),
        ifd = p => {
          if (p + 2 > end) return;
          for (let i = 0, n = u16(p); i < n && p + 14 + i * 12 <= end; i++) {
            const e = p + 2 + i * 12,
              t = u16(e);
            if (t === 0x8769) ifd(z + u32(e + 8));
            else if (t === 0x9003 || (t === 0x0132 && !o.at)) {
              const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(as(z + u32(e + 8), 19));
              if (m && +m[1] > 1990) o.at = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
            }
          }
        };
      ifd(z + u32(z + 4));
    };
    let p = 2;
    while (p + 4 < u8.length && u8[p] === 0xff) {
      const m = u8[p + 1],
        n = dv.getUint16(p + 2);
      if (m === 0xda) break;
      if (m === 0xe1) {
        const e = Math.min(u8.length, p + 2 + n);
        if (as(p + 4, 6) === 'Exif\0\0') {
          try {
            tiff(p + 10, e);
          } catch {
            /* 読めなければ、日時なし */
          }
        } else if (
          as(p + 4, 20) === 'http://ns.adobe.com/' &&
          /ProjectionType(?:="|>)\s*equirectangular/i.test(new TextDecoder('latin1').decode(u8.subarray(p + 4, e)))
        )
          o.pano = true;
      }
      p += 2 + n;
    }
    return o;
  };
  const jpg = (im, w, h, max, q) =>
    new Promise((ok, ng) => {
      const k = Math.min(1, max / Math.max(w, h)),
        c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
      c.toBlob(b => (b ? ok({ b, w: c.width, h: c.height }) : ng(new Error('写真を小さくできない'))), 'image/jpeg', q);
    });
  /** 選んだ写真 → 保存する形 */
  P.make = async (f, n = 0) => {
    const u8 = new Uint8Array(await f.slice(0, 400000).arrayBuffer()),
      x = P.exif(u8),
      u = URL.createObjectURL(f),
      im = new Image();
    try {
      await new Promise((ok, ng) => {
        im.onload = ok;
        im.onerror = () =>
          ng(new Error(/heic|heif/i.test(f.name + f.type) ? 'HEICの写真は、このブラウザでは開けない。JPEGにしてから選んで' : 'この写真は開けない'));
        im.src = u;
      });
      const w = im.naturalWidth,
        H = im.naturalHeight,
        r = w / H,
        p = !!x.pano || (Math.abs(r - 2) < 0.012 && w >= 3000),
        big = await jpg(im, w, H, p ? 4096 : 2048, 0.84),
        th = await jpg(im, w, H, 420, 0.78),
        d = new Date(f.lastModified || Date.now()),
        z = v => String(v).padStart(2, '0');
      return {
        id: Date.now().toString(36) + n.toString(36) + Math.floor(Math.random() * 1e4).toString(36),
        b: big.b,
        th: th.b,
        w: big.w,
        h: big.h,
        at: x.at || `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`,
        t: '',
        p
      };
    } finally {
      URL.revokeObjectURL(u);
    }
  };
  /* 現場ファイルに入れる・戻す */
  const b64 = async b => {
      const u = new Uint8Array(await b.arrayBuffer());
      let s = '';
      for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
      return btoa(s);
    },
    blob = t => new Blob([Uint8Array.from(atob(t), c => c.charCodeAt(0))], { type: 'image/jpeg' });
  P.out = async sid => {
    const o = [];
    if (P.has(sid))
      for (const q of await P.list(sid))
        try {
          o.push({ ...q, b: await b64(await P.big(sid, q)), th: await b64(q.th) });
        } catch {
          /* 大きい写真がないものは、とばす */
        }
    return o;
  };
  P.in = async (sid, L) => {
    for (const q of L || [])
      if (/^[a-z0-9]{4,40}$/i.test(q?.id || '') && typeof q.b === 'string')
        await P.put(sid, {
          id: q.id,
          b: blob(q.b),
          th: blob(q.th || q.b),
          w: +q.w || 0,
          h: +q.h || 0,
          at: String(q.at || ''),
          t: String(q.t || '').slice(0, 200),
          p: !!q.p
        });
    if (P.sid === sid) await P.load(sid);
  };
  P.day = q => {
    const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(q.at || '');
    return m ? `${m[1]}年${+m[2]}月${+m[3]}日` : '';
  };
  return P;
})();
/** 写真を足す */
const photoAdd = async files => {
  const sid = A.sid;
  let n = 0;
  const bad = [];
  toast(`写真を入れている…（${files.length}枚）`, 60000);
  for (const f of files)
    try {
      await Photo.put(sid, await Photo.make(f, n));
      n++;
    } catch (e) {
      bad.push(
        e?.name === 'QuotaExceededError' ? '保存できる量をこえた。いらない写真を消してから' : `${f.name}： ${e?.message || '保存できなかった'}`
      );
    }
  $('#toast').classList.remove('on');
  if (A.sid !== sid) return;
  await Photo.load(sid);
  photoDraw();
  if (n) toast(`写真を${n}枚入れた`);
  if (bad.length)
    dlg(
      '入れられなかった写真',
      bad.slice(0, 8).map(t => h('p', {}, t))
    );
};
const photoIn = (cls, label, cam) =>
  h(
    'label',
    { class: cls + ' pick' },
    ic(cam ? 'cam' : 'plus'),
    label,
    h('input', {
      type: 'file',
      accept: 'image/*',
      multiple: !cam,
      capture: cam ? 'environment' : null,
      'aria-label': label,
      onclick: e => {
        e.target.value = '';
      },
      onchange: e => {
        const f = [...e.target.files];
        if (f.length) photoAdd(f);
      }
    })
  );
const photoBtn = (q, i) =>
  h(
    'button',
    {
      class: 'phb' + (q.p ? ' pano' : ''),
      onclick: () => photoView(i),
      'aria-label': `写真 ${i + 1}${q.t ? '： ' + q.t : ''}（${Photo.day(q)}）${q.p ? '360度' : ''}`
    },
    h('img', { src: Photo.url(Photo.sid, q), alt: '', decoding: 'async' }),
    q.p ? h('span', {}, '360°') : null
  );
/** 「筆」に出す写真の列。まだ無ければ、何も出さない */
const photoStrip = () => {
  const e = h('div', { class: 'phs', role: 'group', 'aria-label': '現地の写真', hidden: true }),
    put = () => {
      const L = Photo.L;
      e.hidden = !L.length;
      if (L.length) e.replaceChildren(...L.map(photoBtn), photoIn('phb add', '足す'));
    };
  e.id = 'phs';
  if (Photo.sid === A.sid) put();
  else if (Photo.has(A.sid)) {
    const sid = A.sid;
    Photo.load(sid).then(() => {
      if (A.sid === sid && e.isConnected) put();
    });
  }
  return e;
};
/** 写真の窓と列を描き直す */
const photoDraw = () => {
  const s = $('#phs');
  if (s && A.sid === Photo.sid) s.replaceWith(photoStrip());
  const g = $('#phg');
  if (g) {
    g.replaceChildren(...Photo.L.map(photoBtn));
    $('#phn').textContent = Photo.L.length ? `${Photo.L.length}枚。押すと大きく出る。` : 'まだ1枚もない。';
  }
  if (A.tab === 'out') render();
};
const photoDlg = async () => {
  if (Photo.sid !== A.sid) await Photo.load(A.sid);
  dlg(
    '現地の写真',
    [
      h('div', { class: 'row' }, photoIn('btn go', '写真をえらぶ'), touchy ? photoIn('btn', 'いま撮る', true) : null),
      h('p', { class: 'note', id: 'phn' }),
      h('div', { id: 'phg', class: 'phg' }),
      h('p', { class: 'note' }, '360度カメラの写真（横が縦の2倍のもの）は、指で回して見られる。'),
      h(
        'p',
        { class: 'note' },
        h('b', {}, '写真は、この端末の中だけ　'),
        'どこにも送らない。小さくして保存するので、元の写真はそのまま残しておいて。ほかの端末に移すときや控えは「現場ファイル」で（コピー・リンクには入らない）。'
      )
    ],
    true
  );
  photoDraw();
};
/* ---------- 大きく見る ---------- */
/** 360度の写真を、画面いっぱいの球の内側として描く。使えなければ null */
const sphere = (cv, im) => {
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const sh = (t, s) => {
      const o = gl.createShader(t);
      gl.shaderSource(o, s);
      gl.compileShader(o);
      return o;
    },
    pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}'));
  gl.attachShader(
    pr,
    sh(
      gl.FRAGMENT_SHADER,
      'precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 a,f;void main(){vec3 d=normalize(vec3(v*f,-1.));float c=cos(a.y),s=sin(a.y);d=vec3(d.x,d.y*c-d.z*s,d.y*s+d.z*c);c=cos(a.x);s=sin(a.x);d=vec3(d.x*c-d.z*s,d.y,d.x*s+d.z*c);gl_FragColor=texture2D(t,vec2(atan(d.x,-d.z)/6.28318530718+.5,.5-asin(clamp(d.y,-1.,1.))/3.14159265359));}'
    )
  );
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const lp = gl.getAttribLocation(pr, 'p');
  gl.enableVertexAttribArray(lp);
  gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let src = im;
  if (im.naturalWidth > max) {
    src = document.createElement('canvas');
    src.width = max;
    src.height = max / 2;
    src.getContext('2d').drawImage(im, 0, 0, max, max / 2);
  }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
  for (const [k, v] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
  ])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  const ua = gl.getUniformLocation(pr, 'a'),
    uf = gl.getUniformLocation(pr, 'f');
  return {
    draw: (yaw, pitch, fov) => {
      const w = cv.width,
        H = cv.height,
        t = Math.tan((fov * Math.PI) / 360),
        m = Math.max(w, H);
      gl.viewport(0, 0, w, H);
      gl.uniform2f(ua, yaw, pitch);
      gl.uniform2f(uf, (t * w) / m, (t * H) / m);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    end: () => gl.getExtension('WEBGL_lose_context')?.loseContext()
  };
};
const photoView = i0 => {
  const sid = Photo.sid;
  let i = i0,
    end = null;
  const d = h('dialog', { class: 'shot', 'aria-label': '写真' }),
    st = h('div', { class: 'st' }),
    cap = h('b'),
    txt = h('input', { 'aria-label': 'ひとこと', placeholder: 'ひとこと（どの向きから撮ったか、など）', autocomplete: 'off', maxlength: 200 }),
    rot = h('button', { class: 'btn sm' }),
    prev = h('button', { class: 'nav l', 'aria-label': '前の写真' }, ic('prev')),
    next = h('button', { class: 'nav r', 'aria-label': '次の写真' }, ic('next'));
  const cur = () => Photo.L[i],
    save = async p => {
      const q = cur();
      Object.assign(q, p);
      try {
        await Photo.put(sid, q);
      } catch {
        toast('保存できなかった');
      }
    },
    go = n => {
      const L = Photo.L.length;
      if (L < 2) return;
      i = (i + n + L) % L;
      show();
    };
  const flat = async q => {
    // ふつうの写真： 指で広げる・動かす
    st.replaceChildren(h('p', { class: 'wait' }, '開いている…'));
    let src;
    try {
      src = await Photo.burl(sid, q);
    } catch (e) {
      if (cur() === q) st.replaceChildren(h('p', { class: 'wait' }, e.message || '開けない'));
      return;
    }
    if (cur() !== q || !d.isConnected) return;
    const im = h('img', { src, alt: q.t || '現地の写真', draggable: 'false' });
    let z = 1,
      x = 0,
      y = 0;
    const pt = new Map(),
      set = () => {
        const W = st.clientWidth,
          H = st.clientHeight,
          r = Math.min(W / q.w, H / q.h),
          mx = Math.max(0, (q.w * r * z - W) / 2),
          my = Math.max(0, (q.h * r * z - H) / 2);
        x = Math.max(-mx, Math.min(mx, x));
        y = Math.max(-my, Math.min(my, y));
        im.style.transform = `translate(${x}px,${y}px) scale(${z})`;
      },
      zoom = (k, c) => {
        const r = st.getBoundingClientRect(),
          cx = c[0] - r.left - r.width / 2,
          cy = c[1] - r.top - r.height / 2,
          n = Math.max(1, Math.min(8, z * k));
        x = cx - ((cx - x) * n) / z;
        y = cy - ((cy - y) * n) / z;
        z = n;
        set();
      };
    st.replaceChildren(im);
    let sx = 0,
      last = 0,
      mv = 0;
    const at = e => [e.clientX, e.clientY];
    st.onpointerdown = e => {
      if (e.target.closest('button')) return;
      st.setPointerCapture(e.pointerId);
      pt.set(e.pointerId, at(e));
      sx = e.clientX;
      mv = 0;
    };
    st.onpointermove = e => {
      const p = pt.get(e.pointerId);
      if (!p) return;
      const c = at(e);
      mv = Math.max(mv, Math.abs(e.clientX - sx));
      if (pt.size > 1) {
        const o = [...pt].find(q => q[0] !== e.pointerId)[1],
          a = G.dist(p, o),
          b = G.dist(c, o);
        if (a > 8) zoom(b / a, [(c[0] + o[0]) / 2, (c[1] + o[1]) / 2]);
        mv = 99;
      } else if (z > 1) {
        x += c[0] - p[0];
        y += c[1] - p[1];
        set();
      }
      pt.set(e.pointerId, c);
    };
    st.onpointerup = st.onpointercancel = e => {
      if (!pt.delete(e.pointerId) || pt.size || e.type === 'pointercancel') return;
      const dx = e.clientX - sx;
      if (z === 1 && Math.abs(dx) > 60 && mv < 99 * 9) return go(dx < 0 ? 1 : -1);
      if (mv < 6) {
        const n = performance.now();
        if (n - last < 320) {
          zoom(z > 1 ? 1 / z : 2.5, at(e));
          last = 0;
        } else last = n;
      }
    };
    st.onwheel = e => {
      e.preventDefault();
      zoom(Math.exp(-Math.max(-80, Math.min(80, e.deltaY)) * 0.004), at(e));
    };
  };
  const round = async q => {
    // 360度の写真
    const im = new Image();
    st.replaceChildren(h('p', { class: 'wait' }, '開いている…'));
    try {
      im.src = await Photo.burl(sid, q);
      await im.decode();
    } catch {
      return flat(q);
    }
    if (cur() !== q || !d.isConnected) return;
    const cv = h('canvas', { role: 'img', 'aria-label': '360度の写真。指やマウスで回して見る', tabindex: '0' });
    let g = null;
    try {
      g = sphere(cv, im);
    } catch {
      g = null;
    }
    if (!g) {
      flat(q);
      toast('この端末では回して見られないので、平らなまま出した');
      return;
    }
    let yaw = q.y || 0,
      pit = 0,
      fov = 95,
      raf = 0;
    const pt = new Map(),
      draw = () => {
        raf = 0;
        g.draw(yaw, pit, fov);
      },
      up = () => {
        raf ||= requestAnimationFrame(draw);
      },
      size = () => {
        const k = Math.min(2, devicePixelRatio || 1);
        cv.width = st.clientWidth * k;
        cv.height = st.clientHeight * k;
        up();
      },
      ro = new ResizeObserver(size),
      zoom = k => {
        fov = Math.max(35, Math.min(125, fov * k));
        up();
      };
    st.replaceChildren(cv, h('p', { class: 'tip' }, '指で回す・広げる'));
    ro.observe(st);
    size();
    cv._look = () => ({ yaw, pit, fov });
    const turn = (dx, dy) => {
      const k = (2 * Math.tan((fov * Math.PI) / 360)) / Math.max(st.clientWidth, st.clientHeight);
      yaw -= dx * k;
      pit = Math.max(-1.5, Math.min(1.5, pit + dy * k));
      up();
    };
    st.onpointerdown = e => {
      if (e.target.closest('button')) return;
      st.setPointerCapture(e.pointerId);
      pt.set(e.pointerId, [e.clientX, e.clientY]);
      st.querySelector('.tip')?.remove();
    };
    st.onpointermove = e => {
      const p = pt.get(e.pointerId);
      if (!p) return;
      const c = [e.clientX, e.clientY];
      if (pt.size > 1) {
        const o = [...pt].find(q => q[0] !== e.pointerId)[1],
          a = G.dist(p, o),
          b = G.dist(c, o);
        if (a > 8 && b > 8) zoom(a / b);
      } else turn(c[0] - p[0], c[1] - p[1]);
      pt.set(e.pointerId, c);
    };
    st.onpointerup = st.onpointercancel = e => pt.delete(e.pointerId);
    st.onwheel = e => {
      e.preventDefault();
      zoom(Math.exp(Math.max(-80, Math.min(80, e.deltaY)) * 0.003));
    };
    cv.addEventListener('keydown', e => {
      const k = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
      if (k) {
        e.preventDefault();
        e.stopPropagation();
        turn(...k);
      }
    });
    end = () => {
      ro.disconnect();
      g.end();
    };
  };
  const show = () => {
    end?.();
    end = null;
    st.onpointerdown = st.onpointermove = st.onpointerup = st.onpointercancel = st.onwheel = null;
    const q = cur();
    if (!q) return d.close();
    cap.textContent = [Photo.day(q), Photo.L.length > 1 ? `${i + 1} / ${Photo.L.length}` : ''].filter(Boolean).join('　');
    txt.value = q.t || '';
    rot.replaceChildren(q.p ? 'ふつうの写真として見る' : '360度として見る');
    rot.hidden = !q.p && Math.abs(q.w / q.h - 2) > 0.35;
    prev.hidden = next.hidden = Photo.L.length < 2;
    q.p ? round(q) : flat(q);
  };
  rot.onclick = async () => {
    await save({ p: !cur().p });
    show();
    photoDraw();
  };
  prev.onclick = () => go(-1);
  next.onclick = () => go(1);
  txt.onchange = () => {
    save({ t: txt.value.trim() }).then(photoDraw);
  };
  const kill = h(
    'button',
    {
      class: 'btn sm',
      onclick: async () => {
        if (kill.dataset.ok !== '1') {
          kill.dataset.ok = '1';
          kill.replaceChildren(ic('trash'), '本当に消す');
          setTimeout(() => {
            if (kill.isConnected) {
              kill.dataset.ok = '';
              kill.replaceChildren(ic('trash'), '消す');
            }
          }, 3500);
          return;
        }
        kill.dataset.ok = '';
        kill.replaceChildren(ic('trash'), '消す');
        await Photo.del(sid, cur().id);
        await Photo.load(sid);
        photoDraw();
        if (!Photo.L.length) return d.close();
        i = Math.min(i, Photo.L.length - 1);
        show();
        toast('写真を消した');
      }
    },
    ic('trash'),
    '消す'
  );
  d.append(
    h('header', {}, cap, h('button', { class: 'icon', 'aria-label': 'とじる', onclick: () => d.close() }, ic('x'))),
    h('div', { class: 'mid' }, st, prev, next),
    h(
      'footer',
      {},
      txt,
      h(
        'div',
        { class: 'row' },
        rot,
        h(
          'button',
          {
            class: 'btn sm',
            onclick: async () => {
              const n = i + 1,
                b = await Photo.big(sid, cur());
              saveFile(`${W.fname(nameOf(sid))}_写真${n}.jpg`, new Uint8Array(await b.arrayBuffer()));
            }
          },
          ic('down'),
          '保存'
        ),
        kill
      )
    )
  );
  d.addEventListener('keydown', e => {
    if (e.target === txt) return;
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  });
  d.addEventListener('close', () => {
    if (document.activeElement === txt) txt.blur();
    end?.();
    d.remove();
  });
  document.body.append(d);
  d.showModal();
  show();
};
LOT_TOOLS.push({ o: 1, i: 'cam', n: '写真', f: photoDlg });
/* ---------- PDFのページ： 土地の形と写真 ---------- */
{
  const can = Pdf.can;
  Pdf.can = (s, k) => (k === 'shots' ? Photo.has(s.id) : can(s, k));
  A.pages.add('shots');
  const paint = async (sid, q, px) => {
    const u = URL.createObjectURL(await Photo.big(sid, q)),
      im = new Image();
    im.src = u;
    try {
      await im.decode();
      const k = Math.min(1, px / Math.max(q.w, q.h)),
        c = document.createElement('canvas');
      c.width = Math.round(q.w * k);
      c.height = Math.round(q.h * k);
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(im, 0, 0, c.width, c.height);
      return c;
    } finally {
      URL.revokeObjectURL(u);
    }
  };
  Pdf.PAGES.shots = [
    '現地の写真',
    async (pp, s, X) => {
      const K = Pdf.kit,
        L = await Photo.list(s.id),
        t = Site.target(s);
      if (!L.length) return;
      const grid = async (Q, n0, x, y, w, H, nc, nr) => {
        const g = 5,
          cw = (w - g * (nc - 1)) / nc,
          ch = (H - g * (nr - 1)) / nr;
        for (let i = 0; i < Q.length; i++) {
          const q = Q[i],
            X0 = x + (i % nc) * (cw + g),
            Y0 = y + Math.floor(i / nc) * (ch + g),
            ih = ch - 8,
            r = Math.min(cw / q.w, ih / q.h),
            a = q.w * r,
            b = q.h * r,
            c = await paint(s.id, q, Math.min(1800, (Math.max(a, b) / 25.4) * 200));
          pp.path(
            [
              [
                [X0, Y0],
                [X0 + cw, Y0],
                [X0 + cw, Y0 + ih],
                [X0, Y0 + ih]
              ]
            ],
            { f: '#f1f3f5' }
          );
          await pp.image(c, X0 + (cw - a) / 2, Y0 + (ih - b) / 2, a, b, 1, 0.86);
          K.frame(pp, X0, Y0, cw, ih, '#8895a3', 0.5);
          let T = [`${n0 + i + 1}`, Photo.day(q), q.t].filter(Boolean).join('　');
          while (pp.em(T) * 8.5 * K.PT > cw - 1 && T.length > 4) T = T.slice(0, -2) + '…';
          pp.text(T, X0 + 0.5, Y0 + ih + 4, 8.5);
        }
      };
      pp.page();
      K.head(pp, s, '現地の写真', `${L.length}枚　番号は撮った順`, X.set);
      pp.text(`申請地 ${t.n}　${G.m2(t.area)} ㎡`, 12, 29, 13, { b: 1 });
      const z = K.zoomfig(pp, s, 12, 34, 118, 150, [50, 100, 150, 200, 250, 300, 400, 500, 600, 1000, 1200, 2500, 5000, 10000]);
      pp.text(`縮尺 1/${z}`, 130, 29, 9, { al: 'r', c: K.GR });
      pp.text('辺長の単位：m（図上測量の座標から計算）', 12, 189, 7.2, { c: K.GR });
      pp.text(K.SRC(s, 'none'), 12, 286, 7.2, { c: K.GR });
      const F = L.slice(0, 6),
        nc = F.length <= 2 ? 1 : F.length <= 4 ? 2 : 3;
      await grid(F, 0, 138, 26, 270, 252, F.length === 1 ? 1 : nc, F.length === 1 ? 1 : 2);
      for (let k = 6; k < L.length; k += 12) {
        pp.page();
        K.head(pp, s, '現地の写真（続き）', `${L.length}枚`, X.set);
        await grid(L.slice(k, k + 12), k, 12, 26, 396, 254, 4, 3);
      }
    }
  ];
}
