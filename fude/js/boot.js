/* ================= はじめる ================= */
const start = async st => {
  st ||= {};
  simTab();
  if (st.tab && (st.tab !== 'sim' || simOn())) A.tab = st.tab;
  Object.assign(map.show, Store.pref('show') || {});
  map.base = Store.pref('base') || 'photo';
  siteTabs();
  const view = LIVE ? await linkIn() : null,
    want = view || st.site || Store.pref('site') || (LIVE ? '' : 'S'),
    own1 = !BUILT.some(b => b[0] === want),
    S0 = $('#state');
  await Photo.init().catch(() => {});
  if (!own1) openSite(want, st);
  sheet('peek');
  let first = true;
  setTimeout(() => {
    if (Store.mode === 'wait') {
      A.late = true;
      if (A.site) render();
    }
  }, 10000);
  await Store.init(k => {
    S0.textContent = { wait: '接続中', ok: '保存ずみ', saving: '保存中', local: 'この端末に保存', ng: '保存できていない' }[k];
    S0.className = k;
  });
  const key = (d, all) =>
    JSON.stringify([d?.target, d?.adj, d?.near, d?.T, d?.c, d?.rough, d?.roads, d?.pn, ...(all ? [d?.split, d?.sim, d?.sh, d?.tol] : [])]);
  Store.col('sites', m => {
    const old = A.sites.get(A.sid),
      now = m.get(A.sid);
    for (const [i, d] of A.sites) {
      const q = m.get(i);
      if (d.geom && Date.now() - (fresh.get(i) || 0) < 20000 && (!q || q.geom !== d.geom)) m.set(i, d);
    }
    A.sites = m;
    siteTabs();
    if (first) {
      first = false;
      if (own1) openSite(m.has(want) ? want : firstSite(), st);
      else if (now && A.site && key(now, true) !== key(null, true)) reopen(A.sel);
    } else if (A.site && key(old) !== key(now) && !map.tool) reopen(A.sel && A.site.by.has(A.sel) ? A.sel : null);
  });
  if (own1 && !LIVE)
    setTimeout(() => {
      if (first) openSite('S', {});
    }, 6000);
  Store.get('app/settings').then(
    d => {
      if (d) {
        A.set = { ...d };
        figLoad();
        map.redraw();
        if (A.tab === 'out') render();
      }
    },
    () => {}
  );
  if (A.site) watch();
  if (A.tab === 'out') render();
};
desktopApp();
window.claude?.hot?.snapshot?.(() => ({ site: A.sid, sel: A.sel, v: map.v, tab: A.tab }));
if (window.claude?.hot?.ready) window.claude.hot.ready(start);
else start(window.claude?.hot?.data ?? {});
document.fonts?.ready.then(() => {
  map.tw.clear();
  map.redraw();
});
document.fonts?.addEventListener?.('loadingdone', () => {
  map.tw.clear();
  map.redraw();
});
