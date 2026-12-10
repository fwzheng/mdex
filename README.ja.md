<details>
<summary><b>🌐 言語：日本語</b> — クリックして他の言語を選択</summary>

[English](README.md) · [简体中文](README.zh-CN.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Português](README.pt.md) · [Italiano](README.it.md) · [Русский](README.ru.md) · **[日本語](README.ja.md)** · [한국어](README.ko.md) · [العربية](README.ar.md) · [हिन्दी](README.hi.md) · [ਪੰਜਾਬੀ](README.pa.md) · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md) · [اردو](README.ur.md) · [Монгол (Кирилл)](README.mn.md)

</details>


# MDeX v3.0.0 (macOS · Windows · Linux · Tauri v2)

> **MDeX** · 「エム・デックス」と発音します（/ˌemˈdɛks/）— アルファベットの M に続けて「dex」、2音節です。

**プライバシーと AI 支援**に重点を置いた多言語 Markdown リーダー＆エディタ。すべてのファイルはローカルで処理され、**デフォルトでネットワーク不要・アップロード不要・クラウド同期なし・広告なし・テレメトリなし**。アトミック（クラッシュ耐性）保存により、クラッシュや停電時にもデータは失われません。v2.0 以降、オプションで AI アシスト編集も提供します — しかも完全にオフラインのまま利用できます: ローカルモデル（例: Ollama）はインターネット不要で、オンラインの AI サービス（OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi など）だけが、設定して実行したときに限りリクエストを送信します。

- UIは単一の自己完結した HTML フロントエンド（Vue / React なし）。Tauri v2 はネイティブシェル（ウィンドウ、メニュー、ファイルダイアログ）のみを提供します。
- **ランタイムのネットワークリクエストがゼロ**: `marked` / `KaTeX` / `highlight.js` / `DOMPurify` / `mermaid` / `jsPDF` / `html2canvas-pro` / `turndown` / `@retorquere/bibtex-parser` およびすべての KaTeX woff2 フォントは、単一の `index.html` にインライン化 / base64 埋め込みされています。
- `.md` / `.markdown` / `.html` に対応。`.md` の既定ハンドラとして設定すれば、ダブルクリックで開けます。


---

## 🌐 言語

インターフェースは **17 言語** で提供されます: English, 简体中文, Français, Deutsch, Español, Português, Italiano, Русский, 日本語, 한국어, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл).

- ツールバーの言語メニューからいつでも切り替えできます。選択はセッションをまたいで記憶されます。
- **العربية（アラビア語）は自動的に右から左（RTL）へ表示されます** — 本文、見出し、リストマーカー、ツールバー全体が右側に反転します。埋め込みのコードブロック、LaTeX 数式、英語の用語、バージョン番号は左から右のままで、反転しません。
- この README 自体も全 17 言語に翻訳されています — このページの最上部にあるセレクタをご利用ください。

---

## ✨ 特徴

