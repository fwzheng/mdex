<details>
<summary><b>🌐 ਭਾਸ਼ਾ: ਪੰਜਾਬੀ</b> — ਹੋਰ ਭਾਸ਼ਾ ਚੁਣਨ ਲਈ ਕਲਿੱਕ ਕਰੋ</summary>

[English](README.md) · [简体中文](README.zh-CN.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Português](README.pt.md) · [Italiano](README.it.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [العربية](README.ar.md) · [हिन्दी](README.hi.md) · **[ਪੰਜਾਬੀ](README.pa.md)** · [Tiếng Việt](README.vi.md) · [Bahasa Indonesia](README.id.md) · [اردو](README.ur.md) · [Монгол (Кирилл)](README.mn.md)

</details>


# MDeX v3.0.0 (macOS · Windows · Linux · Tauri v2)

> **MDeX** · ਉਚਾਰਨ "em-dex" (/ˌemˈdɛks/) — ਅੱਖਰ M ਤੋਂ ਬਾਅਦ "dex", ਦੋ ਉਚਾਰਾਂ।

**ਪਰਾਈਵੇਸੀ ਅਤੇ AI ਸਹਾਇਤਾ** 'ਤੇ ਕੇਂਦਰਿਤ ਇੱਕ ਬਹੁ-ਭਾਸ਼ੀ Markdown ਰੀਡਰ ਤੇ ਐਡੀਟਰ। ਹਰ ਫਾਈਲ ਲੋਕਲ ਤੌਰ 'ਤੇ ਪ੍ਰੋਸੈਸ ਹੁੰਦੀ ਹੈ — **ਡਿਫ਼ਾਲਟ ਰੂਪ ਵਿੱਚ ਕੋਈ ਨੈੱਟਵਰਕ ਨਹੀਂ, ਕੋਈ ਅੱਪਲੋਡ ਨਹੀਂ, ਕੋਈ ਕਲਾਊਡ ਸਿੰਕ ਨਹੀਂ, ਬਿਨਾਂ ਇਸ਼ਤਿਹਾਰ, ਬਿਨਾਂ ਟੈਲੀਮੈਟਰੀ**; ਐਟਮਿਕ (ਕ੍ਰੈਸ਼-ਪਰੂਫ) ਸੇਵਿੰਗ ਨਾਲ ਕ੍ਰੈਸ਼ ਜਾਂ ਪਾਵਰ ਆਊਟੇਜ 'ਤੇ ਡਾਟਾ ਨਹੀਂ ਵਹਾਇਆ ਜਾਂਦਾ। v2.0 ਤੋਂ, MDeX ਇੱਕ ਵਿਕਲਪਿਕ AI-ਸਹਾਇਤਾ ਸੰਪਾਦਨ ਵਿਸ਼ੇਸ਼ਤਾ ਵੀ ਦਿੰਦਾ ਹੈ — ਅਤੇ ਇਹ ਪੂਰੀ ਤਰ੍ਹਾਂ ਆਫਲਾਈਨ ਰਹਿ ਸਕਦਾ ਹੈ: ਇੱਕ ਲੋਕਲ ਮਾਡਲ (ਜਿਵੇਂ Ollama) ਨੂੰ ਇੰਟਰਨੈੱਟ ਦੀ ਲੋੜ ਨਹੀਂ; ਸਿਰਫ਼ ਇੱਕ ਆਨਲਾਈਨ AI ਸੇਵਾ (OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi ਆਦਿ) ਬੇਨਤੀ ਭੇਜਦੀ ਹੈ, ਅਤੇ ਉਹ ਵੀ ਸਿਰਫ਼ ਜਦੋਂ ਤੁਸੀਂ ਇਸਨੂੰ ਸੈੱਟ ਕਰਕੇ ਚਲਾਉਂਦੇ ਹੋ।

- ਇੱਕ ਸਿੰਗਲ ਸੈਲਫ਼-ਕੰਟੇਨਡ HTML ਫਰੰਟਐਂਡ (ਕੋਈ Vue / React ਨਹੀਂ); Tauri v2 ਸਿਰਫ਼ ਨੇਟਿਵ ਸ਼ੈੱਲ ਦਿੰਦਾ ਹੈ (ਵਿੰਡੋਜ਼, ਮੇਨੂ, ਫਾਈਲ ਡਾਇਲਾਗ)।
- **ਜ਼ੀਰੋ ਰਨਟਾਈਮ ਨੈੱਟਵਰਕ ਬੇਨਤੀਆਂ**: `marked` / `KaTeX` / `highlight.js` / `DOMPurify` / `mermaid` / `jsPDF` / `html2canvas-pro` / `turndown` / `@retorquere/bibtex-parser` ਅਤੇ ਸਾਰੇ KaTeX woff2 ਫੌਂਟ ਇੱਕ ਸਿੰਗਲ `index.html` ਵਿੱਚ ਇਨਲਾਈਨ / base64-ਐਂਬੈੱਡ ਕੀਤੇ ਗਏ ਹਨ।
- `.md` / `.markdown` / `.html` ਸਪੋਰਟ ਕਰਦਾ ਹੈ; `.md` ਲਈ ਡਿਫ਼ਾਲਟ ਹੈਂਡਲਰ ਵਜੋਂ ਸੈੱਟ ਕੀਤਾ ਜਾ ਸਕਦਾ ਹੈ — ਡਬਲ-ਕਲਿੱਕ ਨਾਲ ਖੁੱਲ੍ਹਦਾ ਹੈ।


---

## 🌐 Languages

ਇੰਟਰਫੇਸ **17 ਭਾਸ਼ਾਵਾਂ** ਵਿੱਚ ਆਉਂਦਾ ਹੈ: English, 简体中文, Français, Deutsch, Español, Português, Italiano, Русский, 日本語, 한국어, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл)।

