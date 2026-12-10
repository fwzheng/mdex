// SPDX-License-Identifier: Apache-2.0
//
// 帮助文档
//
// 从 src/app.js 抽出的模块（改造路线 reports/06 阶段 1.5）。整段声明搬进工厂函数，对外用到的函数由工厂 return。
// 依赖全部显式列出，并一律经 deps.x 惰性访问（不在创建时求值）：可变状态不会在创建时被固化，
// 也不依赖各段的抽取顺序。
import { $ } from "./dom.mjs";
import { t, getLang } from "../i18n/index.mjs";

export function createHelp(deps) {
  // 帮助正文随界面语言切换；17 种界面语言各有对应文案。代码片段（快捷键、Markdown 语法）跨语言共用。
  // 帮助文档「联系我们」区两个外部链接（GitHub 源码 / 下载站点）的本地化标签。URL 本身各语言相同。
  const LINK_LABELS = {
    zh: { source: "源代码", download: "下载站点" },
    en: { source: "Source code", download: "Download" },
    fr: { source: "Code source", download: "Téléchargement" },
    de: { source: "Quellcode", download: "Download" },
    ru: { source: "Исходный код", download: "Скачать" },
    it: { source: "Codice sorgente", download: "Download" },
    ja: { source: "ソースコード", download: "ダウンロード" },
    ko: { source: "소스 코드", download: "다운로드" },
    es: { source: "Código fuente", download: "Descarga" },
    pt: { source: "Código-fonte", download: "Download" },
    ar: { source: "الكود المصدري", download: "تنزيل" },
    hi: { source: "स्रोत कोड", download: "डाउनलोड" },
    pa: { source: "ਸਰੋਤ ਕੋਡ", download: "ਡਾਊਨਲੋਡ" },
    vi: { source: "Mã nguồn", download: "Tải xuống" },
    id: { source: "Kode sumber", download: "Unduh" },
    ur: { source: "سورس کوڈ", download: "ڈاؤن لوڈ" },
    mn: { source: "Эх код", download: "Татаж авах" },
  };
  // 文字颜色按钮的本地化：title=鼠标悬停标题，coloredText=无选区时插入的占位文字。
  const COLOR_I18N = {
    zh: { color: "文字颜色", coloredText: "彩色文字" },
    en: { color: "Text color", coloredText: "colored text" },
    fr: { color: "Couleur du texte", coloredText: "texte coloré" },
    de: { color: "Textfarbe", coloredText: "farbiger Text" },
    ru: { color: "Цвет текста", coloredText: "цветной текст" },
    it: { color: "Colore del testo", coloredText: "testo colorato" },
    ja: { color: "文字の色", coloredText: "色付きテキスト" },
    ko: { color: "글자 색", coloredText: "색상 글자" },
    es: { color: "Color del texto", coloredText: "texto de color" },
    pt: { color: "Cor do texto", coloredText: "texto colorido" },
    ar: { color: "لون النص", coloredText: "نص ملوّن" },
    hi: { color: "पाठ रंग", coloredText: "रंगीन पाठ" },
    pa: { color: "ਟੈਕਸਟ ਰੰਗ", coloredText: "ਰੰਗੀਨ ਟੈਕਸਟ" },
    vi: { color: "Màu chữ", coloredText: "văn bản màu" },
    id: { color: "Warna teks", coloredText: "teks berwarna" },
    ur: { color: "متن کا رنگ", coloredText: "رنگین متن" },
    mn: { color: "Текстний өнгө", coloredText: "өнгөт бичвэр" },
  };
  function colorI18n() { return COLOR_I18N[getLang()] || COLOR_I18N.en; }
  // Mermaid 图查看器（点击放大弹窗）的本地化文案。回退 en（与 COLOR_I18N/NAV_I18N 同策略）。
  const MERMAID_I18N = {
    zh: { title: "Mermaid 图", imageTitle: "图片", center: "居中（保持缩放）", zoomIn: "放大", zoomOut: "缩小", reset: "重置缩放", fullscreen: "全屏", exitFullscreen: "退出全屏", close: "关闭", hint: "滚轮缩放 · 拖拽平移" },
    en: { title: "Mermaid Diagram", imageTitle: "Image", center: "Center (keep zoom)", zoomIn: "Zoom in", zoomOut: "Zoom out", reset: "Reset zoom", fullscreen: "Fullscreen", exitFullscreen: "Exit fullscreen", close: "Close", hint: "Scroll to zoom · Drag to pan" },
    fr: { title: "Diagramme Mermaid", imageTitle: "Image", center: "Centrer (zoom constant)", zoomIn: "Agrandir", zoomOut: "Réduire", reset: "Réinitialiser le zoom", fullscreen: "Plein écran", exitFullscreen: "Quitter le plein écran", close: "Fermer", hint: "Molette pour zoomer · Glisser pour déplacer" },
    de: { title: "Mermaid-Diagramm", imageTitle: "Bild", center: "Zentrieren (Zoom behalten)", zoomIn: "Vergrößern", zoomOut: "Verkleinern", reset: "Zoom zurücksetzen", fullscreen: "Vollbild", exitFullscreen: "Vollbild beenden", close: "Schließen", hint: "Scrollen zum Zoomen · Ziehen zum Verschieben" },
    ru: { title: "Диаграмма Mermaid", imageTitle: "Изображение", center: "Центрировать (без изменения масштаба)", zoomIn: "Увеличить", zoomOut: "Уменьшить", reset: "Сбросить масштаб", fullscreen: "Во весь экран", exitFullscreen: "Выйти из полноэкранного режима", close: "Закрыть", hint: "Колесо для масштаба · Перетаскивание для сдвига" },
    it: { title: "Diagramma Mermaid", imageTitle: "Immagine", center: "Centra (mantieni zoom)", zoomIn: "Ingrandisci", zoomOut: "Riduci", reset: "Reimposta zoom", fullscreen: "Schermo intero", exitFullscreen: "Esci da schermo intero", close: "Chiudi", hint: "Scorri per zoom · Trascina per spostare" },
    ja: { title: "Mermaid 図", imageTitle: "画像", center: "中央に配置（ズーム維持）", zoomIn: "拡大", zoomOut: "縮小", reset: "ズームをリセット", fullscreen: "全画面", exitFullscreen: "全画面を終了", close: "閉じる", hint: "スクロールでズーム · ドラッグで移動" },
    ko: { title: "Mermaid 다이어그램", imageTitle: "이미지", center: "가운데 (확대 유지)", zoomIn: "확대", zoomOut: "축소", reset: "확대 초기화", fullscreen: "전체 화면", exitFullscreen: "전체 화면 종료", close: "닫기", hint: "스크롤로 확대 · 드래그로 이동" },
    es: { title: "Diagrama Mermaid", imageTitle: "Imagen", center: "Centrar (mantener zoom)", zoomIn: "Acercar", zoomOut: "Alejar", reset: "Restablecer zoom", fullscreen: "Pantalla completa", exitFullscreen: "Salir de pantalla completa", close: "Cerrar", hint: "Rueda para zoom · Arrastrar para mover" },
    pt: { title: "Diagrama Mermaid", imageTitle: "Imagem", center: "Centralizar (manter zoom)", zoomIn: "Ampliar", zoomOut: "Reduzir", reset: "Redefinir zoom", fullscreen: "Tela cheia", exitFullscreen: "Sair da tela cheia", close: "Fechar", hint: "Roda para zoom · Arrastar para mover" },
    ar: { title: "مخطط Mermaid", imageTitle: "صورة", center: "توسيط (مع الحفاظ على التكبير)", zoomIn: "تكبير", zoomOut: "تصغير", reset: "إعادة ضبط التكبير", fullscreen: "ملء الشاشة", exitFullscreen: "إنهاء ملء الشاشة", close: "إغلاق", hint: "العجلة للتقريب · السحب للتحريك" },
    hi: { title: "Mermaid आरेख", imageTitle: "छवि", center: "केंद्रित करें (ज़ूम बनाए रखें)", zoomIn: "बड़ा करें", zoomOut: "छोटा करें", reset: "ज़ूम रीसेट", fullscreen: "पूर्ण स्क्रीन", exitFullscreen: "पूर्ण स्क्रीन से बाहर", close: "बंद करें", hint: "ज़ूम के लिए स्क्रॉल · खिसकाने के लिए खींचें" },
    pa: { title: "Mermaid ਚਿੱਤਰ", imageTitle: "ਚਿੱਤਰ", center: "ਕੇਂਦਰਿਤ (ਜ਼ੂਮ ਬਰਕਰਾਰ)", zoomIn: "ਜ਼ੂਮ ਇਨ", zoomOut: "ਜ਼ੂਮ ਆਉਟ", reset: "ਜ਼ੂਮ ਰੀਸੈਟ", fullscreen: "ਪੂਰੀ ਸਕਰੀਨ", exitFullscreen: "ਪੂਰੀ ਸਕਰੀਨ ਬੰਦ", close: "ਬੰਦ ਕਰੋ", hint: "ਜ਼ੂਮ ਲਈ ਸਕ੍ਰੋਲ · ਹਿਲਾਉਣ ਲਈ ਖਿੱਚੋ" },
    vi: { title: "Sơ đồ Mermaid", imageTitle: "Hình ảnh", center: "Căn giữa (giữ zoom)", zoomIn: "Phóng to", zoomOut: "Thu nhỏ", reset: "Đặt lại zoom", fullscreen: "Toàn màn hình", exitFullscreen: "Thoát toàn màn hình", close: "Đóng", hint: "Cuộn để zoom · Kéo để di chuyển" },
    id: { title: "Diagram Mermaid", imageTitle: "Gambar", center: "Tengah (pertahankan zoom)", zoomIn: "Perbesar", zoomOut: "Perkecil", reset: "Reset zoom", fullscreen: "Layar penuh", exitFullscreen: "Keluar layar penuh", close: "Tutup", hint: "Gulir untuk zoom · Seret untuk geser" },
    ur: { title: "Mermaid خاکہ", imageTitle: "تصویر", center: "مرکز (زوم برقرار)", zoomIn: "زوم اِن", zoomOut: "زوم آؤٹ", reset: "زوم ری سیٹ", fullscreen: "پوری اسکرین", exitFullscreen: "پوری اسکرین سے نکلیں", close: "بند کریں", hint: "زوم کے لیے اسکرول · منتقل کرنے کے لیے گھسیٹیں" },
    mn: { title: "Mermaid диаграмм", imageTitle: "Зураг", center: "Төвлөрөх (томруулалт хадгалах)", zoomIn: "Томруулах", zoomOut: "Жижиглэх", reset: "Хэмжээ шинэчлэх", fullscreen: "Бүтэн дэлгэц", exitFullscreen: "Бүтэн дэлгэцээс гарах", close: "Хаах", hint: "Жолоогоор томруул · Чирж шилжүүл" },
  };
  function mermaidI18n() { return MERMAID_I18N[getLang()] || MERMAID_I18N.en; }
  // 编辑区/预览区字体缩放控件的本地化文案。回退 en（与 COLOR_I18N/NAV_I18N 同策略）。
  const ZOOM_I18N = {
    zh: { zoomIn: "放大", zoomOut: "缩小", reset: "重置字号" },
    en: { zoomIn: "Zoom in", zoomOut: "Zoom out", reset: "Reset font size" },
    fr: { zoomIn: "Agrandir", zoomOut: "Réduire", reset: "Réinitialiser la taille" },
    de: { zoomIn: "Vergrößern", zoomOut: "Verkleinern", reset: "Schriftgröße zurücksetzen" },
    ru: { zoomIn: "Увеличить", zoomOut: "Уменьшить", reset: "Сбросить размер шрифта" },
    it: { zoomIn: "Ingrandisci", zoomOut: "Riduci", reset: "Reimposta dimensione" },
    ja: { zoomIn: "拡大", zoomOut: "縮小", reset: "文字サイズをリセット" },
    ko: { zoomIn: "확대", zoomOut: "축소", reset: "글자 크기 초기화" },
    es: { zoomIn: "Acercar", zoomOut: "Alejar", reset: "Restablecer tamaño" },
    pt: { zoomIn: "Ampliar", zoomOut: "Reduzir", reset: "Redefinir tamanho" },
    ar: { zoomIn: "تكبير", zoomOut: "تصغير", reset: "إعادة ضبط حجم الخط" },
    hi: { zoomIn: "बड़ा करें", zoomOut: "छोटा करें", reset: "फ़ॉन्ट आकार रीसेट" },
    pa: { zoomIn: "ਜ਼ੂਮ ਇਨ", zoomOut: "ਜ਼ੂਮ ਆਉਟ", reset: "ਫੌਂਟ ਆਕਾਰ ਰੀਸੈਟ" },
    vi: { zoomIn: "Phóng to", zoomOut: "Thu nhỏ", reset: "Đặt lại cỡ chữ" },
    id: { zoomIn: "Perbesar", zoomOut: "Perkecil", reset: "Reset ukuran font" },
    ur: { zoomIn: "زوم اِن", zoomOut: "زوم آؤٹ", reset: "فونٹ سائز ری سیٹ" },
    mn: { zoomIn: "Томруулах", zoomOut: "Жижиглэх", reset: "Фонтын хэмжээ шинэчлэх" },
  };
  function zoomI18n() { return ZOOM_I18N[getLang()] || ZOOM_I18N.en; }
  // 图片文件夹重名自动改名时的提示。{n}=新文件夹名。回退 en。
  const IMG_I18N = {
    zh: { renamed: "目标已有同名文件夹，图片文件夹已改名为 {n}" },
    en: { renamed: "A folder with the same name already exists; image folder renamed to {n}" },
    fr: { renamed: "Un dossier de même nom existait déjà ; dossier d'images renommé en {n}" },
    de: { renamed: "Ein Ordner gleichen Namens existierte bereits; Bildordner umbenannt in {n}" },
    ru: { renamed: "Папка с таким именем уже существовала; папка изображений переименована в {n}" },
    it: { renamed: "Esisteva già una cartella con lo stesso nome; cartella immagini rinominata in {n}" },
    ja: { renamed: "同名フォルダが既存のため、画像フォルダを {n} に変更しました" },
    ko: { renamed: "같은 이름의 폴더가 있어 이미지 폴더 이름을 {n}(으)로 바꿨습니다" },
    es: { renamed: "Ya existía una carpeta con el mismo nombre; carpeta de imágenes renombrada a {n}" },
    pt: { renamed: "Já existia uma pasta com o mesmo nome; pasta de imagens renomeada para {n}" },
    ar: { renamed: "كانت هناك مجلدات بنفس الاسم؛ تمت إعادة تسمية مجلد الصور إلى {n}" },
    hi: { renamed: "उसी नाम का फ़ोल्डर पहले से था; छवि फ़ोल्डर का नाम बदलकर {n} कर दिया गया" },
    pa: { renamed: "ਉਹੀ ਨਾਮ ਵਾਲਾ ਫੋਲਡਰ ਪਹਿਲਾਂ ਸੀ; ਚਿੱਤਰ ਫੋਲਡਰ ਦਾ ਨਾਮ {n} ਕਰ ਦਿੱਤਾ ਗਿਆ" },
    vi: { renamed: "Đã có thư mục cùng tên; thư mục hình ảnh đã đổi thành {n}" },
    id: { renamed: "Folder dengan nama yang sama sudah ada; folder gambar diubah namanya menjadi {n}" },
    ur: { renamed: "اسی نام کا فولڈر پہلے سے تھا؛ تصویر فولڈر کا نام {n} کر دیا گیا" },
    mn: { renamed: "Ижил нэртэй хавтас байсан тул зургийн хавтасыг {n} болгов" },
  };
  function imgI18n() { return IMG_I18N[getLang()] || IMG_I18N.en; }
  // 返回/前进按钮的本地化标题。
  const NAV_I18N = {
    zh: { back: "返回", fwd: "前进" },
    en: { back: "Back", fwd: "Forward" },
    fr: { back: "Retour", fwd: "Suivant" },
    de: { back: "Zurück", fwd: "Vor" },
    ru: { back: "Назад", fwd: "Вперёд" },
    it: { back: "Indietro", fwd: "Avanti" },
    ja: { back: "戻る", fwd: "進む" },
    ko: { back: "뒤로", fwd: "앞으로" },
    es: { back: "Atrás", fwd: "Adelante" },
    pt: { back: "Voltar", fwd: "Avançar" },
    ar: { back: "رجوع", fwd: "للأمام" },
    hi: { back: "पीछे", fwd: "आगे" },
    pa: { back: "ਪਿੱਛੇ", fwd: "ਅੱਗੇ" },
    vi: { back: "Lùi", fwd: "Tiến" },
    id: { back: "Mundur", fwd: "Maju" },
    ur: { back: "پیچھے", fwd: "آگے" },
    mn: { back: "Буцах", fwd: "Урагш" },
  };
  function navI18n() { return NAV_I18N[getLang()] || NAV_I18N.en; }
  function buildHelp(s) {
    const ll = LINK_LABELS[getLang()] || LINK_LABELS.en;
    const pairs = (arr) => "<ul>" + arr.map((f) => "<li><strong>" + f.b + "</strong>" + f.t + "</li>").join("") + "</ul>";
    const lis = (arr) => "<ul>" + arr.map((x) => "<li>" + x + "</li>").join("") + "</ul>";
    const rows = (arr) => arr.map((r) => "<tr><td><code>" + r.k + "</code></td><td>" + r.a + "</td></tr>").join("");
    return [
      "<p class=\"pron-line\"><strong>MDeX</strong> · " + s.pPron + "</p>",
      "<p>" + s.pIntro.replace("{ver}", deps.appVersion || "3.0.0") + "</p>",
      "<h2>" + s.hFeatures + "</h2>", pairs(s.features),
      "<h2>" + s.hShortcuts + "</h2>", "<p>" + s.pShortcut + "</p>",
      "<table><tr><th>" + s.thKey + "</th><th>" + s.thAction + "</th></tr>" + rows(s.shortcuts) + "</table>",
      "<h2>" + s.hMd + "</h2>", lis(s.md),
      "<h2>" + s.hMath + "</h2>", lis(s.math),
      "<h2>" + s.hCite + "</h2>", lis(s.cite),
      "<h2>" + s.hWiki + "</h2>", lis(s.wiki),
      "<h2>" + s.hExport + "</h2>", "<p>" + s.pExport + "</p>", pairs(s.export),
      "<h2>" + s.hLicense + "</h2>", "<p>" + s.pLicense + "</p>",
      "<h2>" + s.hContact + "</h2>", "<p>" + s.pContact + "</p>",
      "<div class=\"contact\"><a href=\"mailto:fw@spinss.cn\">fw@spinss.cn</a></div>",
    ].join("");
  }
  // 文献引用帮助：按「情形」分组介绍，中英两版；其余界面语言复用英文版
  const HELP_STRINGS = window.HELP_DATA.HELP_STRINGS;
  function helpContent() { return buildHelp(HELP_STRINGS[getLang()] || HELP_STRINGS.en); }
  function openHelp() {
    $("help-title").textContent = t("helpIntro");
    $("help-body").innerHTML = helpContent();
    $("help-body").scrollTop = 0;
    $("help-mask").hidden = false;
  }
  function closeHelp() { $("help-mask").hidden = true; }
  $("help-close").onclick = closeHelp;
  $("help-mask").addEventListener("click", (e) => { if (e.target === $("help-mask")) closeHelp(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("help-mask").hidden) closeHelp(); });

  return { colorI18n, mermaidI18n, zoomI18n, imgI18n, navI18n, openHelp };
}
