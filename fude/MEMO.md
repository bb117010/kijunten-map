# 筆マップの作り（直す人・AIへの引き継ぎ）

組み立て（ビルド）なしの、ふつうのHTML・CSS・JavaScript。GitHub Pagesにそのまま置いて動く。
フレームワークもサーバーもない。`index.html` が `js/` のファイルを上から順に読むだけで、`import` は使わない。
どのファイルの `const` も、ほかのファイルからそのまま見える。

## AIに頼むときのコツ

1. このMEMO.mdと、直したいファイル1つ（多くても2つ）だけを貼る。全部は長すぎて入らない
2. 「○○のファイルの、どこを、どう変えるか、置きかえる前と後で教えて」と頼む
3. 現場の地番・所有者・登記情報は貼らない。例は「中央1丁目2-3」のような架空のものにする
4. GitHubで直して1〜2分後に開き直す。おかしくなったら、Historyから前の版にもどす

大きいのは `tools.js`・`pdf.js`・`live.js`（50KB前後）。この3つと `sim.js` は、直したい関数のまわりだけを切り取って貼る。

## よく変えそうな所

| 変えたいこと | 場所 |
|---|---|
| お願い文の文・持ち物 | アプリの画面で直せば次からも残る。はじめの形ごと変えるなら `js/letters.js` のいちばん上の `LET` と `LDEF` |
| 使い方の文 | `js/help.js` のいちばん上の `HELP` |
| 地目の選択肢 | `js/app.js` の `const CHI` |
| 公差のはじめの区分（甲二） | `js/app.js`・`js/site.js` の `'甲二'` |
| 試算のはじめの数字（建ぺい率60・容積率200・1軒150㎡・1階55㎡） | `js/sim.js` の `Sim.DEF`。通路や道の幅は、すぐ下の `PW`・`RW`・`CL` |
| 点名のはじめの付け方（左回りでK1から） | `js/app.js` の `pnBox` の `{ h: 'K', d: 1, n: 1 }` |
| 図面の方位の形 | `js/pdf.js` の `NORTH`。1行足せば「出力」にも出る。書き方は、すぐ上の説明のとおり（足もとが原点、高さ30mm・幅は左右8mmまで） |
| 図面のトンボの間隔 | `js/pdf.js` の `gStep`（縮尺ごとの間隔）。画面のほうは `js/map.js` の `grid()` |
| 背景のボタン（地図・OSM・写真…） | `js/app.js` の `BASES`（ボタン）と `OLD`（▾の中）。画像の住所は `js/live.js` の `TILE` と `OSM` |
| PDFの紙面 | `js/pdf.js` の `pageMap`（隣接図）・`pagePhoto`（写真）・`pageCalc`（求積表）・`pageList`（面積表） |
| 色 | `css/app.css` の上のほうの `:root` |

年ではなく年度（4月はじまり）で分けたいときは、`js/app.js` の `yearOf` をこう変える。

```js
const yearOf = id => {
  const d = new Date(madeOf(id) || Date.now());
  return A.sites.get(id)?.year || d.getFullYear() - (d.getMonth() < 3 ? 1 : 0);
};
```

## ファイルの役目

| ファイル | 役目 |
|---|---|
| `js/config.js` | 公開版の印 |
| `js/geo.js` | `G`：座標の計算（面積・距離・平面直角座標と緯度経度・相似変換・数字の書き方） |
| `js/readers.js` | `R`：地図XML・SFC・DXF・SIMA・CSV・GeoJSONを読む |
| `js/writers.js` | `W`：Excel（.xlsx）・SIMA・DXF・KML・zipを書く |
| `js/site.js` | `Site`：現場1つのデータ。隣接・番号・接する長さと、書き出しの中身 |
| `js/map.js` | `MapView`：地図のcanvas（動かす・拡大・筆・地番・辺長・測る・位置合わせ） |
| `js/pdf.js` | `Pdf`：A3のPDFと見本。`Painter`が同じ紙面をPDFと画面の両方に描く |
| `js/store.js` | `Store`：保存（この端末のIndexedDB `fude`） |
| `js/app.js` | 画面の土台。`A`=いまの状態、`h()`=要素を作る、`PANEL.lot/list/meet`=筆・一覧・立会のタブ |
| `js/tools.js` | 測る・位置合わせ・重ねるタブ・出力タブ・現場ファイル・現場を足す |
| `js/roads.js` | 道路の路線名と、G空間情報センター・法務省へのリンク（`LNK`） |
| `js/list.js` | 現場の一覧（年ごと） |
| `js/cards.js` | 「ならべてPDF」（現場を1枚のA3にならべる） |
| `js/sim.js` | 「試算」のタブ（土地の値段と、家が何軒建つか）。ふだんは出さない。`Sim.sides`=道に接している側、`Sim.run`=割り方、`Sim.draw`=地図に重ねる |
| `js/fill.js` | 登記情報のPDF・Excel・表から、地目・地積・所有者・住所を読む |
| `js/bulk.js` | 「まとめて入れる」の画面（読んだ内容を確かめて、筆に書き込む） |
| `js/letters.js` | 立会のお願い文（A4）・日程表・カレンダー。文の初めの形は、いちばん上の `LET` と `LDEF` |
| `js/sample.js` | 見本の現場（陸上競技場の上にならべた架空の筆） |
| `js/help.js` | 使い方の窓。文は、いちばん上の `HELP` |
| `js/fit.js` | 任意座標の図面を、道路の線に自動で合わせる |
| `js/live.js` | 国土地理院の地図・写真・線の地図、OpenStreetMap、昔の写真のずれ直し、街区基準点、現在地、オフライン、はじめの画面 |
| `js/worker.js` | 裏で動く係（大きいXMLを読んでも画面が固まらない） |
| `js/boot.js` | 起動 |
| `sw.js` | 電波がなくても開けるようにする係。ファイルを直しても、ここは変えなくていい |
| `lib/` `fonts/` | よその部品と字体。さわらない |

