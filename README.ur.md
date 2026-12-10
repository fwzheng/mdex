<details>
<summary><b>🌐 زبان: اردو</b> — کسی اور زبان کے لیے کلک کریں</summary>

[English](README.md) · [简体中文](README.zh-CN.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Português](README.pt.md) · [Italiano](README.it.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [العربية](README.ar.md) · [हिन्दी](README.hi.md) · [ਪੰਜਾਬੀ](README.pa.md) · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md) · **[اردو](README.ur.md)** · [Монгол (Кирилл)](README.mn.md)

</details>


# MDeX v3.0.0 (macOS · Windows · Linux · Tauri v2)

> **MDeX** · تلفظ "em-dex" (/ˌemˈdɛks/) — حرف M کے بعد "dex"، دو حصے۔

**رازداری اور AI مدد** پر مرکوز ایک کثیراللسان Markdown ریڈر اور ایڈیٹر۔ ہر فائل مقامی طور پر پروسیس ہوتی ہے — **بہ طورِ طریقہ کوئی نیٹ ورک نہیں، کوئی اپ لوڈ نہیں، کوئی کلاؤڈ سنک نہیں، بغیر اشتہارات، بغیر ٹیلی میٹری**؛ ایٹمک (کریش پروف) محفوظ کرنے سے کریش یا بجلی کی بندش پر ڈیٹا ضائع نہیں ہوتا۔ v2.0 سے MDeX اختیاری AI کی مدد سے ترمیم بھی پیش کرتا ہے — اور یہ مکمل طور پر آف لائن رہ سکتا ہے: ایک مقامی ماڈل (جیسے Ollama) کو انٹرنیٹ کی ضرورت نہیں؛ صرف ایک آن لائن AI سروس (OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi وغیرہ) ہی درخواست بھیجتی ہے، اور وہ بھی تب جب آپ اسے ترتیب دیں اور چلائیں۔

- ایک واحد خود کفیل HTML فرنٹ اینڈ (کوئی Vue / React نہیں)؛ Tauri v2 صرف نیٹو شیلی فراہم کرتا ہے (ونڈوز، مینیوز، فائل ڈائیلاگز)۔
- **زیرو رن ٹائم نیٹ ورک درخواستیں**: `marked` / `KaTeX` / `highlight.js` / `DOMPurify` / `mermaid` / `jsPDF` / `html2canvas-pro` / `turndown` / `@retorquere/bibtex-parser` اور تمام KaTeX woff2 فونٹس ایک واحد `index.html` میں اِن لائن / base64-ایمبیڈڈ ہیں۔
- `.md` / `.markdown` / `.html` کی سپورٹ؛ بطور ڈیفالٹ `.md` ہینڈلر سیٹ کیا جا سکتا ہے — کھولنے کے لیے ڈبل کلک کریں۔

> ان کے لیے موزوں ہے: **تحقیق / انٹرانیٹس / رازداری کا تحفظ** کے منظرنامے۔ کوئی اشتہارات نہیں، کوئی ٹیلی میٹری نہیں، کوئی ڈیٹا اپ لوڈ نہیں۔

---

## 🌐 زبانیں

انٹرفیس **17 زبانوں** میں دستیاب ہے: English, 简体中文, Français, Deutsch, Español, Português, Italiano, Русский, 日本語, 한국어, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл)۔

- ٹول بار کے زبان مینو سے کسی بھی وقت تبدیل کریں؛ آپ کا انتخاب سیشنز میں یاد رکھا جاتا ہے۔
- **عربی اور اردو خود بخود دائیں سے بائیں (RTL) رینڈر ہوتی ہیں** — باڈی ٹیکسٹ، ہیڈنگز، لسٹ مارکرز اور پورا ٹول بار دائیں طرف مرر ہو جاتا ہے؛ ایمبیڈڈ کوڈ بلاکس، LaTeX ریاضی، انگریزی اصطلاحات اور ورژن نمبرز بائیں سے دائیں رہتے ہیں، کبھی مرر نہیں ہوتے۔
- یہ README خود 17 زبانوں میں ترجمہ ہو چکا ہے — اس صفحے کے بالائی حصے میں موجود سلیکٹر استعمال کریں۔

