<details>
<summary><b>🌐 Хэл: Монгол (Кирилл)</b> — өөр хэл сонгохын тулд дарна уу</summary>

[English](README.md) · [简体中文](README.zh-CN.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Português](README.pt.md) · [Italiano](README.it.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [العربية](README.ar.md) · [हिन्दी](README.hi.md) · [ਪੰਜਾਬੀ](README.pa.md) · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md) · [اردو](README.ur.md) · **[Монгол (Кирилл)](README.mn.md)**

</details>


# MDeX v3.0.0 (macOS · Windows · Linux · Tauri v2)

> **MDeX** · "em-dex" (/ˌemˈdɛks/) гэж дуудна — M үсгийн дараа "dex" гэж бичигдсэн, хоёр үе бүхий үг.

**нууцлал болон AI туслалцаанд** төвлөрсөн олон хэл дээрх Markdown уншигч ба засварлагч. Файл бүр орон нутагдаа боловсрууллагддаг — **анхдагч байдлаар сүлжээгүй, байршуулалтгүй, үүлэн синкгүй, зар сурталчилгаагүй, телеметригүй**; атом (гэмтлээс хамгаалсан) хадгалалт нь осол эсвэл цахилгаан тасралтад өгөгдөл алдагдахуургүй болгодог. v2.0-ээс хойш MDeX нь заавал биш AI-н тусламжтай засварлах боломжийг мөн санал болгодог — бөгөөд бүрэн офлайн хэвээр байж чадна: орон нутгийн загвар (жишээ нь Ollama) интернет шаарддаггүй; зөвхөн онлайн AI үйлчилгээ (OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi гэх мэт) л хүсэлт илгээх бөгөөд зөвхөн та тохируулж өдөөсөн үед.

- Нэг бие даасан HTML фронтэнд (Vue / React байхгүй); Tauri v2 зөвхөн үндсэн биерүүг (цонх, цэс, файлын диалог) хангана.
- **Ажиллах үеийн сүлжээний хүсэлт байхгүй**: `marked` / `KaTeX` / `highlight.js` / `DOMPurify` / `mermaid` / `jsPDF` / `html2canvas-pro` / `turndown` / `@retorquere/bibtex-parser` болон бүх KaTeX woff2 фонт нь нэг `index.html` дотор шингээгдсэн / base64-д суулгасан.
- `.md` / `.markdown` / `.html` дэмждэг; үндсэн `.md` нээгчээр тохируулж болно — давхар дарж нээдэг.


---

## 🌐 Хэлүүд

Интерфейс **17 хэлээр** ирдэг: English, 简体中文, Français, Deutsch, Español, Português, Italiano, Русский, 日本語, 한국어, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл).

- Хэрэгслийн мөрний хэлний цэснээс хэзээд сэлгэж болно; таных сонголт сэшвүүд дунд хадгалагдана.
- **Араб болон Урду хэл баруунаас зүүн тийш (RTL)** автоматаар харагдана — биеийн бичвэр, гарчиг, жагсаалтын тэмдэгт, бүхэл хэрэгслийн мөр баруун тийш ог оглуулна; шингээсэн кодын блокууд, LaTeX математик, англи нэр томьёо болон хувилбарын дугаар зүүнээс баруун тийш хэвээрээ, ог оглуулагдахгүй.
- Энэхүү README нь өөрөө бүх 17 хэл рүү орчуулагдсан — энэ хуудасны хамгийн дээр байрлах сонгогчоос ашиглана уу.

---

## ✨ Боломжууд

