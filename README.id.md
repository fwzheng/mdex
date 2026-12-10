<details>
<summary><b>🌐 Bahasa: Bahasa Indonesia</b> — klik untuk memilih bahasa lain</summary>

[English](README.md) · [简体中文](README.zh-CN.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Português](README.pt.md) · [Italiano](README.it.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [العربية](README.ar.md) · [हिन्दी](README.hi.md) · [ਪੰਜਾਬੀ](README.pa.md) · [Tiếng Việt](README.vi.md) · **[Bahasa Indonesia](README.id.md)** · [اردو](README.ur.md) · [Монгол (Кирилл)](README.mn.md)

</details>


# MDeX v3.0.0 (macOS · Windows · Linux · Tauri v2)

> **MDeX** · diucapkan "em-dex" (/ˌemˈdɛks/) — huruf M diikuti "dex", dua suku kata.

Pembaca & editor Markdown multibahasa yang berfokus pada **privasi dan bantuan AI**. Setiap file diproses secara lokal — **secara default tanpa jaringan, tanpa unggahan, tanpa sinkronisasi cloud, tanpa iklan, tanpa telemetri**; penyimpanan atomik (tahan crash) mencegah kehilangan data saat crash atau mati listrik. Sejak v2.0, MDeX juga menawarkan penyuntingan berbantuan AI opsional — dan dapat tetap sepenuhnya offline: model lokal (mis., Ollama) tidak memerlukan internet; hanya layanan AI daring (OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi dll.) yang membuat permintaan, dan hanya saat Anda mengonfigurasinya serta memicunya.

- Frontend HTML mandiri tunggal (tanpa Vue / React); Tauri v2 hanya menyediakan shell native (jendela, menu, dialog file).
- **Nol permintaan jaringan saat runtime**: `marked` / `KaTeX` / `highlight.js` / `DOMPurify` / `mermaid` / `jsPDF` / `html2canvas-pro` / `turndown` / `@retorquere/bibtex-parser` dan semua font woff2 KaTeX di-inline / disematkan sebagai base64 ke dalam satu `index.html`.
- Mendukung `.md` / `.markdown` / `.html`; dapat dijadikan penangan default `.md` — klik ganda untuk membuka.


---

## 🌐 Bahasa

Antarmuka tersedia dalam **17 bahasa**: English, 简体中文, Français, Deutsch, Español, Português, Italiano, Русский, 日本語, 한국어, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл).

- Beralih kapan saja dari menu bahasa di toolbar; pilihan Anda diingat antar-sesi.
- **Arab dan Urdu dirender kanan-ke-kiri (RTL)** secara otomatis — teks badan, heading, penanda daftar, dan seluruh toolbar tercermin ke kanan; blok kode yang disematkan, matematika LaTeX, istilah bahasa Inggris, dan nomor versi tetap kiri-ke-kanan, tidak pernah dicerminkan.
- README ini sendiri diterjemahkan ke dalam semua 17 bahasa — gunakan pemilih di bagian paling atas halaman ini.

---

## ✨ Fitur