---

## ✨ خصوصیات

- **ملٹی ٹیب + ملٹی ونڈو**: متعدد فائلیں ایک ساتھ کھولیں؛ غیر محفوظ شدہ تبدیلیاں ایک نقطہ سے نمایاں ہوتی ہیں، اور بند کرنے سے پہلے آپ سے پوچھا جاتا ہے؛ ٹیب بند کرنے کے لیے مڈل کلک کریں۔ کسی `.md` فائل کو ڈبل کلک کرنے سے اس کی اپنی ونڈو کھل جاتی ہے (ہر فائل کے لیے ایک ونڈو)؛ پہلے سے کھلی ہوئی فائل کو ڈبل کلک کرنے سے اسے دوبارہ کھولنے کے بجائے **اس ونڈو پر فوکس ہو جاتا ہے**۔
- **لائیو اسپلٹ پریویو**: سائز تبدیل کرنے کے لیے ڈیوائیڈر کو کھینچیں؛ ٹول بار بٹن Split / Editor / Preview کے درمیان چکر لگاتا ہے۔
- **کلک ٹو پوزیشن**: پریویو کو اسکرول کرنے کے لیے ایڈیٹر میں کلک کریں؛ ایڈیٹر میں کرسر جمپ کرنے کے لیے پریویو میں کلک کریں۔
- **تلاش و تبدیلی**: تلاش کریں، ایک یا تمام کو تبدیل کریں، میچ کاؤنٹ کے ساتھ۔
- **ریاضی**: اِن لائن `$…$` اور بلاک `$$…$$` (نیز `\(...\)`, `\[...\]`)، KaTeX کے ذریعے رینڈر ہوتے ہیں؛ طویل مساواتیں آپریٹرز پر لپٹتی ہیں یا خود کار طور پر سکڑ جاتی ہیں۔
- **کوڈ ہائی لائٹنگ**: زبان خود کار طور پر تسلیم ہوتی ہے؛ بڑے دستاویزات نرم رہنے کے لیے ویو پورٹ کے لحاظ سے لیزی ہائی لائٹ ہوتے ہیں۔
- **Mermaid ڈایاگرام**: ایک ` ```mermaid ` بلاک فلو چارٹ / سیکوینس / کلاس / اسٹیٹ / گینٹ / پائی وغیرہ کے طور پر رینڈر ہوتا ہے؛ ڈایاگرام پر کلک کریں تو ایک خود کفیل زوم/پین/فل اسکرین ویور ونڈو کھلتی ہے جو ترمیم کے ساتھ لائیو اپ ڈیٹ ہوتی ہے۔
- **تصاویر**: پیسٹ / ڈراپ / منتخب کریں — دستاویز کے بجانب `<فائلنام>_images/` فولڈر میں محفوظ ہوتی ہیں، صاف نسبتی حوالے کے ساتھ (کوئی اِن لائن base64 نہیں); ڈرافٹ عارضی فولڈر استعمال کرتے ہیں جو محفوظ کرنے پر منتقل ہوتا ہے; «بطور محفوظ کریں» تصاویر کو ہدف میں فلیٹ کرتا ہے; ڈیفالٹ طور پر مرکز میں۔
- **فونٹ زوم**: ایڈیٹر اور پیش نظارہ فونٹس کو آزادانہ طور پر زوم کریں (−/فیصد/+ کنٹرول، یا `⌘/Ctrl + =/−/0`); دوبارہ شروع ہونے پر برقرار رہتا ہے۔
- **ٹیبلز**: GFM ٹیبلز؛ تنگ ٹیبلز مواد کے حساب سے مرکز میں ہوتے ہیں، چوڑے ٹیبلز بغیر کٹائی کے افقی طور پر اسکرول ہوتے ہیں۔
- **حوالہ جات (BibTeX)**: `[@key]` / `\cite{key}` نحو، نمبری انداز؛ آخر میں References فہرست بنائی جاتی ہے، جس میں اِن ٹیکسٹ `[n]` اور اندراج کے درمیان دو طرفہ جمپس ہوتے ہیں؛ ایمبیڈڈ ` ```bibtex ` بلاک یا الگ سے لوڈ کی گئی `.bib` کی سپورٹ۔
- **HTML سپورٹ**: رینڈرنگ کے لیے `.html` فائلیں کھولیں؛ HTML اور Markdown کے درمیان تبدیلی کریں۔
- **تھیم / زبان**: ڈارک / لائٹ، **17 UI زبانیں** (English, 简体中文, Français, Deutsch, Español, Português, Italiano, Русский, 日本語, 한국어, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл) — عربی اور اردو خود کار طور پر دائیں سے بائیں)۔
- **آٹو ڈرافٹ**: مواد وقتاً فوقتاً محفوظ کیا جاتا ہے اور غیر متوقع بند / کریش کے بعد بحال کیا جاتا ہے۔
- **لفظ گنتی**: اسٹیٹس بار حروف / لائنز / الفاظ لائیو دکھاتا ہے، نیز موجودہ قطار اور کالم۔
- **ڈریگ اینڈ ڈراپ**: `.md` فائل کو ونڈو پر ڈراپ کریں تاکہ وہ کھل جائے؛ تصویر داخل کرنے کے لیے اسے ڈراپ کریں۔
- **ایکسپورٹ**: بطور Markdown / HTML / PDF (ویکٹر) / LaTeX محفوظ کریں۔
- **متن کا رنگ**: ٹول بار کی پلیٹ انتخاب کو `<span style="color:…">` میں لپیٹتی ہے۔
- **AI کی مدد سے ترمیم**: کچھ متن منتخب کریں اور `⌘/Ctrl + J` دبائیں (یا ٹول بار کا بٹن) تاکہ AI اسے بہتر بنا دے، پھیلائے یا اس کا لہجہ بدل دے؛ یہ آن لائن سروسز (OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi وغیرہ) اور مکمل آف لائن استعمال کے لیے Ollama جیسے مقامی ماڈل کے ساتھ کام کرتا ہے؛ نتیجہ اصل کو بدلنے سے پہلے پیش نظارہ میں دکھائی دیتا ہے، اور API کلید صرف مقامی طور پر محفوظ ہوتی ہے۔
- **پیچھے / آگے**: دستاویزات و کرسر مقامات کی متفقہ تاریخ؛◀ ▶ بٹن، `Alt+←/→`۔
- **ربط کھولیں**: پیش نظارہ میں ربط پر کلک کرنے سے ہدف نئی ٹیب میں کھلتا ہے (http سسٹم براؤزر میں)؛ موجودہ دستاویز تبدیل نہیں ہوتی۔

