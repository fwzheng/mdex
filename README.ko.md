<details>
<summary><b>🌐 언어: 한국어</b> — 다른 언어를 선택하려면 클릭하세요</summary>

[English](README.md) · [简体中文](README.zh-CN.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Português](README.pt.md) · [Italiano](README.it.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · **[한국어](README.ko.md)** · [العربية](README.ar.md) · [हिन्दी](README.hi.md) · [ਪੰਜਾਬੀ](README.pa.md) · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md) · [اردو](README.ur.md) · [Монгол (Кирилл)](README.mn.md)

</details>


# MDeX v3.0.0 (macOS · Windows · Linux · Tauri v2)

> **MDeX** · "em-dex"(/ˌemˈdɛks/)로 발음 — 글자 M 뒤에 "dex"가 오는 2음절 단어입니다.

**개인정보 보호와 AI 지원**에 중점을 둔 다국어 Markdown 리더 및 에디터입니다. 모든 파일은 로컬에서 처리되며, **기본적으로 네트워크 연결·업로드·클라우드 동기화·광고·원격 측정이 없습니다**. 원자적(크래시 방지) 저장 덕분에 크래시나 정전 시에도 데이터가 손실되지 않습니다. v2.0부터 선택적 AI 보조 편집 기능도 제공합니다 — 완전히 오프라인으로 유지할 수 있습니다: 로컬 모델(예: Ollama)은 인터넷이 필요 없으며, 온라인 AI 서비스(OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi 등)만이 요청을 보내고, 그것도 사용자가 구성하여 호출할 때뿐입니다.

- 단일 자체 포함형 HTML 프론트엔드(Vue / React 없음); Tauri v2는 네이티브 셸(창, 메뉴, 파일 대화상자)만 제공합니다.
- **런타임 네트워크 요청 제로**: `marked` / `KaTeX` / `highlight.js` / `DOMPurify` / `mermaid` / `jsPDF` / `html2canvas-pro` / `turndown` / `@retorquere/bibtex-parser` 와 모든 KaTeX woff2 폰트가 단일 `index.html` 에 인라인 / base64 임베드됩니다.
- `.md` / `.markdown` / `.html` 지원; 기본 `.md` 처리기로 설정 가능 — 더블클릭으로 엽니다.


---

## 🌐 언어

인터페이스는 **17개 언어**로 제공됩니다: English, 简体中文, Français, Deutsch, Español, Português, Italiano, Русский, 日本語, 한국어, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл).

- 툴바의 언어 메뉴에서 언제든 전환할 수 있으며, 선택한 언어는 세션 간 유지됩니다.
- **아랍어는 자동으로 오른쪽에서 왼쪽(RTL)으로 렌더링**됩니다 — 본문 텍스트, 제목, 목록 마커와 툴바 전체가 오른쪽으로 미러링됩니다; 임베드된 코드 블록, LaTeX 수식, 영어 용어와 버전 번호는 좌에서 우로 유지되며 미러링되지 않습니다.
- 이 README 자체도 17개 언어 모두로 번역되어 있습니다 — 이 페이지 맨 위의 선택기를 사용하세요.

---

## ✨ 기능