- **Олон таб + олон цонх**: нэгэн зэрэг хэд хэдэн файл нээх; хадгалагдаагүй өөрчлөлтүүд цэгээр тэмдэглэгдэж, хаахын өмнө асууна; табыг хаахын тулд дунд дарна. `.md`-г давхар дарвал өөрийн гэсэн цонх нээгдэнэ (файл бүрд нэг цонх); аль нээлттэй файлыг давхар дарвал дахин нээхийн оронд **тэр цонх руу фокус хийнэ**.
- **Амьдралтай хуваагдсан урьдчилан харах**: хуваагчийг чирж хэмжээг өөрчилнө; хэрэгслийн мөрний товч Хуваагдсан / Засварлагч / Урьдчилан харах гэж ээлжилнэ.
- **Дарж-байрлуулах**: засварлагч дотор дарж урьдчилан харахыг гүйлгэнэ; урьдчилан харах дотор дарж засварлагч дахь курсорыг үсэрнэ.
- **Хайж бүхэлд нь сольих**: олж, нэгийг буюу бүгдийг сольих, тааралдсан тоог харуулна.
- **Математик**: шугаман `$…$` ба блок `$$…$$` (бас `\(...\)`, `\[...\]`), KaTeX-ээр дүрслэгдэнэ; урт тэгшитгэл оператор дээр мөрлүүд эсвэл автоматаар жижигрэнэ.
- **Кодын өнгө оруулалт**: хэл нь автоматаар танигдана; том баримтууд зөөлөн хэвээр үлдэхийн тулд viewport-аар дахин өнгө оруулна.
- **Mermaid диаграмм**: ` ```mermaid ` блок нь урсгал зураг / дараалал / класс / төлөв / Гантт / бөөнөөр зэрэг болон харагдана; диаграм дээр дарж бие даасан томруулах/шилжүүлэх/бүтэн дэлгэцийн харагдацын цонхыг нээж, засварлах үед шууд шинэчлэгдэнэ.
- **Зураг**: нааж / буулгаж / сонгож — баримтын хажууд `<файлыннэр>_images/` фолдерт цэвэр харьцангуй лавлагаатайгаа хадгалагдана (инлайн base64 байхгүй); ноорог нь хадгалах үед шилжүүлэгдэх түр фолдер ашиглана; «Өөрөөр хадгалах» зургуудыг зорилтот руу флэт болгоно; анхдагч байдлаар голдоо ирдэг.
- **Фонтын томруулалт**: засварлагч болон урьдчилан харах фонтыг бие даан томруул (−/хувь/+ удирдлага, эсвэл `⌘/Ctrl + =/−/0`); дахин ажиллуулахад хадгалагдана.
- **Хүснэгт**: GFM хүснэгтүүд; нарийн хүснэгтүүд агуулгад голдоо ирдэг, өргөн нь хэв хэрэгсэхгүйгээр хэвтээгээр гүйлгэгдэнэ.
- **Эшлэл (BibTeX)**: `[@key]` / `\cite{key}` бичигдэх, тоон хэв маяг; төгсгөлд нь References жагсаалт бий болно, бичвэр доторх `[n]` болон оролтын хооронд хоёр чиглэлийн үсрэлттэй; шингээсэн ` ```bibtex ` блок эсвэл тусад нь ачаалсан `.bib` дэмжинэ.
- **HTML дэмжлэг**: `.html` файлуудыг дүрслэхэд нээж болно; HTML болон Markdown хооронд хөрвүүлнэ.
- **Загвар / хэл**: бараан / гэгээтэй, **17 UI хэл** (English, 简体中文, Français, Deutsch, Español, Português, Italiano, Русский, 日本語, 한국어, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл) — Араб болон Урду автоматаар баруунаас зүүн тийш).
- **Автомат ноорог**: агуулга тогтмол хадгалагдаж, гэнэтийн хаагдсан / нуралтын дараа сэргээгдэнэ.
- **Үгийн тоо**: статус мөр нь тэмдэгт / мөр / үгийг амьдралтай харуулна, мөн одоогийн мөр, баганыг харуулна.
- **Чирж-авчрах**: `.md` файлыг цонхон дээр буулгаж нээж болно; зураг буулгаж оруулна.
- **Экспорт**: Markdown / HTML / PDF (вектор) / LaTeX хэлбэрээр хадгална.
- **Текстний өнгө**: багажны самбар сонголтыг `<span style="color:…">`-д орооно.
- **AI-н тусламжтай засварлах**: текст сонгоод `⌘/Ctrl + J` (эсвэл хэрэгслийн мөрний товч) дарж AI-д үгийг сайжруулах, өргөтгөх эсвэл өнгө аясыг сольихыг даалгана; онлайн үйлчилгээ (OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi гэх мэт) болон Ollama шиг орон нутгийн загвар дээр бүрэн офлайн ажилладаг; үр дүн нь эхийг сольохоос өмнө урьдчилан харагдана, API түлхүүр зөвхөн орон нутагтаа хадгалагдана.
- **Буцах / Урагш**: баримт ба курсорын байрлалын нэгдмэл түүх;◀ ▶ товч, `Alt+←/→`.
- **Холбоос дагах**: урьдчилан харах дотор холбоос даран зорьтыг шинэ табед нээнэ (http системийн хөтөч дотор); одоогийн баримт солигдохгүй.

---

## 📦 Суулгац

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

## ⌨️ Богино товчлуурууд

macOS дээр `⌘`, Windows / Linux дээр `Ctrl` ашиглана.