## データの形

保存は鍵と値。鍵は次のとおり。

- `sites/（現場ID）` … `title`, `geom`（筆の図形。gzip+base64。`Store.unzip`で開く）, `made`, `name`, `year`, `target`, `adj`, `near`, `T`, `geo`, `zone`, `c`, `rough`, `tol`（公差の精度区分）, `roads`（道路の路線名）, `rmap`（市の路線図のリンク）, `pn`（申請地の点名の付け方。`false`なら元のまま）, `sim`（試算の条件）, `sh`（昔の写真のずれ直し）
- `sites/（現場ID）/lots/（筆ID）` … `chimoku`, `toki`（登記地積）, `owner`, `addr`（住所）, `jis`（実測）, `memo`, `tachi`（''まだ / req依頼中 / set日程決定 / done済 / na不要）, `date`, `time`
- `sites/（現場ID）/over/（重ねるデータID）` … 重ねた図
- `app/settings` … `office`, `author`, `tel`, `oaddr`, `letter`（お願い文の直した文）, `north`（方位の形）, `grid`（トンボ。0なし・1十字だけ・2座標つき）, `bg`（図面の下地。gsi・osm・none）
- `mod/（現場ID）` `bak/（現場ID）` … 最後に書きかえた時刻、最後に控えを取った時刻

`roads` は `[{ i, x, y, a, k, n, w, s }]`（x・y は `[東, 北]` の座標、a は東から左回りの度、k 種別、n 路線名、w 幅員、s 出どころ）。
`pn` は `{ h, d, n, i }`（h 頭の文字、d は 1 で左回り・-1 で右回り、n はじめの番号、i 始まりの点が元の並びの何番目か）。`Site.names` が、申請地の点の並びごとそろえる。
`sh` は `{ y70: [a, b, c, d, e, f] }`（写真の種類ごと。現場の中心からのmで、写真の場所 → 直した場所）。

筆を書きかえるときは `edit(筆ID, { 項目: 値 }, true)`。画面を描き直すのは `render()`、地図だけなら `map.redraw()`。

現場ファイル（控え）は `{ app: 'fudemap', v: 1, sites: [{ id, title, made, set, geom, lots, over }] }` のJSON。
「コピーで移す」は、これから道路・建物の線（`geom.base`）を抜いて、`fudemap1:` のあとに gzip+base64 でつないだ文字。

## 座標のきまり

- 測量の座標は X=北、Y=東（m）。画面や計算の中では `[東, 北]` の順の配列
- `l.raw` … 元の図面の座標 `[X, Y]`。面積・辺長・SIMAはこれを使う（元の値のまま、変換しない）
- `l.ring` … 地図に重ねる座標 `[東, 北]`（`s.c` を引いた値）
- `s.T` … `[a, b, c, d, e, f]` の変換（`G.ap(T, p)`）。任意座標を公共座標に合わせる
- `s.fit` … `exact`（はじめから公共座標）/ `estimated`（合わせた推定）/ `none`（まだ場所がない）
- `s.zone` … 平面直角座標の系（福岡は2系）

## 気をつけること

- 文字は必ず `h('b', {}, 文字)` のように入れる（`innerHTML` は使わない）
- 項目を1つ足すときは、`app.js` の `PANEL.lot`（入力欄）と `site.js` の `Site.xlsx`（Excel）をそろえる
- PDFの字体（BIZ UDPゴシック）にない字は〓になる
- 地理院タイルとOpenStreetMapの出典表示（`credit()`）は消さない。PDFの出典（`SRC`・`osmText`）も同じ
- OpenStreetMapの画像は、まとめて取っておくのが禁止（[きまり](https://operations.osmfoundation.org/policies/tiles/)）。「端末に入れておく」や `sw.js` には入れない
- `index.html` の `Content-Security-Policy` で、つないでいい相手を国土地理院・OpenStreetMap・Google Fontsだけに絞っている。ほかのサイトから何か読み込むときは、ここに足さないと動かない
- `index.html` に直接 `<script>…</script>` を書いても動かない（上の決まりのため）。必ず `js/` のファイルにする
- 新しいjsファイルを足したら、`index.html` の `<script>` に1行足す（`boot.js` はいつも最後）