- **マルチタブ ＋ マルチウィンドウ**: 複数のファイルを同時に開けます。未保存の変更があるタブにはドットが付き、閉じる際に確認します。タブを中クリックで閉じます。`.md` をダブルクリックすると専用ウィンドウが開き（ファイルごとに1ウィンドウ）、すでに開いているファイルをダブルクリックすると、**そのウィンドウにフォーカス**し、再び開くことはしません。
- **ライブ分割プレビュー**: 区切り線をドラッグしてサイズ調整。ツールバーのボタンで 分割 / エディタ / プレビュー を切り替えます。
- **クリックで位置移動**: エディタをクリックするとプレビューがスクロールし、プレビューをクリックするとエディタのカーソルがジャンプします。
- **検索と置換**: 検索、1件または全件の置換、マッチ数の表示。
- **数式**: インライン `$…$` とブロック `$$…$$`（`\(...\)`, `\[...\]` も可）は KaTeX でレンダリング。長い数式は演算子で折り返すか、自動的に縮小されます。
- **コードハイライト**: 言語を自動検出。大きなドキュメントはビューポート単位で遅延ハイライトし、動作をスムーズに保ちます。
- **Mermaid 図**: ` ```mermaid ` ブロックが フローチャート / シーケンス / クラス / ステート / ガント / パイ などとしてレンダリングされます；図をクリックすると、独立したズーム/パン/全画面のビューアウィンドウが開き、編集に合わせてリアルタイムに更新されます。
- **画像**: ペースト / ドロップ / ピック — ドキュメントと同じ場所の `<ファイル名>_images/` フォルダに保存され、クリーンな相対参照で挿入されます（インライン base64 なし）; 下書きは一時フォルダを使用し、保存時に移行されます; 「名前を付けて保存」は画像をターゲットにフラット化します; 既定で中央寄せ。
- **フォントズーム**: エディタとプレビューのフォントを独立してズーム（−/パーセント/+ コントロール、または `⌘/Ctrl + =/−/0`）; 再起動後も保持されます。
- **テーブル**: GFM テーブル。狭いテーブルは内容に合わせて中央寄せ、広いテーブルは切り詰めなしで水平スクロールします。
- **引用（BibTeX）**: `[@key]` / `\cite{key}` 構文、数字スタイル。末尾に参考文献リストを生成し、本文中の `[n]` と項目を双方向ジャンプで結びます。埋め込みの ` ```bibtex ` ブロックや、別途読み込んだ `.bib` に対応します。
- **HTML サポート**: `.html` ファイルを開いてレンダリング。HTML と Markdown 間の相互変換も可能。
- **テーマ / 言語**: ダーク / ライト、**17 の UI 言語**（中文, English, Français, Deutsch, Русский, Italiano, 日本語, 한국어, Español, Português, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл) — アラビア語とウルドゥー語は自動で右から左へ）。
- **自動下書き**: 内容を定期的に保存し、予期しない終了 / クラッシュ後に復元します。
- **文字数カウント**: ステータスバーに 文字 / 行 / 単語 をライブ表示し、現在の行と列も表示します。
- **ドラッグ＆ドロップ**: `.md` ファイルをウィンドウにドロップして開き、画像をドロップして挿入します。
- **エクスポート**: Markdown / HTML / PDF（ベクター）/ LaTeX で保存。
- **文字色**：ツールバーのパレットが選択範囲を `<span style="color:…">` で囲みます。
- **AI アシスト編集**：テキストを選択して `⌘/Ctrl + J`（またはツールバーボタン）を押すと、AI が推敲・拡張・トーン調整を行います；オンラインサービス（OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi など）および Ollama のようなローカルモデルに対応し、完全オフラインでも利用可能；結果は元のテキストを置き換える前にプレビュー表示され、API キーはローカルにのみ保存されます。
- **戻る / 進む**：ドキュメントとカーソル位置の統合履歴；◀ ▶ ボタン、`Alt+←/→`。
- **リンクをたどる**：プレビュー内のリンクをクリックすると新しいタブで開きます（http はシステムブラウザ）。現在のドキュメントは置き換わりません。

---

## 📦 インストール

### Prebuilt downloads
Download the installer for your platform from either source:

- **GitHub Releases**: <https://github.com/fwzheng/mdex/releases>
- **Mirror site**: <https://www.spinss.cn/>

Platforms: macOS (`.dmg`, arm64), Windows (`.exe`, NSIS installer), Linux (`.deb` / `.rpm` / `.AppImage`).

---

### macOS

1. Open the `.dmg` file, **drag `MDeX.app` into `/Applications`**.
2. The app is **unsigned** (not notarized). On macOS 12+ - **especially macOS 26 (Tahoe)** - launching it fails with **"MDeX.app is damaged and can't be opened."** This is Gatekeeper, not real damage. Fix (choose one):

   **Option A - Terminal (recommended):**
   ```bash
   xattr -cr /Applications/MDeX.app
   codesign --force --deep --sign - /Applications/MDeX.app
   ```
   > `com.apple.provenance` (new in macOS 26) is SIP-protected and can't be permanently removed; re-signing resets the signature so Gatekeeper lets it run.

   **Option B - Finder right-click:**
   In Finder, **right-click** (or Control-click) `MDeX.app` -> **Open** -> confirm "Open" in the dialog. This bypasses the double-click Gatekeeper check.

   **Option C - System Settings:**
   Double-click the app (let it be blocked), then go to **System Settings -> Privacy & Security**, scroll down, click **"Open Anyway"** next to the "MDeX.app was blocked" message.