- ਟੂਲਬਾਰ ਦੇ ਭਾਸ਼ਾ ਮੇਨੂ ਤੋਂ ਕਦੇ ਵੀ ਬਦਲੋ; ਤੁਹਾਡੀ ਚੋਣ ਸੈਸ਼ਨਾਂ ਵਿੱਚ ਯਾਦ ਰੱਖੀ ਜਾਂਦੀ ਹੈ।
- **Arabic ਅਤੇ Urdu ਦੋਵੇਂ ਆਪਣੇ-ਆਪ ਸੱਜੇ ਤੋਂ ਖੱਬੇ (RTL) ਰੈਂਡਰ ਹੁੰਦੇ ਹਨ** — ਬਾਡੀ ਟੈਕਸਟ, ਸਿਰਲੇਖ, ਸੂਚੀ ਮਾਰਕਰ ਅਤੇ ਪੂਰਾ ਟੂਲਬਾਰ ਸੱਜੇ ਪਾਸੇ ਮਿਰਰ ਹੋ ਜਾਂਦੇ ਹਨ; ਐਂਬੈੱਡਡ ਕੋਡ ਬਲਾਕ, LaTeX ਗਣਿਤ, ਅੰਗਰੇਜ਼ੀ ਸ਼ਬਦ ਅਤੇ ਵਰਜ਼ਨ ਨੰਬਰ ਖੱਬੇ ਤੋਂ ਸੱਜੇ ਰਹਿੰਦੇ ਹਨ, ਕਦੇ ਮਿਰਰ ਨਹੀਂ ਹੁੰਦੇ।
- ਇਹ README ਖੁਦ ਸਾਰੀਆਂ 17 ਭਾਸ਼ਾਵਾਂ ਵਿੱਚ ਅਨੁਵਾਦਿਤ ਹੈ — ਇਸ ਸਫ਼ੇ ਦੇ ਸਿਖਰ 'ਤੇ ਸਿਲੈਕਟਰ ਵਰਤੋ।

---

## ✨ Features