| Богино товчлуур | Үйлдэл |
| --- | --- |
| `⌘/Ctrl + N` | Шинэ |
| `⌘/Ctrl + O` | Файл нээх |
| `⌘/Ctrl + S` | Хадгалах |
| `⌘/Ctrl + Shift + S` | Өөрөөр хадгалах |
| `⌘/Ctrl + W` | Таб хаах |
| `⌘/Ctrl + Shift + W` | Цонх хаах |
| `⌘/Ctrl + F` | Хайх |
| `⌘/Ctrl + H` | Сольих |
| `⌘/Ctrl + B` / `I` / `E` | Бүдүүн / Налуу / Шугаман код |
| `⌘/Ctrl + K` | Холбоос оруулах |
| `Tab` | 2 зайгаар догол мөр |
| `Alt/Option + чирэх` | Тэгш өнцөгт (багана) сонгох |
| `Alt/Option + Shift + ←↑↓→` | Багана сонголтыг өргөтгөх |
| `Esc` | Багана сонголтыг цуцлах |
| `⌘/Ctrl + =/−/0` | Хамгийн сүүлд дарсан самбар (засварлагч эсвэл урьдчилан харах)-г томруулах: томруулах / жижиглэх / сэргээх |
| `⌘/Ctrl + J` | AI-н тусламжтай засварлах |

> Олон цонх нээлттэй үед богино товчлуурууд зөвхөн фокус хийсэн цонхонд нөлөөлнө. Зураг үзэх цонх нээлттэй үед `⌘/Ctrl + =/−/0` нь зургийг томруулна.

---

## 📝 Товч мэдээллийн хуудас

**Markdown**: гарчиг `# / ## / ###`, бүдүүн `**text**`, налуу `*text*`, дундуураа зураастай `~~text~~`, шугаман код `` `code` ``, кодын блокууд (гурван backtick, хэлний сонголттой эсвэл үгүй), ишлэл `> text`, жагсаалт `- / 1.`, даалгаврын жагсаалт `- [ ] / - [x]`, холбоос `[text](url)`, зураг `![alt](url)`, хуваагч `---`, хүснэгт `| A | B |`.

**Математик**: шугаман `$E = mc^2$`; блок `$$\int_0^1 x\,dx$$` (мөрөнд хамаарч болно). LaTeX бичигдэх хэв маяг ашигладаг, KaTeX-ээр дүрслэгдэнэ; кодын блок доторх `$` нь математик тусгаарлагч байдлаар үзэхгүй. `align` / `aligned`, матриц, `cases` болон бусад нийтлэг орчнуудыг дэмждэг.

**Эшлэлүүд**: бичвэрт `[@key]` эсвэл `[@a; @b]` бичнэ (LaTeX-д нийцтэй `\cite{key}`), номын санг ` ```bibtex ` блокоор шингээх эсвэл "Refs" товчоор `.bib` ачаална. Төгсгөлд нь References жагсаалт бий болно; бичвэр доторх `[n]` дээр дарж болно.

---

## 📤 Экспорт

"Экспорт"-г дарж форматаа сонгоно уу:

- **Markdown (.md)**: эх файлын хуулбарыг (түүний дурдсан зурагтуудын хамт) хадгална; одоогийн таб нь анхны файл дээрээ үлдэнэ.
- **HTML (.html)**: биеэ даасан HTML ба CSS + кодын өнгө оруулалт шингээгдсэн; математик нь `$…$` бичвэрээр хадгалагдаж, шингээсэн KaTeX-ээр автоматаар дүрслэгдэнэ.
- **PDF вектор**: системийн хэвлэх диалог, вектор гаралт, ямар ч хэмжээсэнд тод. "Save as PDF"-г сонгоно уу.
- **LaTeX (.tex)**: эмхэтгэгдэх боломжтой `.tex` эх рүү хөрвүүлэгдэнэ (documentclass болон багцуудтай; математик хэвээрээ). Нэг хувь экспортлоно.

---

## 🔒 Офлайн болон аюулгүй байдал

- **Ажиллах үеийн сүлжээний хүсэлт байхгүй.** Бүтээгдэхүүний гаралт `dist/index.html` өөрийгөө шалгасан: `src=` / `href=` / `url()` / `@import` гадаад холбоос байхгүй.
- Хатуу CSP (зөвхөн орон нутгийн IPC, WAN байхгүй); бүх файл орон нутагдаа уншигдах/бичигдэх бөгөөд юу ч байршуулдаггүй.
- Шалгах: Wi-Fi-г унтрааж / кабелийг салгаад ажиллуулна уу — математик, зураг, кодын өнгө оруулалт, Mermaid бүгд ажиллах болно.
- `dist/index.html` нь约 хэдэн арван `https://github.com/…` мөрүүдийг харуулсаар байна; эдгээр нь бүгд `marked` / `highlight.js` зэрэгийн **лицензийн / эхийн тайлбар** дотор байрладаг — **хэзээ ч хүсэлт өдөөдөггүй** энгийн бичвэр; нээлттэй эхийн лицензүүдийг хүндэтгэх үүднээс хэвээр үлдээсэн.