3. Launch with `open /Applications/MDeX.app` or double-click. The first launch may still prompt once - confirm via **System Settings -> Privacy & Security -> Open Anyway**, or right-click -> **Open**.

> **Note:** Every time you update MDeX (reinstall a new version), repeat step 2. The only permanent fix is Apple Notarization ($99/year Developer certificate).

---

### Windows

1. Download `MDeX_x.x.x_win.exe` and double-click to run.
2. **SmartScreen** may show "Windows protected your PC" (because the app is unsigned). Click **"More info"** -> **"Run anyway"**.
3. Follow the NSIS installer wizard to complete installation.
4. Launch from the Start Menu or desktop shortcut.

> If Windows Defender quarantines the file, restore it: **Windows Security -> Virus & threat protection -> Protection history -> Allow on device**.

---

### Linux

**Debian / Ubuntu (.deb):**
```bash
sudo dpkg -i MDeX_x.x.x_amd64.deb
# If missing dependencies:
sudo apt-get install -f
```
Then launch from the application menu or run `mdex` in terminal.

**Fedora / RHEL (.rpm):**
```bash
sudo rpm -i MDeX_x.x.x_x86_64.rpm
```

**AppImage (all distros):**
```bash
chmod +x MDeX_x.x.x_amd64.AppImage
./MDeX_x.x.x_amd64.AppImage
```
> If AppImage won't launch, install FUSE: `sudo apt install libfuse2` (Debian/Ubuntu) or `sudo dnf install fuse` (Fedora).

---

## ⌨️ ショートカット

macOS では `⌘`、Windows / Linux では `Ctrl` を使います。

| ショートカット | アクション |
| --- | --- |
| `⌘/Ctrl + N` | 新規作成 |
| `⌘/Ctrl + O` | ファイルを開く |
| `⌘/Ctrl + S` | 保存 |
| `⌘/Ctrl + Shift + S` | 名前を付けて保存 |
| `⌘/Ctrl + W` | タブを閉じる |
| `⌘/Ctrl + Shift + W` | ウィンドウを閉じる |
| `⌘/Ctrl + F` | 検索 |
| `⌘/Ctrl + H` | 置換 |
| `⌘/Ctrl + B` / `I` / `E` | 太字 / 斜体 / インラインコード |
| `⌘/Ctrl + K` | リンクを挿入 |
| `Tab` | 2スペースインデント |
| `Alt/Option + ドラッグ` | 矩形（列）選択 |
| `Alt/Option + Shift + ←↑↓→` | 列選択を拡張 |
| `Esc` | 列選択をキャンセル |
| `⌘/Ctrl + =/−/0` | 最後にクリックしたペイン（エディタまたはプレビュー）をズーム：拡大 / 縮小 / リセット |
| `⌘/Ctrl + J` | AI アシスト編集 |

> 複数のウィンドウを開いている場合、ショートカットはフォーカスのあるウィンドウにのみ作用します。画像ビューアウィンドウが開いているとき、`⌘/Ctrl + =/−/0`は画像をズームします。

---

## 📝 チートシート

**Markdown**: 見出し `# / ## / ###`、太字 `**text**`、斜体 `*text*`、取り消し線 `~~text~~`、インラインコード `` `code` ``、コードブロック（三連バッククォート、言語指定も可）、引用 `> text`、リスト `- / 1.`、タスクリスト `- [ ] / - [x]`、リンク `[text](url)`、画像 `![alt](url)`、区切り線 `---`、テーブル `| A | B |`。

**数式**: インライン `$E = mc^2$`、ブロック `$$\int_0^1 x\,dx$$`（複数行にまたがっても可）。LaTeX 構文を使用し、KaTeX でレンダリング。コードブロック内の `$` は数式の区切りとして扱われません。`align` / `aligned`、行列、`cases` などの一般的な環境に対応します。