- **ਮਲਟੀ-ਟੈਬ + ਮਲਟੀ-ਵਿੰਡੋ**: ਇੱਕ ਵਾਰ ਵਿੱਚ ਕਈ ਫਾਈਲਾਂ ਖੋਲ੍ਹੋ; ਨਾ-ਸੰਭਾਲੀਆਂ ਤਬਦੀਲੀਆਂ ਇੱਕ ਬਿੰਦੂ ਨਾਲ ਅੰਕਿਤ ਹੁੰਦੀਆਂ ਹਨ, ਅਤੇ ਬੰਦ ਕਰਨ ਤੋਂ ਪਹਿਲਾਂ ਤੁਹਾਨੂੰ ਪੁੱਛਿਆ ਜਾਂਦਾ ਹੈ; ਟੈਬ ਬੰਦ ਕਰਨ ਲਈ ਮਿਡਲ-ਕਲਿੱਕ ਕਰੋ। ਕਿਸੇ `.md` ਨੂੰ ਡਬਲ-ਕਲਿੱਕ ਕਰਨ ਨਾਲ ਉਸਦੀ ਆਪਣੀ ਵਿੰਡੋ ਖੁੱਲ੍ਹਦੀ ਹੈ (ਹਰ ਫਾਈਲ ਲਈ ਇੱਕ ਵਿੰਡੋ); ਪਹਿਲਾਂ ਤੋਂ ਖੁੱਲ੍ਹੀ ਫਾਈਲ ਨੂੰ ਡਬਲ-ਕਲਿੱਕ ਕਰਨ ਨਾਲ **ਉਸ ਵਿੰਡੋ 'ਤੇ ਫੋਕਸ** ਹੁੰਦਾ ਹੈ, ਮੁੜ-ਖੋਲ੍ਹਣ ਦੀ ਬਜਾਏ।
- **ਲਾਈਵ ਸਪਲਿਟ ਪ੍ਰੀਵਿਊ**: ਡਿਵਾਈਡਰ ਨੂੰ ਖਿੱਚੋ ਤੇ ਰੀਸਾਈਜ਼ ਕਰੋ; ਟੂਲਬਾਰ ਬਟਨ Split / Editor / Preview ਵਿੱਚ ਚੱਕਰ ਕਰਦਾ ਹੈ।
- **ਕਲਿੱਕ-ਟੂ-ਪੁਜ਼ੀਸ਼ਨ**: ਐਡੀਟਰ ਵਿੱਚ ਕਲਿੱਕ ਕਰੋ ਤੇ ਪ੍ਰੀਵਿਊ ਸਕ੍ਰੌਲ ਹੋਵੇ; ਪ੍ਰੀਵਿਊ ਵਿੱਚ ਕਲਿੱਕ ਕਰੋ ਤੇ ਐਡੀਟਰ ਵਿੱਚ ਕਰਸਰ ਜੰਪ ਕਰੇ।
- **ਖੋਜ ਤੇ ਬਦਲੋ**: ਲੱਭੋ, ਇੱਕ ਜਾਂ ਸਾਰੇ ਬਦਲੋ, ਮੈਚ ਗਿਣਤੀ ਸਹਿਤ।
- **ਗਣਿਤ**: ਇਨਲਾਈਨ `$…$` ਤੇ ਬਲਾਕ `$$…$$` (ਨਾਲ ਹੀ `\(...\)`, `\[...\]`), KaTeX ਵਲੋਂ ਰੈਂਡਰ; ਲੰਬੇ ਸਮੀਕਰਨ ਓਪਰੇਟਰਾਂ 'ਤੇ ਲਪੇਟਦੇ ਜਾਂ ਆਟੋ-ਸਿਕੋੜੇ ਹੁੰਦੇ ਹਨ।
- **ਕੋਡ ਹਾਈਲਾਈਟਿੰਗ**: ਭਾਸ਼ਾ ਆਟੋ-ਡਿਟੈਕਟ; ਵੱਡੇ ਡੌਕਸ ਵਿਊਪੋਰਟ ਮੁਤਾਬਕ ਲੇਜ਼ੀ-ਹਾਈਲਾਈਟ ਹੁੰਦੇ ਹਨ ਤਾਂ ਜੋ ਸਮੂਥ ਰਹੇ।
- **Mermaid ਡਾਇਆਗ੍ਰਾਮ**: ਇੱਕ ` ```mermaid ` ਬਲਾਕ ਫਲੋਚਾਰਟ / ਸੀਕੁਐਂਸ / ਕਲਾਸ / ਸਟੇਟ / ਗੈਨਟ / ਪਾਈ ਆਦਿ ਵਜੋਂ ਰੈਂਡਰ ਹੁੰਦਾ ਹੈ; ਡਾਇਆਗ੍ਰਾਮ 'ਤੇ ਕਲਿੱਕ ਕਰੋ ਤਾਂ ਇੱਕ ਸਟੈਂਡਅਲੋਨ ਜ਼ੂਮ/ਪੈਨ/ਫੁੱਲਸਕ੍ਰੀਨ ਵਿਊਅਰ ਵਿੰਡੋ ਖੁੱਲ੍ਹਦੀ ਹੈ ਜੋ ਸੋਧਣ ਵੇਲੇ ਲਾਈਵ ਅੱਪਡੇਟ ਹੁੰਦੀ ਹੈ।
- **ਚਿੱਤ੍ਰ**: ਪੇਸਟ / ਡ੍ਰੌਪ / ਪਿਕ — ਦਸਤਾਵੇਜ਼ ਦੇ ਨਾਲ `<ਫਾਈਲਨਾਮ>_images/` ਫੋਲਡਰ ਵਿੱਚ ਸੰਭਾਲੇ ਜਾਂਦੇ ਹਨ, ਸਾਫ਼ ਸਾਪੇਖਿਕ ਹਵਾਲੇ ਨਾਲ (ਕੋਈ ਇਨਲਾਈਨ base64 ਨਹੀਂ); ਡਰਾਫਟ ਅਸਥਾਈ ਫੋਲਡਰ ਵਰਤਦੇ ਹਨ ਜੋ ਸੰਭਾਲਣ ਵੇਲੇ ਮਾਈਗ੍ਰੇਟ ਹੁੰਦਾ ਹੈ; «ਇੰਝ ਸੰਭਾਲੋ» ਚਿੱਤ੍ਰਾਂ ਨੂੰ ਨਿਸ਼ਾਨੇ ਵਿੱਚ ਫਲੈਟ ਕਰਦਾ ਹੈ; ਡਿਫ਼ਾਲਟ ਤੌਰ 'ਤੇ ਸੈਂਟਰ।
- **ਫੌਂਟ ਜ਼ੂਮ**: ਐਡੀਟਰ ਤੇ ਪ੍ਰੀਵਿਊ ਫੌਂਟ ਨੂੰ ਆਜ਼ਾਦ ਤੌਰ 'ਤੇ ਜ਼ੂਮ ਕਰੋ (−/ਪ੍ਰਤੀਸ਼ਤ/+ ਕੰਟਰੋਲ, ਜਾਂ `⌘/Ctrl + =/−/0`); ਮੁੜ-ਚਾਲੂ ਹੋਣ 'ਤੇ ਬਣਿਆ ਰਹਿੰਦਾ ਹੈ।
- **ਟੇਬਲ**: GFM ਟੇਬਲ; ਤੰਗ ਟੇਬਲ ਸਮੱਗਰੀ ਵੱਲ ਸੈਂਟਰ, ਚੌੜੇ ਕੱਟੇ ਬਿਨਾਂ ਹਰੀਜੌਂਟਲ ਸਕ੍ਰੌਲ ਹੁੰਦੇ ਹਨ।
- **ਹਵਾਲੇ (BibTeX)**: `[@key]` / `\cite{key}` ਸੰਟੈਕਸ, ਨਿਊਮੇਰਿਕ ਸਟਾਈਲ; ਅੰਤ ਵਿੱਚ ਹਵਾਲਾ ਸੂਚੀ ਤਿਆਰ ਹੁੰਦੀ ਹੈ, ਟੈਕਸਟ-ਅੰਦਰ `[n]` ਤੇ ਐਂਟਰੀ ਵਿਚਕਾਰ ਦੋ-ਪਾਸੀ ਜੰਪ ਹਨ; ਐਂਬੈੱਡਡ ` ```bibtex ` ਬਲਾਕ ਜਾਂ ਵੱਖਰੇ ਤੌਰ 'ਤੇ ਲੋਡ ਕੀਤੇ `.bib` ਨੂੰ ਸਪੋਰਟ ਕਰਦਾ ਹੈ।
- **HTML ਸਪੋਰਟ**: ਰੈਂਡਰ ਕਰਨ ਲਈ `.html` ਫਾਈਲਾਂ ਖੋਲ੍ਹੋ; HTML ਤੇ Markdown ਵਿਚਕਾਰ ਬਦਲੋ।
- **ਥੀਮ / ਭਾਸ਼ਾ**: ਡਾਰਕ / ਲਾਈਟ, **17 UI ਭਾਸ਼ਾਵਾਂ** (English, 简体中文, Français, Deutsch, Русский, Italiano, 日本語, 한국어, Español, Português, العربية, हिन्दी, ਪੰਜਾਬੀ, Tiếng Việt, Bahasa Indonesia, اردو, Монгол (Кирилл) — Arabic ਤੇ Urdu ਆਟੋ ਸੱਜੇ ਤੋਂ ਖੱਬੇ)।
- **ਆਟੋ-ਡਰਾਫਟ**: ਸਮੱਗਰੀ ਸਮੇਂ-ਸਮੇਂ 'ਤੇ ਸੰਭਾਲੀ ਜਾਂਦੀ ਹੈ ਤੇ ਅਚਾਨਕ ਬੰਦ / ਕ੍ਰੈਸ਼ ਮਗਰੋਂ ਰੀਸਟੋਰ ਹੁੰਦੀ ਹੈ।
- **ਸ਼ਬਦ ਗਿਣਤੀ**: ਸਟੇਟਸ ਬਾਰ ਅੱਖਰ / ਲਾਈਨਾਂ / ਸ਼ਬਦ ਲਾਈਵ ਵਿਖਾਉਂਦਾ ਹੈ, ਨਾਲ ਹੀ ਮੌਜੂਦਾ ਕਤਾਰ ਤੇ ਕਾਲਮ।
- **ਖਿੱਚੋ-ਤੇ-ਸੁੱਟੋ**: ਕੋਈ `.md` ਫਾਈਲ ਵਿੰਡੋ 'ਤੇ ਸੁੱਟੋ ਤੇ ਖੁੱਲ੍ਹ ਜਾਵੇ; ਚਿੱਤ੍ਰ ਸੁੱਟੋ ਤੇ ਜੁੜ ਜਾਵੇ।
- **ਐਕਸਪੋਰਟ**: Markdown / HTML / PDF (ਵੈਕਟਰ) / LaTeX ਵਜੋਂ ਸੰਭਾਲੋ।
- **ਟੈਕਸਟ ਰੰਗ**: ਟੂਲਬਾਰ ਪੈਲੇਟ ਚੋਣ ਨੂੰ `<span style="color:…">` ਵਿੱਚ ਲਪੇਟਦਾ ਹੈ।
- **AI-ਸਹਾਇਤਾ ਸੰਪਾਦਨ**: ਕੁਝ ਟੈਕਸਟ ਚੁਣੋ ਤੇ `⌘/Ctrl + J` (ਜਾਂ ਟੂਲਬਾਰ ਬਟਨ) ਦਬਾਓ ਤਾਂ ਜੋ AI ਇਸਨੂੰ ਨਿਖਾਰੇ, ਫੈਲਾਏ ਜਾਂ ਇਸਦਾ ਰੁਤਬਾ ਬਦਲੇ; ਆਨਲਾਈਨ ਸੇਵਾਵਾਂ (OpenAI / DeepSeek / Anthropic / GLM / Gemini / Kimi ਆਦਿ) ਤੇ ਇੱਕ ਲੋਕਲ ਮਾਡਲ (ਜਿਵੇਂ Ollama) ਨਾਲ ਪੂਰੀ ਤਰ੍ਹਾਂ ਆਫਲਾਈਨ ਵਰਤੋਂ ਲਈ ਕੰਮ ਕਰਦਾ ਹੈ; ਨਤੀਜਾ ਅਸਲ ਨੂੰ ਬਦਲਣ ਤੋਂ ਪਹਿਲਾਂ ਪ੍ਰੀਵਿਊ ਕੀਤਾ ਜਾਂਦਾ ਹੈ, ਤੇ API ਕੁੰਜੀ ਸਿਰਫ਼ ਲੋਕਲ ਤੌਰ 'ਤੇ ਸੰਭਾਲੀ ਜਾਂਦੀ ਹੈ।
- **ਪਿੱਛੇ / ਅੱਗੇ**: ਦਸਤਾਵੇਜ਼ਾਂ ਤੇ ਕਰਸਰ ਸਥਿਤੀਆਂ ਦਾ ਇਕਸਾਰ ਇਤਿਹਾਸ; ◀ ▶ ਬਟਨ, `Alt+←/→`।
- **ਲਿੰਕ ਖੋਲ੍ਹੋ**: ਝਲਕ ਵਿੱਚ ਲਿੰਕ ਉੱਤੇ ਕਲਿੱਕ ਕਰਨ ਨਾਲ ਨਿਸ਼ਾਨਾ ਨਵੀਂ ਟੈਬ ਵਿੱਚ ਖੁੱਲ੍ਹਦਾ ਹੈ (http ਸਿਸਟਮ ਬਰਾਊਜ਼ਰ ਵਿੱਚ); ਮੌਜੂਦਾ ਦਸਤਾਵੇਜ਼ ਨਹੀਂ ਬਦਲਦਾ।