---

## 📦 انسٹالیشن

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

## ⌨️ شارٹ کٹس

macOS پر `⌘`، Windows / Linux پر `Ctrl` استعمال کریں۔

| شارٹ کٹ | عمل |
| --- | --- |
| `⌘/Ctrl + N` | نیا |
| `⌘/Ctrl + O` | فائل کھولیں |
| `⌘/Ctrl + S` | محفوظ کریں |
| `⌘/Ctrl + Shift + S` | بطور محفوظ کریں |
| `⌘/Ctrl + W` | ٹیب بند کریں |
| `⌘/Ctrl + Shift + W` | ونڈو بند کریں |
| `⌘/Ctrl + F` | تلاش |
| `⌘/Ctrl + H` | تبدیل کریں |
| `⌘/Ctrl + B` / `I` / `E` | بولڈ / اٹیلک / اِن لائن کوڈ |
| `⌘/Ctrl + K` | لنک داخل کریں |
| `Tab` | 2 اسپیس انڈینٹ |
| `Alt/Option + drag` | مستطیل (کالم) انتخاب |
| `Alt/Option + Shift + ←↑↓→` | کالم انتخاب کو بڑھائیں |
| `Esc` | کالم انتخاب منسوخ کریں |
| `⌘/Ctrl + =/−/0` | آخری کلک کیے گئے پین (ایڈیٹر یا پیش نظارہ) کو زوم کریں: بڑا / چھوٹا / ری سیٹ |
| `⌘/Ctrl + J` | AI کی مدد سے ترمیم |