- **멀티탭 + 멀티윈도우**: 여러 파일을 동시에 열 수 있습니다; 저장하지 않은 변경 사항은 점으로 표시되며, 닫기 전에 확인합니다; 탭을 가운데 클릭하면 닫힙니다. `.md` 파일을 더블클릭하면 전용 창이 열립니다(파일당 창 하나); 이미 열려 있는 파일을 더블클릭하면 다시 열지 않고 **해당 창에 포커스**를 맞춥니다.
- **실시간 분할 미리보기**: 구분선을 드래그해 크기를 조정; 툴바 버튼으로 분할 / 에디터 / 미리보기를 순환합니다.
- **클릭 위치 이동**: 에디터를 클릭하면 미리보기가 스크롤되고, 미리보기를 클릭하면 에디터의 커서가 이동합니다.
- **검색 및 바꾸기**: 찾기, 하나 또는 모두 바꾸기, 일치 수 표시.
- **수식**: 인라인 `$…$` 와 블록 `$$…$$`(`\(...\)`, `\[...\]` 도 지원), KaTeX로 렌더링; 긴 수식은 연산자에서 줄바꿈되거나 자동 축소됩니다.
- **코드 하이라이트**: 언어 자동 감지; 대용량 문서는 뷰포트 기반 지연 하이라이트로 부드럽게 유지됩니다.
- **Mermaid 다이어그램**: ` ```mermaid ` 블록이 순서도 / 시퀀스 / 클래스 / 상태 / 간트 / 파이 등으로 렌더링됩니다; 다이어그램을 클릭하면 독립적인 확대/이동/전체화면 뷰어 창이 열리며, 편집할 때 실시간으로 업데이트됩니다.
- **이미지**: 붙여넣기 / 드롭 / 선택 — 문서 옆 `<파일명>_images/` 폴더에 저장되며 깔끔한 상대 참조로 삽입됩니다 (인라인 base64 없음); 초안은 임시 폴더를 사용하며 저장 시 마이그레이션됩니다; «다른 이름으로 저장»은 이미지를 대상에 평면화합니다; 기본적으로 가운데 정렬.
- **글꼴 확대/축소**: 에디터와 미리보기 글꼴을 독립적으로 확대/축소 (−/백분율/+ 컨트롤 또는 `⌘/Ctrl + =/−/0`); 재시작 후에도 유지됩니다.
- **표**: GFM 표; 좁은 표는 내용에 맞게 가운데 정렬, 넓은 표는 잘림 없이 가로 스크롤됩니다.
- **인용(BibTeX)**: `[@key]` / `\cite{key}` 구문, 숫자 스타일; 끝에 참고문헌 목록이 생성되며, 본문 `[n]` 과 항목 간 양방향 이동; 임베드된 ` ```bibtex ` 블록 또는 별도로 로드한 `.bib` 지원.
- **HTML 지원**: `.html` 파일을 열어 렌더링; HTML과 Markdown 간 변환.
- **테마 / 언어**: 다크 / 라이트, **17개 UI 언어**(中文, English, Français, Deutsch, Русский, Italiano, 日本語, 한국어, Español, Português, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл) — 아랍어와 우르두어는 자동으로 우에서 좌로).
- **자동 임시저장**: 콘텐츠가 주기적으로 저장되어 예기치 않은 종료 / 충돌 후 복원됩니다.
- **단어 수**: 상태 표시줄에 문자 / 줄 / 단어가 실시간으로 표시되며, 현재 행과 열도 표시됩니다.
- **드래그 앤 드롭**: `.md` 파일을 창에 드롭하면 열리고, 이미지를 드롭하면 삽입됩니다.
- **내보내기**: Markdown / HTML / PDF(벡터 + 래스터) / LaTeX로 저장.
- **글자 색**: 도구 모음 팔레트가 선택 영역을 `<span style="color:…">`로 감쌉니다.
- **AI 보조 편집**: 텍스트를 선택하고 `⌘/Ctrl + J`(또는 툴바 버튼)를 누르면 AI가 이를 다듬거나, 확장하거나, 어조를 바꿔 줍니다; 온라인 서비스(OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi 등)와 완전한 오프라인 사용을 위한 Ollama 같은 로컬 모델 모두에서 작동합니다; 결과는 원본을 교체하기 전에 미리 보여주며, API 키는 로컬에만 저장됩니다.
- **뒤로 / 앞으로**: 문서와 커서 위치의 통합 기록;◀ ▶ 버튼, `Alt+←/→`.
- **링크 따라가기**: 미리보기에서 링크를 클릭하면 새 탭으로 엽니다(http는 시스템 브라우저). 현재 문서는 바뀌지 않습니다.

---

## 📦 설치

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

## ⌨️ 단축키

macOS에서는 `⌘`, Windows / Linux에서는 `Ctrl` 를 사용하세요.

| 단축키 | 동작 |
| --- | --- |
| `⌘/Ctrl + N` | 새 파일 |
| `⌘/Ctrl + O` | 파일 열기 |
| `⌘/Ctrl + S` | 저장 |
| `⌘/Ctrl + Shift + S` | 다른 이름으로 저장 |
| `⌘/Ctrl + W` | 탭 닫기 |
| `⌘/Ctrl + Shift + W` | 창 닫기 |
| `⌘/Ctrl + F` | 찾기 |
| `⌘/Ctrl + H` | 바꾸기 |
| `⌘/Ctrl + B` / `I` / `E` | 굵게 / 기울임 / 인라인 코드 |
| `⌘/Ctrl + K` | 링크 삽입 |
| `Tab` | 2칸 들여쓰기 |
| `Alt/Option + 드래그` | 사각형(열) 선택 |
| `Alt/Option + Shift + ←↑↓→` | 열 선택 확장 |
| `Esc` | 열 선택 취소 |
| `⌘/Ctrl + =/−/0` | 마지막으로 클릭한 창(에디터 또는 미리보기) 확대/축소: 확대 / 축소 / 재설정 |
| `⌘/Ctrl + J` | AI 보조 편집 |

> 여러 창이 열려 있을 때, 단축키는 포커스된 창에만 적용됩니다. 이미지 뷰어 창이 열려 있을 때, `⌘/Ctrl + =/−/0`은 이미지를 확대/축소합니다.

---

## 📝 치트 시트

**Markdown**: 제목 `# / ## / ###`, 굵게 `**text**`, 기울임 `*text*`, 취소선 `~~text~~`, 인라인 코드 `` `code` ``, 코드 블록(삼중 백틱, 언어 지정 가능), 인용 `> text`, 목록 `- / 1.`, 작업 목록 `- [ ] / - [x]`, 링크 `[text](url)`, 이미지 `![alt](url)`, 구분선 `---`, 표 `| A | B |`.