---

## 📦 Installation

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

## ⌨️ Shortcuts

macOS 'ਤੇ `⌘`, Windows / Linux 'ਤੇ `Ctrl` ਵਰਤੋ।

| ਸ਼ਾਰਟਕੱਟ | ਕਾਰਵਾਈ |
| --- | --- |
| `⌘/Ctrl + N` | ਨਵਾਂ |
| `⌘/Ctrl + O` | ਫਾਈਲ ਖੋਲ੍ਹੋ |
| `⌘/Ctrl + S` | ਸੰਭਾਲੋ |
| `⌘/Ctrl + Shift + S` | ਇੰਝ ਸੰਭਾਲੋ |
| `⌘/Ctrl + W` | ਟੈਬ ਬੰਦ ਕਰੋ |
| `⌘/Ctrl + Shift + W` | ਵਿੰਡੋ ਬੰਦ ਕਰੋ |
| `⌘/Ctrl + F` | ਲੱਭੋ |
| `⌘/Ctrl + H` | ਬਦਲੋ |
| `⌘/Ctrl + B` / `I` / `E` | ਬੋਲਡ / ਇਟੈਲਿਕ / ਇਨਲਾਈਨ ਕੋਡ |
| `⌘/Ctrl + K` | ਲਿੰਕ ਪਾਓ |
| `Tab` | 2 ਸਪੇਸ ਇੰਡੈਂਟ |
| `Alt/Option + drag` | ਆਇਤਾਕਾਰ (ਕਾਲਮ) ਚੋਣ |
| `Alt/Option + Shift + ←↑↓→` | ਕਾਲਮ ਚੋਣ ਵਧਾਓ |
| `Esc` | ਕਾਲਮ ਚੋਣ ਰੱਦ ਕਰੋ |
| `⌘/Ctrl + =/−/0` | ਆਖਰੀ-ਕਲਿੱਕ ਕੀਤੇ ਪੇਨ (ਐਡੀਟਰ ਜਾਂ ਪ੍ਰੀਵਿਊ) ਨੂੰ ਜ਼ੂਮ ਕਰੋ: ਵੱਡਾ / ਛੋਟਾ / ਰੀਸੈਟ |
| `⌘/Ctrl + J` | AI ਸਹਾਇਤਾ ਸੰਪਾਦਨ |

