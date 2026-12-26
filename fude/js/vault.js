/* 合言葉つきの現場ファイル。
   中身を AES-GCM（256ビット）で暗号にして、文字のファイル（.json）にする。かぎは、合言葉から PBKDF2（SHA-256・100万回）で作る。
   合言葉がなければ、ファイルを手に入れても中身は読めない。公開サイトの vault.json も、これと同じ形 */
const Vault = (() => {
  const V = { APP: 'fudemap-lock', N: 1e6 },
    te = new TextEncoder(),
    b64 = u => {
      let s = '';
      for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
      return btoa(s);
    },
    un = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  /** 打ち方の違い（空白・カタカナ・全角・大文字）をそろえる */
  V.norm = t =>
    String(t || '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
      .replace(/[\s\u3000・、。,.\-‐‑–—―_/]/g, '');
  const key = async (pass, salt, iterations) =>
    crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      await crypto.subtle.importKey('raw', te.encode(V.norm(pass).normalize('NFC')), 'PBKDF2', false, ['deriveKey']),
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  const more = n => te.encode(`${V.APP}|1|${n}`);
  V.is = j => j?.app === V.APP && typeof j.z === 'string';
  V.lock = async (text, pass, n = V.N) => {
    const s = crypto.getRandomValues(new Uint8Array(16)),
      iv = crypto.getRandomValues(new Uint8Array(12)),
      c = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: more(n) },
        await key(pass, s, n),
        fflate.gzipSync(te.encode(text), { level: 9 })
      );
    return JSON.stringify({ app: V.APP, v: 1, n, s: b64(s), i: b64(iv), z: b64(new Uint8Array(c)) });
  };
  /** 開く。合言葉が違えば null */
  V.open = async (j, pass) => {
    if (!(j.n > 0 && j.n <= 2e7)) throw new Error('この形のファイルは開けない');
    const k = await key(pass, un(j.s), j.n);
    let z;
    try {
      z = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un(j.i), additionalData: more(j.n) }, k, un(j.z));
    } catch {
      return null;
    }
    return new TextDecoder().decode(fflate.gunzipSync(new Uint8Array(z)));
  };
  return V;
})();
/** 合言葉を入れて開く。file がなければ、この公開サイトに置いてある分 */
const vaultDlg = file => {
  const x = h('input', {
      id: 'vp',
      autocomplete: 'off',
      autocapitalize: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      enterkeyhint: 'go',
      placeholder: 'ひらがなで、続けて打ってもいい'
    }),
    st = h('p', { class: 'note', role: 'alert' }),
    go = h('button', { class: 'btn go' }, '開く');
  let busy = false;
  const run1 = async () => {
    if (busy) return;
    if (!Vault.norm(x.value)) {
      x.focus();
      return;
    }
    busy = true;
    go.disabled = true;
    go.replaceChildren('開いている…');
    st.textContent = '';
    await new Promise(r => setTimeout(r, 30));
    try {
      if (!crypto.subtle) throw new Error('この開き方では使えない。https で始まる住所から開いて');
      let j = file;
      if (!j) {
        const r = await fetch('vault.json', { cache: 'no-cache' }).catch(() => null);
        if (!r) throw new Error('読み込めなかった。電波を確認してもう一度');
        if (!r.ok) throw new Error('このサイトには、合言葉つきの現場は置いていない');
        j = await r.json();
        if (!Vault.is(j)) throw new Error('この形のファイルは開けない');
      }
      const t = await Vault.open(j, x.value);
      if (t === null) st.textContent = '合言葉が違うみたい。もう一度たしかめて';
      else {
        await importSites([new File([t], '合言葉で開いた現場.json')], !file);
        return;
      }
    } catch (e) {
      st.textContent = e.message;
    } finally {
      busy = false;
      go.disabled = false;
      go.replaceChildren('開く');
    }
    x.focus();
  };
  go.onclick = run1;
  x.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) run1();
  });
  dlg('合言葉で開く', [
    h('p', {}, file ? 'このファイルには、合言葉がかかっている。' : 'このサイトに置いてある、暗号をかけた現場を開く。'),
    h('label', { class: 'f' }, '合言葉', x),
    st,
    go,
    h('p', { class: 'note' }, '開いた現場は、この端末の中に入る。次からは、合言葉はいらない。')
  ]);
  x.focus();
};
/** いまの現場（または全部）を、合言葉をかけたファイルにする */
const lockDlg = ids => {
  const x = h('input', { id: 'vn', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: '言葉を4つか5つ、ならべるといい' }),
    st = h('p', { class: 'note', role: 'alert' }),
    go = h(
      'button',
      {
        class: 'btn go',
        onclick: e => {
          if (Vault.norm(x.value).length < 10) {
            st.textContent = '短すぎる。10文字より長くして（関係のない言葉を4つか5つ、ならべるのがおすすめ）';
            x.focus();
            return;
          }
          st.textContent = '';
          run(e.currentTarget, async () => {
            const t = await Vault.lock(await exportSites(ids), x.value);
            if (await saveFile(`現場ファイル_合言葉つき_${ids.length > 1 ? ids.length + 'か所' : W.fname(nameOf(ids[0]))}.json`, t)) {
              bakMark(ids);
              $('#dlg').close();
            }
          });
        }
      },
      'ファイルを作る'
    );
  dlg('合言葉をかけて出す', [
    h(
      'p',
      {},
      `${ids.length > 1 ? ids.length + 'か所の現場' : 'この現場'}を、書き込んだ内容ごと暗号にする。メールやLINEで送っても、合言葉がないと開けない。`
    ),
    h('label', { class: 'f' }, '合言葉を決める', x),
    st,
    go,
    h('p', { class: 'note' }, '合言葉を忘れると、だれも開けない。相手には、ファイルとは別の方法で伝える。開くときは「現場ファイルを開く」から。')
  ]);
  x.focus();
};