**수식**: 인라인 `$E = mc^2$`; 블록 `$$\int_0^1 x\,dx$$`(여러 줄에 걸칠 수 있음). LaTeX 구문을 사용하며 KaTeX로 렌더링; 코드 블록 안의 `$`는 수식 구분 기호로 취급되지 않습니다. `align` / `aligned`, 행렬, `cases` 및 기타 일반 환경을 지원합니다.

**인용**: 본문에 `[@key]` 또는 `[@a; @b]`를 작성하고(LaTeX 호환 `\cite{key}`), ` ```bibtex ` 블록으로 라이브러리를 임베드하거나 "Refs" 버튼으로 `.bib`를 로드합니다. 끝에 참고문헌 목록이 생성되며, 본문의 `[n]`은 클릭 가능합니다.

---

## 📤 내보내기

"내보내기"을 클릭하고 형식을 선택하세요:

- **Markdown (.md)**: 소스 파일의 사본(참조 이미지 포함)을 저장하며, 현재 탭은 원래 파일 그대로입니다.
- **HTML (.html)**: CSS와 코드 하이라이트가 인라인된 자체 포함형 HTML; 수식은 `$…$` 리터럴로 유지되며 인라인된 KaTeX로 자동 렌더링됩니다.
- **PDF 벡터**: 시스템 인쇄 대화상자, 벡터 출력, 모든 확대에서 선명. "PDF로 저장"을 선택하세요.
- **LaTeX (.tex)**: 컴파일 가능한 `.tex` 소스로 변환(documentclass와 패키지 포함; 수식은 그대로 유지). 사본을 내보냅니다.

---

## 🔒 오프라인 및 보안

- **런타임 네트워크 요청 제로.** 빌드 결과물 `dist/index.html`은 자체 검사됩니다: `src=` / `href=` / `url()` / `@import` 외부 링크 없음.
- 엄격한 CSP(로컬 IPC만, WAN 없음); 모든 파일은 로컬에서 읽기/쓰기되며 업로드되지 않습니다.
- 확인: Wi-Fi를 끄거나 케이블을 뽑고 실행 — 수식, 이미지, 코드 하이라이트, Mermaid가 모두 작동합니다.
- `dist/index.html`에는 여전히 ~12개의 `https://github.com/…` 문자열이 보입니다; 이들은 모두 `marked` / `highlight.js` 등의 **라이선스 / 소스 주석** 안에 있는 일반 텍스트로, **요청을 절대 발생시키지 않습니다**; 오픈소스 라이선스를 존중하기 위해 그대로 유지합니다.

---

## 🛠️ 소스에서 빌드

소스 코드: <https://github.com/fwzheng/mdex>. 빌드 지침은 저장소의 안내를 따르세요 (설정, 종속성, 빌드 명령이 문서화되어 있음).

---

## 📁 프로젝트 구조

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
├── tsconfig.strict.json  # strict 화이트리스트(순수 모듈은 이미 `strict: true`로 검사됨)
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

## 🎨 커스터마이징

| 변경 항목 | 위치 |
| --- | --- |
| 앱 이름 / Bundle ID | `src-tauri/tauri.conf.json` → `productName` / `identifier` |
| 창 크기 | `tauri.conf.json` → `app.windows[0]`(기본 1200×750) |
| 아이콘 | 소스 이미지를 교체한 뒤 `npm run icon` |
| 테마 색상 / 글꼴 | `app-shell.html` 상단의 `:root` CSS 변수 |
| 메뉴 항목 | `src-tauri/src/menu.rs`의 `build_menu()` |
| UI 문자열 / 도움말 문서 | `src/app.js`의 `I18N` / `HELP_STRINGS` |
| 의존성 버전 | `tools/fetch-vendor.mjs` 상단의 `VERSIONS`(이후 `npm run fetch -- --force`) |

---

## 📄 라이선스

본 프로젝트 자체 코드는 **Apache License 2.0**로 오픈소스입니다.

제3자 구성 요소: 이 프로젝트는 일부 제3자 구성 요소(marked, KaTeX, highlight.js, DOMPurify, jsPDF, html2canvas-pro, turndown, mermaid, @retorquere/bibtex-parser, Tauri 등 포함)를 사용합니다. 각 저작권 및 라이선스 고지는 해당 소스 파일을 참조하십시오. 이 구성 요소들은 각각 MIT, BSD-3-Clause, Apache-2.0, MPL-2.0 등의 오픈소스 라이선스를 따릅니다.

배포 요구사항: Apache-2.0 라이선스에 따라 이 프로젝트를 재배포하려면 LICENSE 및 NOTICE 파일을 유지해야 합니다. 소스 파일을 수정한 경우 해당 파일에 변경 사항을 명확히 표시해야 합니다.

---

## 📬 연락처

문제나 제안 사항: **fw@spinss.cn**