> ਕਈ ਵਿੰਡੋਜ਼ ਖੁੱਲ੍ਹੀਆਂ ਹੋਣ 'ਤੇ, ਸ਼ਾਰਟਕੱਟ ਸਿਰਫ਼ ਫੋਕਸਡ ਵਿੰਡੋ 'ਤੇ ਅਸਰ ਕਰਦੇ ਹਨ। ਜਦੋਂ ਚਿੱਤ੍ਰ ਵਿਊਅਰ ਵਿੰਡੋ ਖੁੱਲ੍ਹੀ ਹੋਵੇ, ਤਾਂ `⌘/Ctrl + =/−/0` ਚਿੱਤ੍ਰ ਨੂੰ ਜ਼ੂਮ ਕਰਦਾ ਹੈ।

---

## 📝 Cheat sheet

**Markdown**: ਸਿਰਲੇਖ `# / ## / ###`, ਬੋਲਡ `**text**`, ਇਟੈਲਿਕ `*text*`, ਸਟ੍ਰਾਈਕਥ੍ਰੂ `~~text~~`, ਇਨਲਾਈਨ ਕੋਡ `` `code` ``, ਕੋਡ ਬਲਾਕ (ਤਿੰਨ backticks, ਵਿਕਲਪਿਕ ਭਾਸ਼ਾ ਸਹਿਤ), ਹਵਾਲਾ `> text`, ਸੂਚੀਆਂ `- / 1.`, ਟਾਸਕ ਸੂਚੀ `- [ ] / - [x]`, ਲਿੰਕ `[text](url)`, ਚਿੱਤ੍ਰ `![alt](url)`, ਡਿਵਾਈਡਰ `---`, ਟੇਬਲ `| A | B |`।

