/* 全体の地図： 現場をぜんぶ1枚に出す。ピンを押すと、その土地が開く。
   座標は、世界地図（メルカトル）を0〜1にしたもの。v.z は地図の大きさ（1つ上がると倍） */
class GMap {
  constructor(cv, { still = false, pick, more } = {}) {
    Object.assign(this, {
      cv,
      c: cv.getContext('2d'),
      still,
      pick,
      more,
      v: { x: 0.885, y: 0.4, z: 5 },
      pins: [],
      hit: [],
      w: 0,
      h: 0,
      ptr: new Map()
    });
    cv._gm = this;
    this.bind();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(cv);
    this.resize();
  }
  static m(la, lo) {
    return [(lo + 180) / 360, (1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2];
  }
  /** 日本の輪郭（0〜1の座標） */
  static land() {
    if (GMap._l) return GMap._l;
    const A = JPN.a.map(s => {
      const o = [];
      let i = 0,
        x = 0,
        y = 0;
      const n = () => {
        let r = 0,
          b = 0,
          c;
        do {
          c = s.charCodeAt(i++) - 63;
          r |= (c & 31) << b;
          b += 5;
        } while (c >= 32);
        return r & 1 ? ~(r >> 1) : r >> 1;
      };
      while (i < s.length) {
        x += n();
        y += n();
        o.push(GMap.m(y / 1000, x / 1000));
      }
      return o;
    });
    const fill = new Path2D(),
      line = new Path2D();
    for (const r of JPN.r) {
      let first = true;
      for (const k of r) {
        const P = k < 0 ? A[~k].slice().reverse() : A[k];
        P.forEach((p, i) => {
          if (first) {
            fill.moveTo(...p);
            first = false;
          } else if (i) fill.lineTo(...p);
        });
      }
      fill.closePath();
    }
    for (const P of A) P.forEach((p, i) => (i ? line.lineTo(...p) : line.moveTo(...p)));
    return (GMap._l = { fill, line });
  }
  get k() {
    return 256 * 2 ** this.v.z;
  }
  px(m) {
    return [(m[0] - this.v.x) * this.k + this.w / 2, (m[1] - this.v.y) * this.k + this.h / 2];
  }
  at(q) {
    return [(q[0] - this.w / 2) / this.k + this.v.x, (q[1] - this.h / 2) / this.k + this.v.y];
  }
  resize() {
    const r = this.cv.getBoundingClientRect();
    if (!r.width) return;
    const d = (this.d = Math.min(3, devicePixelRatio || 1)),
      first = !this.w;
    this.w = r.width;
    this.h = r.height;
    this.cv.width = Math.round(r.width * d);
    this.cv.height = Math.round(r.height * d);
    if (first || this.auto) this.fit(this.want);
    this.redraw();
  }
  redraw() {
    if (!this.raf)
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        if (this.cv.isConnected) this.draw();
      });
  }
  /** ピン（[{id,m,n}]）を入れかえる */
  set(P) {
    this.pins = P;
    if (this.auto !== false) this.fit();
    this.redraw();
  }
  fit(P) {
    this.want = P;
    P ||= this.pins;
    this.auto = true;
    if (!P.length || !this.w) return;
    const b = G.bbox(P.map(p => p.m)),
      px = this.still ? 46 : 66,
      z = Math.log2(Math.min((this.w - px * 2.2) / Math.max(1e-9, b[2] - b[0]), (this.h - px * 1.5) / Math.max(1e-9, b[3] - b[1])) / 256);
    this.v = { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, z: Math.max(4.6, Math.min(P.length > 1 ? 16 : 14, z)) };
    this.redraw();
  }
  zoom(f, q) {
    this.auto = false;
    q ||= [this.w / 2, this.h / 2];
    const m = this.at(q);
    this.v.z = Math.max(4.4, Math.min(18, this.v.z + f));
    this.v.x = m[0] - (q[0] - this.w / 2) / this.k;
    this.v.y = m[1] - (q[1] - this.h / 2) / this.k;
    this.redraw();
  }
  bind() {
    const cv = this.cv,
      at = e => {
        const r = cv.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };
    if (this.still) {
      cv.addEventListener('click', e => {
        const h = this.find(at(e));
        h?.L.length === 1 ? this.pick(h.L[0].id) : this.more(h?.L);
      });
      return;
    }
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId);
      const q = at(e);
      this.ptr.set(e.pointerId, { q, q0: q, mv: 0, t: performance.now() });
      if (this.ptr.size > 1) this.multi = true;
    });
    cv.addEventListener('pointermove', e => {
      const p = this.ptr.get(e.pointerId),
        q = at(e);
      if (!p) {
        cv.style.cursor = this.find(q) ? 'pointer' : 'grab';
        return;
      }
      p.mv = Math.max(p.mv, G.dist(q, p.q0));
      if (this.ptr.size > 1) {
        const o = [...this.ptr.values()].find(z => z !== p),
          a = G.dist(p.q, o.q),
          b = G.dist(q, o.q);
        this.v.x -= (q[0] - p.q[0]) / 2 / this.k;
        this.v.y -= (q[1] - p.q[1]) / 2 / this.k;
        if (a > 8 && b > 8) this.zoom(Math.log2(b / a), [(q[0] + o.q[0]) / 2, (q[1] + o.q[1]) / 2]);
      } else if (p.mv > 5) {
        this.auto = false;
        this.v.x -= (q[0] - p.q[0]) / this.k;
        this.v.y -= (q[1] - p.q[1]) / this.k;
      } else return;
      p.q = q;
      this.redraw();
    });
    const up = e => {
      const p = this.ptr.get(e.pointerId);
      if (!p) return;
      this.ptr.delete(e.pointerId);
      if (this.ptr.size) return;
      const m = this.multi;
      this.multi = false;
      if (e.type === 'pointercancel' || m || p.mv > 5) return;
      const q = at(e),
        h = this.find(q),
        now = performance.now();
      if (!h) {
        if (now - (this.last || 0) < 320) {
          this.zoom(1, q);
          this.last = 0;
        } else this.last = now;
        return;
      }
      if (h.L.length === 1) this.pick(h.L[0].id);
      else {
        this.fit(h.L);
        this.auto = false;
      }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        this.zoom(-Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.006, at(e));
      },
      { passive: false }
    );
    cv.addEventListener('keydown', e => {
      const k = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[e.key];
      if (k) {
        e.preventDefault();
        this.auto = false;
        this.v.x += k[0] / this.k;
        this.v.y += k[1] / this.k;
        this.redraw();
      } else if (e.key === '+' || e.key === ';') this.zoom(0.6);
      else if (e.key === '-') this.zoom(-0.6);
    });
  }
  find(q) {
    let b = null,
      d = 0;
    for (const h of this.hit) {
      const e = Math.hypot(h.q[0] - q[0], h.q[1] - q[1]),
        inn = h.r && q[0] > h.r[0] - 5 && q[0] < h.r[2] + 5 && q[1] > h.r[1] - 7 && q[1] < h.r[3] + 7;
      if (e < 24 || inn) {
        if (!b || e < d) {
          b = h;
          d = e;
        }
      }
    }
    return b;
  }
  draw() {
    const { c, w, h, d } = this,
      P = map.P,
      dark = P === PAL.dark,
      k = this.k;
    if (!w) return;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = dark ? '#16293a' : '#d5e6f2';
    c.fillRect(0, 0, w, h);
    const world = () => c.setTransform(d * k, 0, 0, d * k, d * (w / 2 - this.v.x * k), d * (h / 2 - this.v.y * k)),
      J = GMap.land();
    world();
    c.fillStyle = dark ? '#1f2b36' : '#fbfaf5';
    c.fill(J.fill);
    if (this.v.z < 9.5 || !LIVE) {
      c.strokeStyle = dark ? '#4c5c6b' : '#b9b3a2';
      c.lineWidth = 1 / k;
      c.stroke(J.line);
    }
    if (LIVE) {
      const z = Math.max(5, Math.min(18, Math.round(this.v.z + Math.log2(Math.min(2, d)) * 0.7))),
        n = 2 ** z,
        a = this.at([0, 0]),
        b = this.at([w, h]),
        x0 = Math.floor(a[0] * n),
        x1 = Math.floor(b[0] * n),
        y0 = Math.floor(a[1] * n),
        y1 = Math.floor(b[1] * n);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) < 90) {
        c.globalAlpha = dark ? 0.32 : 1;
        c.imageSmoothingQuality = 'high';
        for (let x = x0; x <= x1; x++)
          for (let y = y0; y <= y1; y++) {
            if (x < 0 || y < 0 || x >= n || y >= n) continue;
            let i = null,
              j = 0;
            for (; j < 4 && z - j >= 5; j++) {
              const u = turl(TILE.map, z - j, x >> j, y >> j);
              i = j ? map.img.get(u) : map.image(u);
              if (!j && !i.gm) {
                i.gm = true;
                i.done.then(() => this.redraw());
              }
              if (i?.ok) break;
            }
            if (!i?.ok) continue;
            const s = 256 >> j,
              e = 0.3 / 256 / n;
            c.drawImage(i, (x & (2 ** j - 1)) * s, (y & (2 ** j - 1)) * s, s, s, x / n, y / n, 1 / n + e, 1 / n + e);
          }
        c.globalAlpha = 1;
      }
    }
    c.setTransform(d, 0, 0, d, 0, 0);
    // 近いピンはまとめる
    const B = [];
    for (const p of this.pins) {
      const q = this.px(p.m),
        g = B.find(o => Math.hypot(o.q[0] - q[0], o.q[1] - q[1]) < 27);
      if (g) {
        g.L.push(p);
        const n = g.L.length;
        g.q = [(g.q[0] * (n - 1) + q[0]) / n, (g.q[1] * (n - 1) + q[1]) / n];
      } else B.push({ q, L: [p] });
    }
    this.hit = B.filter(b => b.q[0] > -20 && b.q[1] > -20 && b.q[0] < w + 20 && b.q[1] < h + 20);
    const rad = b => (b.L.length > 1 ? 15 : 10),
      box = this.hit
        .map(b => {
          const r = rad(b);
          return [b.q[0] - r, b.q[1] - r, b.q[0] + r, b.q[1] + r];
        })
        .concat(this.still ? [] : [[w - 58, 0, w, 158]]),
      free = r => r[0] > 3 && r[2] < w - 3 && r[1] > 3 && r[3] < h - 3 && !box.some(b => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1]);
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    for (const b of this.hit.sort((u, v) => v.L.length - u.L.length)) {
      const [x, y] = b.q,
        n = b.L.length,
        F = 13.5;
      c.font = `700 ${F}px ${FONT}`;
      let t = n > 1 ? `${b.L[0].n} ほか${n - 1}か所` : b.L[0].n,
        ww = c.measureText(t).width;
      if (ww > w * 0.56) {
        while (t.length > 4 && ww > w * 0.56) {
          t = t.slice(0, -2);
          ww = c.measureText(t + '…').width;
        }
        t += '…';
      }
      b.r = null;
      const s = rad(b) + 7,
        v = rad(b) + 13;
      for (const [dx, dy, al] of [
        [s, 0, 0],
        [-s, 0, 1],
        [0, v, 0.5],
        [0, -v, 0.5],
        [2, v, 0.25],
        [-2, v, 0.75],
        [2, -v, 0.25],
        [-2, -v, 0.75],
        [s + 6, v + 14, 0],
        [-s - 6, v + 14, 1],
        [s + 6, -v - 14, 0],
        [-s - 6, -v - 14, 1]
      ]) {
        const X = x + dx - ww * al,
          r = [X - 5, y + dy - 11, X + ww + 5, y + dy + 11];
        if (!free(r)) continue;
        box.push(r);
        b.r = r;
        if (Math.abs(dy) > v) {
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + dx * 0.8, y + dy * 0.75);
          c.strokeStyle = P.ink;
          c.lineWidth = 1.2;
          c.stroke();
        }
        c.beginPath();
        c.roundRect(r[0], r[1], r[2] - r[0], 22, 6);
        c.fillStyle = dark ? 'rgba(20,30,40,.9)' : 'rgba(255,255,255,.93)';
        c.fill();
        c.fillStyle = P.ink;
        c.textAlign = 'left';
        c.fillText(t, X, y + dy + 0.5);
        break;
      }
      c.beginPath();
      c.arc(x, y, n > 1 ? 14 : 9, 0, 7);
      c.fillStyle = '#e8590c';
      c.fill();
      c.lineWidth = 2.5;
      c.strokeStyle = '#fff';
      c.stroke();
      if (n > 1) {
        c.fillStyle = '#fff';
        c.textAlign = 'center';
        c.font = `700 14px ${FONT}`;
        c.fillText(n, x, y + 0.5);
      } else {
        c.beginPath();
        c.arc(x, y, 3, 0, 7);
        c.fillStyle = '#fff';
        c.fill();
      }
    }
  }
}
/** 現場ぜんぶのピン。見つかった分から順に出す */
const gmPins = async (gm, ids) => {
  const L = [];
  let none = 0;
  for (const i of ids) {
    const r = await recOf(i).catch(() => null);
    if (!gm.cv.isConnected) return null;
    if (!r?.ll) {
      none++;
      continue;
    }
    L.push({ id: i, m: GMap.m(...r.ll), n: nameOf(i) });
    if (L.length === 1 || L.length % 8 === 0) gm.set([...L]);
  }
  gm.set(L);
  return { n: L.length, none };
};
const gmCredit = () => (LIVE ? h('p', { class: 'note gmc' }, '地図： ', lk('https://maps.gsi.go.jp/development/ichiran.html', '国土地理院')) : null);
/** 大きい地図。L があれば、そのピンのあたりから */
const gmDlg = L => {
  const cv = h('canvas', { class: 'gm big', tabindex: '0', role: 'img', 'aria-label': '全体の地図。ピンを押すと、その現場が開く' }),
    no = h('p', { class: 'note' }),
    bt = (t, n, f) => h('button', { class: 'icon', 'aria-label': n, onclick: f }, t);
  let gm;
  dlg(
    '全体の地図',
    [
      h(
        'div',
        { class: 'gmw' },
        cv,
        h(
          'div',
          { class: 'gmb' },
          bt(ic('plus'), '拡大', () => gm.zoom(1)),
          bt(ic('minus'), '縮小', () => gm.zoom(-1)),
          bt(ic('home'), '全部の現場を出す', () => gm.fit())
        )
      ),
      gmCredit(),
      no
    ],
    true
  );
  gm = new GMap(cv, {
    pick: i => {
      $('#dlg').close();
      if (i === A.sid && A.site) showList(false);
      else openSite(i);
    }
  });
  gmPins(
    gm,
    siteIds().filter(i => i !== 'sample' || siteIds().length === 1)
  ).then(r => {
    if (!r) return;
    if (L) {
      gm.fit(gm.pins.filter(p => L.some(q => q.id === p.id)));
      gm.auto = false;
    }
    no.textContent = r.none ? `場所がまだ決まっていない現場が${r.none}か所ある（「重ねる」で場所を決めると、ここに出る）。` : '';
  });
};
/** 一覧の上に出す、小さい地図 */
const gmStrip = () => {
  const ids = siteIds().filter(i => i !== 'sample');
  if (ids.length < 2) return null;
  const F = Store.pref('fold') || {},
    cv = h('canvas', { class: 'gm', role: 'img', 'aria-label': '現場の場所。ピンを押すと開く。ほかの所を押すと大きくなる' }),
    box = h(
      'details',
      { class: 'fold gmf', open: F.gm !== false },
      h(
        'summary',
        {},
        h('b', {}, '全体の地図'),
        h(
          'button',
          {
            class: 'btn sm',
            onclick: e => {
              e.preventDefault();
              gmDlg();
            }
          },
          '大きく見る'
        )
      ),
      h('div', { class: 'gmw' }, cv),
      gmCredit()
    );
  let gm = null;
  const go = () => {
    if (gm || !box.open || !cv.isConnected) return;
    gm = new GMap(cv, {
      still: true,
      pick: i => {
        if (i === A.sid && A.site) showList(false);
        else openSite(i);
      },
      more: L => gmDlg(L)
    });
    gmPins(gm, ids).then(r => {
      if (r && !r.n) box.hidden = true;
    });
  };
  box.addEventListener('toggle', () => {
    const q = Store.pref('fold') || {};
    if ((q.gm !== false) !== box.open) Store.pref('fold', { ...q, gm: box.open });
    go();
  });
  setTimeout(go);
  return box;
};