> متعدد ونڈوز کھلی ہونے پر، شارٹ کٹس کا اثر صرف فوکس ونڈو پر ہوتا ہے۔ جب تصویر دیکھنے والی ونڈو کھلی ہو، تو `⌘/Ctrl + =/−/0` تصویر کو زوم کرتا ہے۔

---

## 📝 چیٹ شیٹ

**Markdown**: ہیڈنگز `# / ## / ###`، بولڈ `**text**`، اٹیلک `*text*`، اسٹرائیک تھرو `~~text~~`، اِن لائن کوڈ `` `code` ``، کوڈ بلاکس (تگنا بیک ٹکس، اختیاری زبان کے ساتھ)، کوٹ `> text`، لسٹس `- / 1.`، ٹاسک لسٹ `- [ ] / - [x]`، لنک `[text](url)`، تصویر `![alt](url)`، ڈیوائیڈر `---`، ٹیبلز `| A | B |`۔

**ریاضی**: اِن لائن `$E = mc^2$`؛ بلاک `$$\int_0^1 x\,dx$$` (متعدد لائنز پر محیط ہو سکتا ہے)۔ LaTeX نحو استعمال کرتا ہے، KaTeX کے ذریعے رینڈر ہوتا ہے؛ کوڈ بلاکس کے اندر `$` کو ریاضی کے ڈیلمیٹر کے طور پر تسلیم نہیں کیا جاتا۔ `align` / `aligned`، میٹریسز، `cases` اور دیگر عام ماحولیات کی سپورٹ۔

**حوالہ جات**: متن میں `[@key]` یا `[@a; @b]` لکھیں (LaTeX-مطابق `\cite{key}`)، لائبریری کو ` ```bibtex ` بلاک کے ذریعے ایمبیڈ کریں یا "Refs" بٹن کے ذریعے `.bib` لوڈ کریں۔ آخر میں References فہرست بنائی جاتی ہے؛ اِن ٹیکسٹ `[n]` کلک کے قابل ہے۔

---

## 📤 ایکسپورٹ

"برآمد" پر کلک کریں اور ایک فارمیٹ منتخب کریں:

- **Markdown (.md)**: ماخذ فائل کی ایک کاپی (اس کی تصاویر سمیت) محفوظ کرتا ہے؛ موجودہ ٹیب اصل فائل پر ہی رہتا ہے۔
- **HTML (.html)**: خود کفیل HTML، اِن لائن CSS + کوڈ ہائی لائٹنگ کے ساتھ؛ ریاضی بطور `$…$` لٹرل رکھی گئی، اِن لائن KaTeX کے ذریعے خود کار طور پر رینڈر ہوتی ہے۔
- **PDF ویکٹر**: سسٹم پرنٹ ڈائیلاگ، ویکٹر آؤٹ پٹ، کسی بھی زوم پر تیز۔ "Save as PDF" منتخب کریں۔
- **LaTeX (.tex)**: ایک کمپائل کے قابل `.tex` سورس میں تبدیل (documentclass اور پیکجز کے ساتھ؛ ریاضی جیسا ہے ویسا ہی رکھی گئی)۔ ایک کاپی ایکسپورٹ کرتا ہے۔

---

## 🔒 آف لائن اور سیکیورٹی

- **زیرو رن ٹائم نیٹ ورک درخواستیں۔** بلڈ آؤٹ پٹ `dist/index.html` کی خود جانچ ہوتی ہے: کوئی `src=` / `href=` / `url()` / `@import` ایکسٹرنل لنکس نہیں۔
- سخت CSP (صرف مقامی IPC، کوئی WAN نہیں)؛ تمام فائلیں مقامی طور پر پڑھی/لکھی جاتی ہیں، کچھ بھی اپ لوڈ نہیں ہوتا۔
- تصدیق: Wi-Fi بند کریں / کیبل نکالیں اور لانچ کریں — ریاضی، تصاویر، کوڈ ہائی لائٹنگ اور Mermaid سب کام کرتے ہیں۔
- `dist/index.html` میں اب بھی ~ایک درجن `https://github.com/…` سٹرنگز نظر آتے ہیں؛ یہ سب `marked` / `highlight.js` وغیرہ کے **لائسنس / سورس کمنٹس** کے اندر موجود ہیں — یہ خالص متن ہے جو **کبھی بھی درخواست کو متحرک نہیں کرتا**؛ اوپن سورس لائسنسز کی پاسداری کے لیے جوں کا توں چھوڑ دیا گیا ہے۔