**ਗਣਿਤ**: ਇਨਲਾਈਨ `$E = mc^2$`; ਬਲਾਕ `$$\int_0^1 x\,dx$$` (ਕਈ ਲਾਈਨਾਂ ਵਿੱਚ ਫੈਲ ਸਕਦਾ ਹੈ)। LaTeX ਸੰਟੈਕਸ ਵਰਦਾ ਹੈ, KaTeX ਵਲੋਂ ਰੈਂਡਰ; ਕੋਡ ਬਲਾਕਾਂ ਅੰਦਰ `$` ਨੂੰ ਗਣਿਤ ਡੀਲੀਮੀਟਰ ਨਹੀਂ ਮੰਨਿਆ ਜਾਂਦਾ. `align` / `aligned`, ਮੈਟ੍ਰਿਕਸ, `cases` ਤੇ ਹੋਰ ਆਮ ਵਾਤਾਵਰਣ ਸਪੋਰਟ ਹਨ।

**ਹਵਾਲੇ**: ਟੈਕਸਟ ਵਿੱਚ `[@key]` ਜਾਂ `[@a; @b]` ਲਿਖੋ (LaTeX-ਅਨੁਕੂਲ `\cite{key}`), ਲਾਇਬ੍ਰੇਰੀ ਨੂੰ ਇੱਕ ` ```bibtex ` ਬਲਾਕ ਰਾਹੀਂ ਐਂਬੈੱਡ ਕਰੋ ਜਾਂ "Refs" ਬਟਨ ਨਾਲ ਕੋਈ `.bib` ਲੋਡ ਕਰੋ। ਅੰਤ ਵਿੱਚ ਹਵਾਲਾ ਸੂਚੀ ਤਿਆਰ ਹੁੰਦੀ ਹੈ; ਟੈਕਸਟ-ਅੰਦਰ `[n]` ਕਲਿੱਕ-ਯੋਗ ਹੈ।

---

## 📤 Export

"ਨਿਰਯਾਤ" 'ਤੇ ਕਲਿੱਕ ਕਰੋ ਤੇ ਫਾਰਮੈਟ ਚੁਣੋ:

- **Markdown (.md)**: ਸਰੋਤ ਫ਼ਾਈਲ ਦੀ ਇੱਕ ਨਕਲ (ਇਸ ਦੀਆਂ ਤਸਵੀਰਾਂ ਸਮੇਤ) ਸੰਭਾਲਦਾ ਹੈ; ਮੌਜੂਦਾ ਟੈਬ ਅਸਲੀ ਫ਼ਾਈਲ 'ਤੇ ਹੀ ਰਹਿੰਦੀ ਹੈ।
- **HTML (.html)**: ਸੈਲਫ਼-ਕੰਟੇਨਡ HTML, ਇਨਲਾਈਨ CSS + ਕੋਡ ਹਾਈਲਾਈਟਿੰਗ ਸਹਿਤ; ਗਣਿਤ `$…$` ਲਿਟਰਲ ਵਜੋਂ ਰੱਖਿਆ, ਇਨਲਾਈਨ KaTeX ਵਲੋਂ ਆਟੋ-ਰੈਂਡਰ।
- **PDF vector**: ਸਿਸਟਮ ਪ੍ਰਿੰਟ ਡਾਇਲਾਗ, ਵੈਕਟਰ ਆਉਟਪੁੱਟ, ਕਿਸੇ ਵੀ ਜ਼ੂਮ 'ਤੇ ਤਿੱਖਾ। "Save as PDF" ਚੁਣੋ।
- **LaTeX (.tex)**: ਕੰਪਾਇਲ-ਯੋਗ `.tex` ਸਰੋਤ ਵਿੱਚ ਬਦਲਿਆ (documentclass ਤੇ packages ਸਹਿਤ; ਗਣਿਤ ਜਿਵੇਂ-ਦਾ-ਤਿਵੇਂ)। ਇੱਕ ਕਾਪੀ ਐਕਸਪੋਰਟ ਕਰਦਾ ਹੈ।

---

## 🔒 Offline & security

- **ਜ਼ੀਰੋ ਰਨਟਾਈਮ ਨੈੱਟਵਰਕ ਬੇਨਤੀਆਂ।** ਬਿਲਡ ਆਉਟਪੁੱਟ `dist/index.html` ਸੈਲਫ਼-ਚੈੱਕ ਹੁੰਦਾ ਹੈ: ਕੋਈ `src=` / `href=` / `url()` / `@import` ਬਾਹਰੀ ਲਿੰਕ ਨਹੀਂ।
- ਸਖ਼ਤ CSP (ਸਿਰਫ਼ ਲੋਕਲ IPC, ਕੋਈ WAN ਨਹੀਂ); ਸਾਰੀਆਂ ਫਾਈਲਾਂ ਲੋਕਲ ਤੌਰ 'ਤੇ ਪੜ੍ਹੀਆਂ/ਲਿਖੀਆਂ ਜਾਂਦੀਆਂ ਹਨ, ਕੁਝ ਵੀ ਅੱਪਲੋਡ ਨਹੀਂ।
- ਜਾਂਚੋ: Wi-Fi ਬੰਦ ਕਰੋ / ਕੇਬਲ ਕੱਢੋ ਤੇ ਲਾਂਚ ਕਰੋ — ਗਣਿਤ, ਚਿੱਤ੍ਰ, ਕੋਡ ਹਾਈਲਾਈਟਿੰਗ ਤੇ Mermaid ਸਭ ਕੰਮ ਕਰਦੇ ਹਨ।
- `dist/index.html` ਵਿੱਚ ਅਜੇ ਵੀ ~ਇੱਕ ਦਰਜਨ `https://github.com/…` ਸਤਰਾਂ ਦਿਖਾਈ ਦਿੰਦੀਆਂ ਹਨ; ਇਹ ਸਭ `marked` / `highlight.js` ਆਦਿ ਦੇ **ਲਾਇਸੈਂਸ / ਸਰੋਤ ਟਿੱਪਣੀਆਂ** ਅੰਦਰ ਹਨ — ਸਾਦਾ ਟੈਕਸਟ ਜੋ **ਕਦੇ ਬੇਨਤੀ ਨਹੀਂ ਚਲਾਉਂਦਾ**; ਓਪਨ-ਸੋਰਸ ਲਾਇਸੈਂਸਾਂ ਦਾ ਆਦਰ ਕਰਨ ਲਈ ਜਿਵੇਂ-ਦਾ-ਤਿਵੇਂ ਛੱਡਿਆ।