- **Multi-tab + multi-jendela**: buka beberapa file sekaligus; perubahan yang belum disimpan ditandai dengan titik, dan Anda ditanya sebelum menutup; klik tengah tab untuk menutupnya. Klik ganda pada `.md` membuka jendelanya sendiri (satu file per jendela); klik ganda pada file yang sudah terbuka **fokus ke jendela tersebut** alih-alih membukanya ulang.
- **Pratinjau belah langsung**: seret pembatas untuk mengubah ukuran; tombol toolbar berputar antara Belah / Editor / Pratinjau.
- **Klik-untuk-posisi**: klik di editor untuk menggulir pratinjau; klik di pratinjau untuk melompatkan kursor di editor.
- **Cari & ganti**: temukan, ganti satu atau semua, dengan jumlah cocok.
- **Matematika**: inline `$…$` dan blok `$$…$$` (juga `\(...\)`, `\[...\]`), dirender oleh KaTeX; persamaan panjang berpindah baris pada operator atau menyusut otomatis.
- **Penyorotan kode**: bahasa dideteksi otomatis; dokumen besar disorot malas berdasarkan viewport agar tetap mulus.
- **Diagram Mermaid**: blok ` ```mermaid ` dirender sebagai flowchart / sequence / class / state / Gantt / pie, dll.; klik diagram untuk membuka jendela penampil mandiri (zoom / pan / layar penuh) yang diperbarui langsung saat Anda menyunting.
- **Gambar**: tempel / jatuhkan / pilih — disimpan ke folder `<namaberkas>_images/` di samping dokumen dengan referensi relatif yang bersih (tanpa base64 inline); draf menggunakan folder temporer yang dimigrasi saat menyimpan; «Simpan Sebagai» meratakan gambar ke target; dipusatkan secara default.
- **Zoom font**: zoom font editor dan pratinjau secara independen (kontrol −/persen/+, atau `⌘/Ctrl + =/−/0`); bertahan saat mulai ulang.
- **Tabel**: tabel GFM; tabel sempit dipusatkan ke konten, tabel lebar digulir horizontal tanpa pemotongan.
- **Kutipan (BibTeX)**: sintaks `[@key]` / `\cite{key}`, gaya numerik; daftar Referensi dibuat di akhir, dengan lompatan dua arah antara `[n]` dalam teks dan entri; mendukung blok ` ```bibtex ` yang disematkan atau `.bib` yang dimuat terpisah.
- **Dukungan HTML**: buka file `.html` untuk rendering; konversi antara HTML dan Markdown.
- **Tema / bahasa**: gelap / terang, **17 bahasa UI** (English, 简体中文, Français, Deutsch, Español, Português, Italiano, Русский, 日本語, 한국어, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл) — Arab dan Urdu otomatis kanan-ke-kiri).
- **Draf otomatis**: konten disimpan secara berkala dan dipulihkan setelah penutupan tak terduga / crash.
- **Hitung kata**: status bar menampilkan karakter / baris / kata secara langsung, plus baris & kolom saat ini.
- **Seret-dan-jatuhkan**: jatuhkan file `.md` ke jendela untuk membukanya; jatuhkan gambar untuk menyisipkannya.
- **Ekspor**: simpan sebagai Markdown / HTML / PDF (vektor) / LaTeX.
- **Warna teks**: palet pada bilah alat membungkus seleksi dalam `<span style="color:…">`.
- **Penyuntingan berbantuan AI**: pilih beberapa teks dan tekan `⌘/Ctrl + J` (atau tombol toolbar) untuk menyempurnakan, memperluas, atau mengganti nada teks oleh AI; bekerja dengan layanan daring (OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi, dll.) dan dengan model lokal seperti Ollama untuk penggunaan sepenuhnya luring; hasilnya dipratinjau sebelum menggantikan yang asli, dan kunci API hanya disimpan secara lokal.
- **Mundur / Maju**: riwayat terpadu lintas dokumen dan posisi kursor; tombol ◀ ▶, `Alt+←/→`.
- **Ikuti tautan**: klik tautan di pratinjau membuka target di tab baru (http di peramban sistem); dokumen saat ini tidak diganti.

---

## 📦 Instalasi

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

## ⌨️ Pintasan

Gunakan `⌘` di macOS, `Ctrl` di Windows / Linux.

| Pintasan | Aksi |
| --- | --- |
| `⌘/Ctrl + N` | Baru |
| `⌘/Ctrl + O` | Buka file |
| `⌘/Ctrl + S` | Simpan |
| `⌘/Ctrl + Shift + S` | Simpan Sebagai |
| `⌘/Ctrl + W` | Tutup tab |
| `⌘/Ctrl + Shift + W` | Tutup jendela |
| `⌘/Ctrl + F` | Cari |
| `⌘/Ctrl + H` | Ganti |
| `⌘/Ctrl + B` / `I` / `E` | Tebal / Miring / Kode inline |
| `⌘/Ctrl + K` | Sisipkan tautan |
| `Tab` | Indentasi 2 spasi |
| `Alt/Option + drag` | Pilihan persegi (kolom) |
| `Alt/Option + Shift + ←↑↓→` | Perluas pilihan kolom |
| `Esc` | Batalkan pilihan kolom |
| `⌘/Ctrl + =/−/0` | Zoom panel terakhir yang diklik (editor atau pratinjau): perbesar / perkecil / reset |
| `⌘/Ctrl + J` | Penyuntingan berbantuan AI |

> Dengan beberapa jendela terbuka, pintasan hanya memengaruhi jendela yang difokuskan. Ketika jendela penampil gambar terbuka, `⌘/Ctrl + =/−/0` memperbesar gambar.

---

## 📝 Lembar contekan

**Markdown**: heading `# / ## / ###`, tebal `**text**`, miring `*text*`, coret `~~text~~`, kode inline `` `code` ``, blok kode (triple backticks, dengan bahasa opsional), kutipan `> text`, daftar `- / 1.`, daftar tugas `- [ ] / - [x]`, tautan `[text](url)`, gambar `![alt](url)`, pembatas `---`, tabel `| A | B |`.