**引用**: 本文中に `[@key]` や `[@a; @b]` と書き（LaTeX 互換の `\cite{key}`）、` ```bibtex ` ブロックで文献ライブラリを埋め込むか、「Refs」ボタンで `.bib` を読み込みます。末尾に参考文献リストが生成され、本文中の `[n]` はクリックできます。

---

## 📤 エクスポート

「エクスポート」をクリックして形式を選択します:

- **Markdown (.md)**: ソースファイルのコピー（参照画像を含む）を保存。現在のタブは元のファイルのまま。
- **HTML (.html)**: インライン化した CSS ＋ コードハイライトを含む自己完結型 HTML。数式は `$…$` リテラルのまま保持し、インライン化した KaTeX で自動レンダリングされます。
- **PDF（ベクター）**: システムの印刷ダイアログ、ベクター出力、どのズームでも鮮明。「PDF として保存」を選択します。
- **LaTeX (.tex)**: コンパイル可能な `.tex` ソースに変換（documentclass とパッケージ込み、数式はそのまま）。コピーをエクスポートします。

---

## 🔒 オフラインとセキュリティ

- **ランタイムのネットワークリクエストがゼロ。** ビルド出力 `dist/index.html` は自己検証済みで、外部への `src=` / `href=` / `url()` / `@import` リンクはありません。
- 厳格な CSP（ローカル IPC のみ、WAN なし）。すべてのファイルはローカルで読み書きされ、何もアップロードされません。
- 検証方法: Wi-Fi を切る / ケーブルを抜いて起動しても、数式、画像、コードハイライト、Mermaid はすべて機能します。
- `dist/index.html` にはまだ十数個の `https://github.com/…` 文字列が含まれますが、これらはすべて `marked` / `highlight.js` などの **ライセンス / ソースコメント** 内にあるプレーンテキストであり、**リクエストを発生させることはありません**。オープンソースライセンスを尊重するため、そのまま残しています。

---

## 🛠️ ソースからビルド

ソースコード: <https://github.com/fwzheng/mdex>. ビルド手順はリポジトリ内の説明に従ってください（セットアップ・依存関係・ビルドコマンドはそちらに記載）。

---

## 📁 プロジェクト構成