---

## 🛠️ ਸਰੋਤ ਤੋਂ ਬਿਲਡ

ਸਰੋਤ ਕੋਡ: <https://github.com/fwzheng/mdex>. ਬਿਲਡ ਹਦਾਇਤਾਂ ਲਈ ਰਿਪੋਜ਼ਟਰੀ ਵੇਖੋ (ਸੈਟਅੱਪ, ਨਿਰਭਰਤਾ ਤੇ ਕਮਾਂਡਾਂ ਉੱਥੇ ਦਸਤਾਵੇਜ਼ਿਤ ਹਨ)।

---

## 📁 Project structure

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
├── tsconfig.strict.json  # strict ਵ੍ਹਾਈਟਲਿਸਟ (ਸ਼ੁੱਧ ਮੋਡੀਊਲ ਪਹਿਲਾਂ ਹੀ `strict: true` ਨਾਲ ਜਾਂਚੇ ਗए)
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

## 🎨 Customization

| ਬਦਲਣ ਲਈ | ਕਿੱਥੇ |
| --- | --- |
| ਐਪ ਨਾਮ / Bundle ID | `src-tauri/tauri.conf.json` → `productName` / `identifier` |
| ਵਿੰਡੋ ਸਾਈਜ਼ | `tauri.conf.json` → `app.windows[0]` (ਡਿਫ਼ਾਲਟ 1200×750) |
| ਆਈਕਾਨ | ਸਰੋਤ ਚਿੱਤ੍ਰ ਬਦਲੋ, ਫਿਰ `npm run icon` |
| ਥੀਮ ਰੰਗ / ਫੌਂਟ | `app-shell.html` ਦੇ ਸਿਖਰ 'ਤੇ `:root` CSS ਵੇਰੀਏਬਲ |
| ਮੇਨੂ ਆਈਟਮਾਂ | `src-tauri/src/menu.rs` ਵਿੱਚ `build_menu()` |
| UI ਸਤਰਾਂ / ਮਦਦ ਡੌਕ | `src/app.js` ਵਿੱਚ `I18N` / `HELP_STRINGS` |
| ਡਿਪੈਂਡੈਂਸੀ ਵਰਜ਼ਨ | `tools/fetch-vendor.mjs` ਦੇ ਸਿਖਰ 'ਤੇ `VERSIONS` (ਫਿਰ `npm run fetch -- --force`) |

