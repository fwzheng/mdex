<details>
<summary><b>🌐 Lingua: Italiano</b> — fai clic per scegliere un'altra lingua</summary>

[English](README.md) · [简体中文](README.zh-CN.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Português](README.pt.md) · **[Italiano](README.it.md)** · [Русский](README.ru.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [العربية](README.ar.md) · [हिन्दी](README.hi.md) · [ਪੰਜਾਬੀ](README.pa.md) · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md) · [اردو](README.ur.md) · [Монгол (Кирилл)](README.mn.md)

</details>


# MDeX v3.0.0 (macOS · Windows · Linux · Tauri v2)

> **MDeX** · si pronuncia "em-dex" (/ˌemˈdɛks/) — la lettera M seguita da "dex", due sillabe.

Un lettore ed editor Markdown multilingue focalizzato su **privacy e assistenza AI**. Ogni file viene elaborato localmente — **nessuna rete, nessun caricamento, nessuna sincronizzazione cloud, nessuna pubblicità, nessuna telemetria per impostazione predefinita**; i salvataggi atomici (a prova di crash) evitano la perdita di dati in caso di crash o interruzione di corrente. A partire dalla v2.0, MDeX offre anche la modifica assistita dall'IA opzionale — e può rimanere completamente offline: un modello locale (es. Ollama) non necessita di internet; solo un servizio AI online (OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi, ecc.) effettua una richiesta, e solo quando lo configuri e lo attivi.

- Un singolo frontend HTML autonomo (niente Vue / React); Tauri v2 fornisce solo la shell nativa (finestre, menu, finestre di dialogo file).
- **Zero richieste di rete a runtime**: `marked` / `KaTeX` / `highlight.js` / `DOMPurify` / `mermaid` / `jsPDF` / `html2canvas-pro` / `turndown` / `@retorquere/bibtex-parser` e tutti i font woff2 di KaTeX sono inline / incorporati in base64 in un unico `index.html`.
- Supporta `.md` / `.markdown` / `.html`; può essere impostato come gestore predefinito dei `.md` — doppio clic per aprire.


---

## 🌐 Lingue

L'interfaccia è disponibile in **17 lingue**: English, 简体中文, Français, Deutsch, Español, Português, Italiano, Русский, 日本語, 한국어, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл).

- Cambia in qualsiasi momento dal menu lingua della barra strumenti; la tua scelta viene ricordata tra le sessioni.
- **L'arabo viene reso da destra a sinistra (RTL)** automaticamente — il corpo del testo, le intestazioni, i marcatori delle liste e l'intera barra degli strumenti si riflettono a destra; i blocchi di codice incorporati, la matematica LaTeX, i termini inglesi e i numeri di versione rimangono da sinistra a destra, mai riflessi.
- Questo README è a sua volta tradotto in tutte le 17 lingue — usa il selettore in cima a questa pagina.

---

## ✨ Funzionalità