---

## 🛠️ Эх кодоос эмхэтгэх

Эх код: <https://github.com/fwzheng/mdex>. Эмхэтгэх зааврыг репозиторий дотроос дага (суулгалт, хамаарал, тушаалууд тэнд бичигдсэн)。

---

## 📁 Төслийн бүтэц

```
markdown/
├── app-shell.html          # фронтэнд бүрхүүл (HTML+CSS); аппын логик src/app.js-д байна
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
├── tsconfig.json           # төрлийн шалгалтын тохиргоо (npm run typecheck)
├── tsconfig.strict.json  # strict цагаан жагсаалт (цэвэр модулиуд аль хэдийн `strict: true`-ээр шалгагдсан)
├── tools/
│   ├── fetch-vendor.mjs    # one-time: download deps into vendor/ + integrity lock (online only here)
│   ├── build-codemirror.mjs  # bundle @codemirror/* into vendor/codemirror.js, applying the patches declared in cm-patches.mjs (`--check` verifies byte-for-byte)
│   ├── build-html.mjs      # bundle src/ (esbuild, entry src/main.js) + inline vendor into dist/index.html (KaTeX fonts → base64)
│   ├── e2e.mjs             # end-to-end runner (`npm run test:e2e`); e2e-browser.mjs picks Chromium / WebKit; the scripts are test-*.mjs
│   └── test-pure.mjs       # frontend unit tests + engineering guards (`npm test`); test-sync-policy.mjs covers the scroll-sync state machine
├── dist/index.html         # бүтээгдэхүүний гаралт: бие даасан нэг файл (Tauri frontendDist)
├── vendor/                 # татаж авах кэш + integrity.json
├── package.json            # @tauri-apps/cli + typescript(dev) + esbuild + playwright-core + скриптүүд
└── src-tauri/
    ├── Cargo.toml          # tauri 2 + dialog / single-instance / log plugins + encoding_rs
    ├── build.rs            # tauri_build::build()
    ├── tauri.conf.json     # 1200×750 цонх, хатуу CSP, icon-ууд, .md холбоо, цэсний hook
    ├── capabilities/default.json
    ├── icons/              # `cargo tauri icon`-оос бүрэн icon олонлог
    └── src/                # lib.rs (assembly: `run()`) + 9 modules: path_guard, fsx, state, windows, files, wiki, menu, ai, logging
```

---

## 🎨 Өөрчлөлт хийх

| Өөрчлөх | Хаана |
| --- | --- |
| Аппын нэр / Bundle ID | `src-tauri/tauri.conf.json` → `productName` / `identifier` |
| Цонхны хэмжээ | `tauri.conf.json` → `app.windows[0]` (анхдагч 1200×750) |
| Icon-ууд | эх зургийг солиод, дараа нь `npm run icon` |
| Загварын өнгө / фонт | `app-shell.html`-ийн дээрх `:root` CSS хувьсагчууд |
| Цэсний зүйлс | `src-tauri/src/menu.rs` дахь `build_menu()` |
| UI бичвэрүүд / тусламжийн баримт | `src/app.js` дахь `I18N` / `HELP_STRINGS` |
| Хамаатлагийн хувилбарууд | `tools/fetch-vendor.mjs`-ийн дээрх `VERSIONS` (дараа нь `npm run fetch -- --force`) |

---

## 📄 Лиценз

Тус проектын өөрийн код нь **Apache License 2.0**-ийн дор нээлттэй.

Гуравдагч талын бүрэлдэхүүн: Энэ проект зарим гуравдагч талын бүрэлдэхүүн (үүнд marked, KaTeX, highlight.js, DOMPurify, jsPDF, html2canvas-pro, turndown, mermaid, @retorquere/bibtex-parser болон Tauri гэх мэт боловч зөвхөн эдгээрээр хязгаарлагдахгүй) ашигладаг; тэдгээрийн зохиогчийн эрх болон лицензийн мэдэгдэл тус бүрийн эх файлд нарийвчлагдсан байгаа. Эдгээр бүрэлдэхүүн нь тус тус MIT, BSD-3-Clause, Apache-2.0, MPL-2.0 зэрэг нээлттэй эхийн лицензийн дор тархдаг.

Түгээлтийн шаардлага: Apache-2.0 лицензийн дагуу энэ проектыг дахин түгээх үед LICENSE болон NOTICE файлуудыг хадгалах шаардлагатай; хэрвээ та эх файлыг өөрчилсөн бол холбогдох файлд өөрчлөлтийг тодорхой тэмдэглэх ёстой.

---

## 📬 Холбоо

Асуудал эсвэл санал хүсэлтийн хувьд: **fw@spinss.cn**