---

## 📄 License

ਇਸ ਪ੍ਰੋਜੈਕਟ ਦਾ ਆਪਣਾ ਕੋਡ **Apache License 2.0** ਅਧੀਨ ਓਪਨ-ਸ੍ਰੋਤ ਹੈ।

ਤੀਜੀ-ਧਿਰ ਭਾਗ: ਇਹ ਪ੍ਰੋਜੈਕਟ ਕੁਝ ਤੀਜੀ-ਧਿਰ ਭਾਗਾਂ (ਜਿਨ੍ਹਾਂ ਵਿੱਚ marked, KaTeX, highlight.js, DOMPurify, jsPDF, html2canvas-pro, turndown, mermaid, @retorquere/bibtex-parser ਤੇ Tauri ਆਦਿ ਸ਼ਾਮਲ ਹਨ ਪਰ ਸਿਰਫ਼ ਇਹਨਾਂ ਤੱਕ ਸੀਮਤ ਨਹੀਂ) ਦੀ ਵਰਤੋਂ ਕਰਦਾ ਹੈ; ਉਹਨਾਂ ਦੇ ਕਾਪੀਰਾਈਟ ਤੇ ਲਾਈਸੈਂਸ ਸੂਚਨਾਵਾਂ ਸੰਬੰਧਿਤ ਸ੍ਰੋਤ ਫ਼ਾਈਲਾਂ ਵਿੱਚ ਦਿੱਤੀਆਂ ਹਨ। ਇਹ ਭਾਗ ਕ੍ਰਮਵਾਰ MIT, BSD-3-Clause, Apache-2.0, MPL-2.0 ਆਦਿ ਓਪਨ-ਸ੍ਰੋਤ ਲਾਈਸੈਂਸ ਅਧੀਨ ਹਨ।

ਵੰਡ ਲੋੜਾਂ: Apache-2.0 ਲਾਈਸੈਂਸ ਮੁਤਾਬਕ, ਇਸ ਪ੍ਰੋਜੈਕਟ ਨੂੰ ਮੁੜ ਵੰਡਣ ਵੇਲੇ LICENSE ਤੇ NOTICE ਫ਼ਾਈਲਾਂ ਬਰਕਰਾਰ ਰੱਖਣੀਆਂ ਲਾਜ਼ਮੀ ਹਨ; ਜੇ ਤੁਸੀਂ ਕਿਸੇ ਸ੍ਰੋਤ ਫ਼ਾਈਲ ਨੂੰ ਸੋਧਦੇ ਹੋ ਤਾਂ ਸੰਬੰਧਿਤ ਫ਼ਾਈਲ ਵਿੱਚ ਤਬਦੀਲੀਆਂ ਸਪੱਸ਼ਟ ਦਰਸਾਓ।

---

## 📬 Contact

ਸਮੱਸਿਆਵਾਂ ਜਾਂ ਸੁਝਾਅ ਲਈ: **fw@spinss.cn**