```
markdown/
├── app-shell.html          # frontend shell (HTML+CSS); app logic lives in src/app.js
├── src/
│   ├── main.js            # entry point bundled by esbuild (import order = execution order)
│   ├── app.js             # assembly root (// @ts-check): app-level state, wiring of the modules below, init
│   ├── log.js             # logging & diagnostics: ring buffer, global error capture, debug tags (window.MDEX_LOG / __mdex)
│   ├── i18n.js            # 17-language UI strings (pure data, ES module export)
│   ├── i18n/index.mjs     # current-language state + t() (getLang / setCurLang / RTL_LANGS)
│   ├── menu/index.mjs    # native-menu action dispatcher (createMenuDispatcher)
│   ├── core/*.mjs         # pure-logic modules with no DOM / global access (paths, html, latex, wikilink, undo-budget, img-ref)
│   ├── editor/*.mjs      # editor-side modules (edit helpers; nav history + undo stack + replaceRange)
│   ├── session/drafts.mjs  # draft/session autosave (IndexedDB + localStorage fallback; createDraftStore)
│   ├── tabs/index.mjs     # documents/tabs: open, save, save-as, close confirm, examples (createTabModule)
│   ├── workspace/index.mjs  # folder sidebar / vault index / backlinks panel (createWorkspace)
│   ├── sync/*.mjs        # editor↔preview sync: scroll sync = timing + policy (pure state machine) + geometry + wiring (index.mjs); click-to-locate (click.mjs)
│   ├── render/*.mjs       # rendering: main pipeline + mermaid (index.mjs), preview virtualization, BibTeX citations
│   ├── ui/*.mjs           # UI helpers (toast, dom, swallow, image viewer, font zoom)
│   ├── ai/index.mjs       # AI assist panel (createAiModule(ctx): ~1000 lines, deps passed in explicitly)
│   ├── export/*.mjs       # export pipelines: LaTeX, HTML↔Markdown, vector PDF (createXxx(deps))
│   ├── help.js            # help-document data (HELP_STRINGS + SK/sc/CITE_HELP_*, window.HELP_DATA)
│   ├── cm-entry.js        # CodeMirror 6 API surface → window.CM (bundled to vendor/codemirror.js by `npm run build:cm`)
│   ├── globals.d.ts       # vendor / Window type declarations for type-checking
│   ├── cm-globals.d.ts    # window.CM typed from the @codemirror/* packages
│   └── app-types.d.ts     # shared app types (editor adapter, search marks, …)
├── tsconfig.json           # type-check config (npm run typecheck)
├── tsconfig.strict.json  # strict のホワイトリスト（純ロジックモジュールはすでに `strict: true` で検査済み）
├── tools/
│   ├── fetch-vendor.mjs    # one-time: download deps into vendor/ + integrity lock (online only here)
│   ├── build-codemirror.mjs  # bundle @codemirror/* into vendor/codemirror.js, applying the patches declared in cm-patches.mjs (`--check` verifies byte-for-byte)
│   ├── build-html.mjs      # bundle src/ (esbuild, entry src/main.js) + inline vendor into dist/index.html (KaTeX fonts → base64)
│   ├── e2e.mjs             # end-to-end runner (`npm run test:e2e`); e2e-browser.mjs picks Chromium / WebKit; the scripts are test-*.mjs
│   └── test-pure.mjs       # frontend unit tests + engineering guards (`npm test`); test-sync-policy.mjs covers the scroll-sync state machine
├── dist/index.html         # build output: self-contained single file (Tauri frontendDist)
├── vendor/                 # vendored third-party libs + integrity.json (committed; fetched by tools/fetch-vendor.mjs)
├── package.json            # @tauri-apps/cli + typescript(dev) + esbuild + playwright-core + scripts
└── src-tauri/
    ├── Cargo.toml          # tauri 2 + dialog / single-instance / log plugins + encoding_rs
    ├── build.rs            # tauri_build::build()
    ├── tauri.conf.json     # 1200×750 window, strict CSP, icons, .md association, menu hooks
    ├── capabilities/default.json
    ├── icons/              # full icon set from `cargo tauri icon`
    └── src/                # lib.rs (assembly: `run()`) + 9 modules: path_guard, fsx, state, windows, files, wiki, menu, ai, logging
```

---

## 🎨 カスタマイズ

| 変更内容 | 場所 |
| --- | --- |
| アプリ名 / Bundle ID | `src-tauri/tauri.conf.json` → `productName` / `identifier` |
| ウィンドウサイズ | `tauri.conf.json` → `app.windows[0]`（既定 1200×750） |
| アイコン | ソース画像を差し替えて `npm run icon` |
| テーマカラー / フォント | `app-shell.html` 先頭の `:root` CSS 変数 |
| メニュー項目 | `src-tauri/src/menu.rs` の `build_menu()` |
| UI 文字列 / ヘルプ | `src/app.js` の `I18N` / `HELP_STRINGS` |
| 依存関係のバージョン | `tools/fetch-vendor.mjs` 先頭の `VERSIONS`（その後 `npm run fetch -- --force`） |

---

## 📄 ライセンス

本プロジェクト自身のコードは **Apache License 2.0** でオープンソースです。

サードパーティコンポーネント：本プロジェクトは一部のサードパーティコンポーネント（marked、KaTeX、highlight.js、DOMPurify、jsPDF、html2canvas-pro、turndown、mermaid、@retorquere/bibtex-parser、Tauri など）を使用しています。それぞれの著作権およびライセンス表記は該当ソースファイルを参照してください。これらのコンポーネントはそれぞれ MIT、BSD-3-Clause、Apache-2.0、MPL-2.0 などのオープンソースライセンスに従います。

配布要件：Apache-2.0 ライセンスに基づき、本プロジェクトを再配布する場合は LICENSE および NOTICE ファイルを保持してください。ソースファイルを改変した場合は、該当ファイルに明確にその旨を記載してください。

---

## 📬 連絡先

問題やご提案はこちらまで: **fw@spinss.cn**