- **Multi-scheda + multi-finestra**: apri più file contemporaneamente; le modifiche non salvate sono contrassegnate con un puntino e ti viene chiesto prima di chiudere; clic centrale su una scheda per chiuderla. Il doppio clic su un `.md` apre una propria finestra (una finestra per file); il doppio clic su un file già aperto **porta in primo piano quella finestra** invece di riaprirlo.
- **Anteprima affiancata in tempo reale**: trascina il divisore per ridimensionare; il pulsante della barra strumenti alterna Diviso / Editor / Anteprima.
- **Posizionamento con clic**: clicca nell'editor per scorrere l'anteprima; clicca nell'anteprima per spostare il cursore nell'editor.
- **Cerca e sostituisci**: trova, sostituisci uno o tutti, con conteggio delle corrispondenze.
- **Matematica**: inline `$…$` e blocco `$$…$$` (anche `\(...\)`, `\[...\]`), resa da KaTeX; le equazioni lunghe vanno a capo in corrispondenza degli operatori o si riducono automaticamente.
- **Evidenziazione del codice**: linguaggio rilevato automaticamente; i documenti grandi vengono evidenziati in modalità lazy in base all'area visibile per rimanere fluidi.
- **Diagrammi Mermaid**: un blocco ` ```mermaid ` viene reso come flowchart / sequence / class / state / Gantt / pie, ecc.; clicca su un diagramma per aprire una finestra di visualizzazione autonoma (zoom / pan / schermo intero) che si aggiorna in tempo reale mentre modifichi.
- **Immagini**: incolla / trascina / scegli — salvate in una cartella `<nomefile>_images/` accanto al documento con un riferimento relativo pulito (niente base64 in linea); le bozze usano una cartella temporanea migrata al salvataggio; «Salva come» appiattisce le immagini nella destinazione; centrate per impostazione predefinita.
- **Zoom dei caratteri**: ingrandisci i caratteri dell'editor e dell'anteprima indipendentemente (controlli −/percentuale/+, o `⌘/Ctrl + =/−/0`); persiste tra i riavvii.
- **Tabelle**: tabelle GFM; le tabelle strette sono centrate rispetto al contenuto, quelle larghe scorrono orizzontalmente senza tagli.
- **Citazioni (BibTeX)**: sintassi `[@key]` / `\cite{key}`, stile numerico; in fondo viene generato un elenco Riferimenti, con salti bidirezionali tra `[n]` nel testo e la voce; supporta un blocco ` ```bibtex ` incorporato o un `.bib` caricato separatamente.
- **Supporto HTML**: apri file `.html` per la resa; converti tra HTML e Markdown.
- **Tema / lingua**: scuro / chiaro, **17 lingue dell'interfaccia** (中文, English, Français, Deutsch, Русский, Italiano, 日本語, 한국어, Español, Português, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл) — arabo e urdu automaticamente da destra a sinistra).
- **Bozza automatica**: il contenuto viene salvato periodicamente e ripristinato dopo una chiusura / crash imprevisto.
- **Conteggio parole**: la barra di stato mostra caratteri / righe / parole in tempo reale, più riga e colonna correnti.
- **Trascina e rilascia**: rilascia un file `.md` sulla finestra per aprirlo; rilascia un'immagine per inserirla.
- **Esportazione**: salva come Markdown / HTML / PDF (vettoriale) / LaTeX.
- **Colore del testo**: la paletta della barra avvolge la selezione in `<span style="color:…">`.
- **Modifica assistita dall'IA**: seleziona del testo e premi `⌘/Ctrl + J` (o il pulsante della barra strumenti) per far sì che l'IA lo raffini, lo espanda o ne cambi il tono; funziona con servizi online (OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi, ecc.) e con un modello locale come Ollama per un uso completamente offline; il risultato viene visualizzato in anteprima prima di sostituire l'originale, e la chiave API viene memorizzata solo localmente.
- **Indietro / Avanti**: cronologia unificata di documenti e posizioni del cursore; pulsanti ◀ ▶, `Alt+←/→`.
- **Segui i link**: un clic su un link nell'anteprima apre la destinazione in una nuova scheda (http nel browser di sistema); il documento corrente non viene sostituito.

---

## 📦 Installazione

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

## ⌨️ Scorciatoie

Usa `⌘` su macOS, `Ctrl` su Windows / Linux.

| Scorciatoia | Azione |
| --- | --- |
| `⌘/Ctrl + N` | Nuovo |
| `⌘/Ctrl + O` | Apri file |
| `⌘/Ctrl + S` | Salva |
| `⌘/Ctrl + Shift + S` | Salva come |
| `⌘/Ctrl + W` | Chiudi scheda |
| `⌘/Ctrl + Shift + W` | Chiudi finestra |
| `⌘/Ctrl + F` | Trova |
| `⌘/Ctrl + H` | Sostituisci |
| `⌘/Ctrl + B` / `I` / `R` | Grassetto / Corsivo / Codice inline |
| `⌘/Ctrl + K` | Inserisci collegamento |
| `Tab` | Rientro di 2 spazi |
| `Alt/Option + trascina` | Selezione rettangolare (colonna) |
| `Alt/Option + Shift + ←↑↓→` | Estendi selezione colonna |
| `Esc` | Annulla selezione colonna |
| `⌘/Ctrl + =/−/0` | Zoom sull'ultimo riquadro cliccato (editor o anteprima): ingrandisci / riduci / ripristina |
| `⌘/Ctrl + J` | Modifica assistita dall'IA |

> Con più finestre aperte, le scorciatoie interessano solo la finestra in primo piano. Quando la finestra del visualizzatore di immagini è aperta, `⌘/Ctrl + =/−/0` ingrandisce l'immagine.

---

## 📝 Sintassi rapida

**Markdown**: intestazioni `# / ## / ###`, grassetto `**testo**`, corsivo `*testo*`, barrato `~~testo~~`, codice inline `` `codice` ``, blocchi di codice (tre backtick, con linguaggio opzionale), citazione `> testo`, liste `- / 1.`, lista attività `- [ ] / - [x]`, collegamento `[testo](url)`, immagine `![alt](url)`, divisore `---`, tabelle `| A | B |`.