**Matematika**: inline `$E = mc^2$`; blok `$$\int_0^1 x\,dx$$` (dapat mencakup beberapa baris). Menggunakan sintaks LaTeX, dirender oleh KaTeX; `$` di dalam blok kode tidak diperlakukan sebagai pembatas matematika. Mendukung `align` / `aligned`, matriks, `cases` dan environment umum lainnya.

**Kutipan**: tulis `[@key]` atau `[@a; @b]` dalam teks (kompatibel LaTeX `\cite{key}`), sematkan pustaka melalui blok ` ```bibtex ` atau muat `.bib` dengan tombol "Refs". Daftar Referensi dibuat di akhir; `[n]` dalam teks dapat diklik.

---

## 📤 Ekspor

Klik "Ekspor" dan pilih format:

- **Markdown (.md)**: menyimpan salinan berkas sumber (beserta gambar yang dirujuk); tab saat ini tetap pada berkas asli.
- **HTML (.html)**: HTML mandiri dengan CSS yang di-inline + penyorotan kode; matematika dipertahankan sebagai literal `$…$`, dirender otomatis oleh KaTeX yang di-inline.
- **PDF vektor**: dialog cetak sistem, keluaran vektor, tajam pada zoom apa pun. Pilih "Save as PDF".
- **LaTeX (.tex)**: dikonversi ke sumber `.tex` yang dapat dikompilasi (dengan documentclass dan paket; matematika dipertahankan apa adanya). Mengekspor salinan.

---

## 🔒 Luring & keamanan

- **Nol permintaan jaringan saat runtime.** Keluaran build `dist/index.html` diperiksa sendiri: tidak ada tautan eksternal `src=` / `href=` / `url()` / `@import`.
- CSP ketat (hanya IPC lokal, tanpa WAN); semua file dibaca/ditulis secara lokal, tidak ada yang diunggah.
- Verifikasi: matikan Wi-Fi / cabut kabel dan luncurkan — matematika, gambar, penyorotan kode, dan Mermaid semuanya berfungsi.
- `dist/index.html` masih menampilkan sekitar belasan string `https://github.com/…`; semuanya berada di dalam **komentar lisensi / sumber** dari `marked` / `highlight.js` dll. — teks biasa yang **tidak pernah memicu permintaan**; dibiarkan utuh untuk menghormati lisensi open-source.

---

## 🛠️ Build dari sumber

Kode sumber: <https://github.com/fwzheng/mdex>. Ikuti instruksi build di repositori (setup, dependensi, dan perintah didokumentasikan di sana).

---

## 📁 Struktur proyek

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
├── tsconfig.strict.json  # daftar izin strict (modul murni sudah diperiksa dengan `strict: true`)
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

## 🎨 Kustomisasi

| Untuk mengubah | Di mana |
| --- | --- |
| Nama aplikasi / Bundle ID | `src-tauri/tauri.conf.json` → `productName` / `identifier` |
| Ukuran jendela | `tauri.conf.json` → `app.windows[0]` (default 1200×750) |
| Ikon | ganti gambar sumber, lalu `npm run icon` |
| Warna tema / font | variabel CSS `:root` di bagian atas `app-shell.html` |
| Item menu | `build_menu()` di `src-tauri/src/menu.rs` |
| String UI / dokumen bantuan | `I18N` / `HELP_STRINGS` di `src/app.js` |
| Versi dependensi | `VERSIONS` di bagian atas `tools/fetch-vendor.mjs` (lalu `npm run fetch -- --force`) |

---

## 📄 Lisensi

Kode milik proyek ini bersifat open-source di bawah **Apache License 2.0**.

Komponen pihak ketiga: proyek ini menggunakan sejumlah komponen pihak ketiga (termasuk namun tidak terbatas pada marked, KaTeX, highlight.js, DOMPurify, jsPDF, html2canvas-pro, turndown, mermaid, @retorquere/bibtex-parser, dan Tauri, dll.); peringatan hak cipta dan lisensi masing-masing dijabarkan dalam berkas sumber terkait. Komponen-komponen tersebut masing-masing berlisensi MIT, BSD-3-Clause, Apache-2.0, MPL-2.0, dan lisensi sumber terbuka lainnya.

Persyaratan distribusi: berdasarkan lisensi Apache-2.0, mendistribusikan ulang proyek ini wajib menyertakan berkas LICENSE dan NOTICE; jika Anda memodifikasi berkas sumber, Anda harus menandai perubahan secara jelas pada berkas yang bersangkutan.

---

## 📬 Kontak

Untuk masalah atau saran: **fw@spinss.cn**