---

## 🛠️ سورس سے بنائیں

سورس کوڈ: <https://github.com/fwzheng/mdex>. بیلڈ ہدایات کے لیے ریپوزیٹری دیکھیں (سیٹ اپ، انحصارات اور کمانڈز وہاں دستاویز کردہ ہیں)۔

---

## 📁 پروجیکٹ کا ڈھانچہ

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
├── tsconfig.strict.json  # strict کی اجازت فہرست (خالص ماڈیولز پہلے ہی `strict: true` سے جانچے گئے)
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

## 🎨 کسٹمائزیشن

| تبدیل کرنے کے لیے | کہاں |
| --- | --- |
| ایپ کا نام / Bundle ID | `src-tauri/tauri.conf.json` → `productName` / `identifier` |
| ونڈو کا سائز | `tauri.conf.json` → `app.windows[0]` (ڈیفالٹ 1200×750) |
| آئیکنز | سورس تصویر تبدیل کریں، پھر `npm run icon` |
| تھیم رنگز / فونٹس | `app-shell.html` کے شروع میں `:root` CSS ویری ایبلز |
| مینیو آئٹمز | `src-tauri/src/menu.rs` میں `build_menu()` |
| UI سٹرنگز / ہیلپ دستاویز | `src/app.js` میں `I18N` / `HELP_STRINGS` |
| ڈیپنڈنسی ورژنز | `tools/fetch-vendor.mjs` کے شروع میں `VERSIONS` (پھر `npm run fetch -- --force`) |

---

## 📄 لائسنس

اس پروجیکٹ کا اپنا کوڈ **Apache License 2.0** کے تحت اوپن سورس ہے۔

تھرڈ پارٹی کمپوننٹس: یہ پروجیکٹ کچھ تھرڈ پارٹی کمپوننٹس (جن میں marked، KaTeX، highlight.js، DOMPurify، jsPDF، html2canvas-pro، turndown، mermaid، @retorquere/bibtex-parser اور Tauri وغیرہ شامل ہیں مگر ان تک محدود نہیں) استعمال کرتا ہے؛ ان کے کاپی رائٹ و لائسنس نوٹس متعلقہ سورس فائلوں میں تفصیلاً دیے گئے ہیں۔ یہ کمپوننٹس بالترتیب MIT، BSD-3-Clause، Apache-2.0، MPL-2.0 وغیرہ اوپن سورس لائسنس کے پابند ہیں۔

تقسیم کے تقاضے: Apache-2.0 لائسنس کے مطابق، اس پروجیکٹ کو دوبارہ تقسیم کرتے وقت LICENSE اور NOTICE فائلیں برقرار رکھنا لازمی ہے؛ اگر آپ کوئی سورس فائل ترمیم کرتے ہیں تو متعلقہ فائل میں تبدیلی واضح طور پر درج کریں۔

---

## 📬 رابطہ

مسائل یا تجاویز کے لیے: **fw@spinss.cn**