**Matematica**: inline `$E = mc^2$`; blocco `$$\int_0^1 x\,dx$$` (può occupare più righe). Usa la sintassi LaTeX, resa da KaTeX; il `$` all'interno dei blocchi di codice non è trattato come delimitatore matematico. Supporta `align` / `aligned`, matrici, `cases` e altri ambienti comuni.

**Citazioni**: scrivi `[@key]` o `[@a; @b]` nel testo (compatibile con LaTeX `\cite{key}`), incorpora la libreria tramite un blocco ` ```bibtex ` o carica un `.bib` con il pulsante "Refs". In fondo viene generato un elenco Riferimenti; `[n]` nel testo è cliccabile.

---

## 📤 Esportazione

Fai clic su "Esporta" e scegli un formato:

- **Markdown (.md)**: salva una copia del file sorgente (con le immagini riferite); la scheda corrente resta sul file originale.
- **HTML (.html)**: HTML autonomo con CSS inline + evidenziazione del codice; la matematica viene mantenuta come letterale `$…$`, resa automaticamente dal KaTeX inline.
- **PDF vettoriale**: finestra di stampa di sistema, output vettoriale, nitido a qualsiasi zoom. Scegli "Salva come PDF".
- **LaTeX (.tex)**: convertito in sorgente `.tex` compilabile (con documentclass e pacchetti; matematica lasciata invariata). Esporta una copia.

---

## 🔒 Offline e sicurezza

- **Zero richieste di rete a runtime.** L'output di build `dist/index.html` viene auto-verificato: nessun collegamento esterno `src=` / `href=` / `url()` / `@import`.
- CSP rigorosa (solo IPC locale, nessuna WAN); tutti i file vengono letti/scritti localmente, nulla viene caricato.
- Verifica: disattiva il Wi-Fi / scollega il cavo e avvia — matematica, immagini, evidenziazione del codice e Mermaid funzionano tutti.
- `dist/index.html` mostra ancora circa una dozzina di stringhe `https://github.com/…`; queste si trovano tutte all'interno di **commenti di licenza / sorgente** di `marked` / `highlight.js` ecc. — testo semplice che **non attiva mai alcuna richiesta**; lasciati intatti per rispettare le licenze open-source.

---

## 🛠️ Compila dai sorgenti

Codice sorgente: <https://github.com/fwzheng/mdex>. Segui le istruzioni di build nel repository (setup, dipendenze e comandi sono documentati lì).

---

## 📁 Struttura del progetto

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
├── tsconfig.strict.json  # lista bianca strict (moduli puri già verificati con `strict: true`)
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

## 🎨 Personalizzazione

| Da modificare | Dove |
| --- | --- |
| Nome app / Bundle ID | `src-tauri/tauri.conf.json` → `productName` / `identifier` |
| Dimensioni finestra | `tauri.conf.json` → `app.windows[0]` (predefinito 1200×750) |
| Icone | sostituisci l'immagine sorgente, poi `npm run icon` |
| Colori tema / font | variabili CSS `:root` in cima a `app-shell.html` |
| Voci di menu | `build_menu()` in `src-tauri/src/menu.rs` |
| Stringhe interfaccia / documento di aiuto | `I18N` / `HELP_STRINGS` in `src/app.js` |
| Versioni delle dipendenze | `VERSIONS` in cima a `tools/fetch-vendor.mjs` (poi `npm run fetch -- --force`) |

---

## 📄 Licenza

Il codice proprio del progetto è open source sotto **Apache License 2.0**.

Componenti di terze parti: il progetto utilizza alcuni componenti di terze parti (tra cui, ma non solo, marked, KaTeX, highlight.js, DOMPurify, jsPDF, html2canvas-pro, turndown, mermaid, @retorquere/bibtex-parser e Tauri, ecc.); i rispettivi avvisi su copyright e licenza sono dettagliati nei file sorgente. Tali componenti sono distribuiti rispettivamente sotto MIT, BSD-3-Clause, Apache-2.0, MPL-2.0 e altre licenze open source.

Requisiti di distribuzione: secondo la licenza Apache-2.0, ridistribuire questo progetto richiede di mantenere i file LICENSE e NOTICE; se modifichi un file sorgente, devi indicare chiaramente le modifiche nel file corrispondente.

---

## 📬 Contatti

Per problemi o suggerimenti: **fw@spinss.cn**
