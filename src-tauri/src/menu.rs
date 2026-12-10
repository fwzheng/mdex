//! 原生菜单：17 语言文案表、菜单构建、语言切换。
//!
//! 从 lib.rs 拆出（改造路线 reports/06 阶段 4，纯搬家，行为未变）。

use crate::state::WindowState;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager};

/// 切换界面语言：用目标语言重建原生菜单。
#[tauri::command]
pub(crate) fn change_language(app: tauri::AppHandle, lang: String) -> Result<(), String> {
    let menu = build_menu(&app, &lang).map_err(|e| e.to_string())?;
    app.set_menu(menu).map_err(|e| e.to_string())?;
    // Win/Linux：app.set_menu 不保证覆盖之后创建的窗口，逐窗补一次确保所有窗口菜单同步。
    // 注：tauri::menu::Menu 无 clone/try_clone 且 set_menu 消耗所有权，无法复用同一实例，
    // 只能逐窗重建（#性能7 受 API 限制未优化；语言切换是低频操作，影响可忽略）。
    for (label, w) in app.webview_windows() {
        // AI 面板窗无菜单栏(创建时 remove_menu)，语言切换同步跳过它，避免又把菜单加回来
        if label.starts_with("ai-panel-") { continue; }
        if let Ok(m) = build_menu(&app, &lang) {
            let _ = w.set_menu(m);
        }
    }
    if let Some(st) = app.try_state::<WindowState>() {
        if let Ok(mut g) = st.lang.lock() {
            *g = lang.clone();
        }
    }
    // 通知其它窗口前端刷新工具栏文案
    let _ = app.emit("lang-changed", lang);
    Ok(())
}

/// 各语言的自定义菜单文案（预定义项由 macOS 系统本地化）。所有字段为字符串字面量（'static）。
/// export_pdf 字段保留供未来恢复「导出 PDF」菜单项使用，故整体允许死代码。
#[allow(dead_code)]
pub(crate) struct Labels {
    pub(crate) file: &'static str,
    pub(crate) edit: &'static str,
    pub(crate) format: &'static str,
    pub(crate) view: &'static str,
    pub(crate) window: &'static str,
    pub(crate) language: &'static str,
    pub(crate) new: &'static str,
    pub(crate) open: &'static str,
    pub(crate) open_folder: &'static str,
    pub(crate) load_bib: &'static str,
    pub(crate) clear_bib: &'static str,
    pub(crate) cite_example: &'static str,
    pub(crate) mermaid_example: &'static str,
    pub(crate) wiki_example: &'static str,
    pub(crate) close_file: &'static str,
    pub(crate) save: &'static str,
    pub(crate) save_as: &'static str,
    pub(crate) export_pdf: &'static str,
    /// 「文件 → 导出…」：转成 HTML / PDF / LaTeX 等格式的副本（多格式选择在前端弹窗完成）。与「另存为」分开（BUG-192）。
    pub(crate) export_as: &'static str,
    pub(crate) close_window: &'static str,
    pub(crate) bold: &'static str,
    pub(crate) italic: &'static str,
    pub(crate) code: &'static str,
    pub(crate) link: &'static str,
    pub(crate) h1: &'static str,
    pub(crate) h2: &'static str,
    pub(crate) h3: &'static str,
    pub(crate) quote: &'static str,
    pub(crate) ul: &'static str,
    pub(crate) ol: &'static str,
    pub(crate) task: &'static str,
    pub(crate) formula: &'static str,
    pub(crate) image: &'static str,
    pub(crate) table: &'static str,
    pub(crate) hr: &'static str,
    pub(crate) toggle_theme: &'static str,
    pub(crate) sync_scroll: &'static str,
    pub(crate) toggle_sidebar: &'static str,
    pub(crate) close_workspace: &'static str,
    pub(crate) split: &'static str,
    pub(crate) editor_only: &'static str,
    pub(crate) preview_only: &'static str,
    pub(crate) help: &'static str,
    pub(crate) help_intro: &'static str,
    pub(crate) mdex_example: &'static str,
    pub(crate) convert_md: &'static str,
    pub(crate) convert_html: &'static str,
    pub(crate) find: &'static str,
    pub(crate) replace: &'static str,
}

pub(crate) fn labels(lang: &str) -> Labels {
    match lang {
        "en" => Labels {
            file: "File", edit: "Edit", format: "Format", view: "View", window: "Window", language: "Language",
            new: "New", open: "Open…",
            open_folder: "Open Folder…",
            load_bib: "Load Bibliography…",
            clear_bib: "Unload Bibliography",
            cite_example: "Citation Example…", mermaid_example: "Mermaid Examples…", wiki_example: "Wikilink Example…", close_file: "Close Tab", save: "Save", save_as: "Save As…",
            export_pdf: "Export PDF…", export_as: "Export…", close_window: "Close Window",
            bold: "Bold", italic: "Italic", code: "Inline Code", link: "Link",
            h1: "Heading 1", h2: "Heading 2", h3: "Heading 3",
            quote: "Quote", ul: "Bullet List", ol: "Numbered List", task: "Task List",
            formula: "Math Block", image: "Insert Image…", table: "Table", hr: "Divider",
            toggle_theme: "Toggle Dark/Light", sync_scroll: "Toggle Sync Scroll",
            toggle_sidebar: "Toggle Sidebar", close_workspace: "Close Workspace",
            split: "Split View", editor_only: "Editor Only", preview_only: "Preview Only", help: "Help", help_intro: "MDeX Introduction", mdex_example: "MDeX Example…", convert_md: "Convert to Markdown", convert_html: "Convert to HTML", find: "Find", replace: "Replace",
        },
        "fr" => Labels {
            file: "Fichier", edit: "Édition", format: "Format", view: "Affichage", window: "Fenêtre", language: "Langue",
            new: "Nouveau", open: "Ouvrir…",
            open_folder: "Ouvrir un dossier…",
            load_bib: "Charger une bibliographie…",
            clear_bib: "Décharger la bibliographie",
            cite_example: "Exemple de citation…", mermaid_example: "Exemples Mermaid…", wiki_example: "Exemple Wikilink…", close_file: "Fermer l'onglet", save: "Enregistrer", save_as: "Enregistrer sous…",
            export_pdf: "Exporter en PDF…", export_as: "Exporter…", close_window: "Fermer la fenêtre",
            bold: "Gras", italic: "Italique", code: "Code en ligne", link: "Lien",
            h1: "Titre 1", h2: "Titre 2", h3: "Titre 3",
            quote: "Citation", ul: "Liste à puces", ol: "Liste numérotée", task: "Liste de tâches",
            formula: "Bloc mathématique", image: "Insérer une image…", table: "Tableau", hr: "Séparateur",
            toggle_theme: "Basculer sombre/clair", sync_scroll: "Basculer défilement synchronisé",
            toggle_sidebar: "Basculer la barre latérale", close_workspace: "Fermer l’espace de travail",
            split: "Vue scindée", editor_only: "Éditeur seul", preview_only: "Aperçu seul", help: "Aide", help_intro: "Introduction à MDeX", mdex_example: "Exemple MDeX…", convert_md: "Convertir en Markdown", convert_html: "Convertir en HTML", find: "Rechercher", replace: "Remplacer",
        },
        "de" => Labels {
            file: "Datei", edit: "Bearbeiten", format: "Format", view: "Ansicht", window: "Fenster", language: "Sprache",
            new: "Neu", open: "Öffnen…",
            open_folder: "Ordner öffnen…",
            load_bib: "Bibliothek laden…",
            clear_bib: "Bibliothek entladen",
            cite_example: "Zitierbeispiel…", mermaid_example: "Mermaid-Beispiele…", wiki_example: "Wikilink-Beispiel…", close_file: "Tab schließen", save: "Speichern", save_as: "Speichern unter…",
            export_pdf: "Als PDF exportieren…", export_as: "Exportieren…", close_window: "Fenster schließen",
            bold: "Fett", italic: "Kursiv", code: "Inline-Code", link: "Link",
            h1: "Überschrift 1", h2: "Überschrift 2", h3: "Überschrift 3",
            quote: "Zitat", ul: "Aufzählung", ol: "Nummerierung", task: "Aufgabenliste",
            formula: "Formelblock", image: "Bild einfügen…", table: "Tabelle", hr: "Trennlinie",
            toggle_theme: "Dunkel/Hell umschalten", sync_scroll: "Sync-Scrollen umschalten",
            toggle_sidebar: "Seitenleiste umschalten", close_workspace: "Arbeitsbereich schließen",
            split: "Geteilte Ansicht", editor_only: "Nur Editor", preview_only: "Nur Vorschau", help: "Hilfe", help_intro: "MDeX-Einführung", mdex_example: "MDeX-Beispiel…", convert_md: "In Markdown umwandeln", convert_html: "In HTML umwandeln", find: "Suchen", replace: "Ersetzen",
        },
        "ru" => Labels {
            file: "Файл", edit: "Правка", format: "Формат", view: "Вид", window: "Окно", language: "Язык",
            new: "Создать", open: "Открыть…",
            open_folder: "Открыть папку…",
            load_bib: "Загрузить библиографию…",
            clear_bib: "Выгрузить библиографию",
            cite_example: "Пример цитирования…", mermaid_example: "Примеры Mermaid…", wiki_example: "Пример Wikilink…", close_file: "Закрыть вкладку", save: "Сохранить", save_as: "Сохранить как…",
            export_pdf: "Экспорт в PDF…", export_as: "Экспорт…", close_window: "Закрыть окно",
            bold: "Полужирный", italic: "Курсив", code: "Код", link: "Ссылка",
            h1: "Заголовок 1", h2: "Заголовок 2", h3: "Заголовок 3",
            quote: "Цитата", ul: "Маркированный список", ol: "Нумерованный список", task: "Список задач",
            formula: "Формула", image: "Вставить изображение…", table: "Таблица", hr: "Разделитель",
            toggle_theme: "Тёмная/светлая тема", sync_scroll: "Синхр. прокрутка",
            toggle_sidebar: "Боковая панель", close_workspace: "Закрыть рабочую область",
            split: "Разделённый вид", editor_only: "Только редактор", preview_only: "Только предпросмотр", help: "Справка", help_intro: "Введение в MDeX", mdex_example: "Пример MDeX…", convert_md: "Преобразовать в Markdown", convert_html: "Преобразовать в HTML", find: "Найти", replace: "Заменить",
        },
        "it" => Labels {
            file: "File", edit: "Modifica", format: "Formato", view: "Visualizza", window: "Finestra", language: "Lingua",
            new: "Nuovo", open: "Apri…",
            open_folder: "Apri cartella…",
            load_bib: "Carica bibliografia…",
            clear_bib: "Scarica bibliografia",
            cite_example: "Esempio di citazione…", mermaid_example: "Esempi Mermaid…", wiki_example: "Esempio Wikilink…", close_file: "Chiudi scheda", save: "Salva", save_as: "Salva con nome…",
            export_pdf: "Esporta PDF…", export_as: "Esporta…", close_window: "Chiudi finestra",
            bold: "Grassetto", italic: "Corsivo", code: "Codice in linea", link: "Collegamento",
            h1: "Titolo 1", h2: "Titolo 2", h3: "Titolo 3",
            quote: "Citazione", ul: "Elenco puntato", ol: "Elenco numerato", task: "Elenco attività",
            formula: "Blocco formula", image: "Inserisci immagine…", table: "Tabella", hr: "Divisore",
            toggle_theme: "Toggle scuro/chiaro", sync_scroll: "Toggle scorrimento sincronizzato",
            toggle_sidebar: "Barra laterale", close_workspace: "Chiudi area di lavoro",
            split: "Vista divisa", editor_only: "Solo editor", preview_only: "Solo anteprima", help: "Aiuto", help_intro: "Introduzione a MDeX", mdex_example: "Esempio MDeX…", convert_md: "Converti in Markdown", convert_html: "Converti in HTML", find: "Trova", replace: "Sostituisci",
        },
        "ja" => Labels {
            file: "ファイル", edit: "編集", format: "書式", view: "表示", window: "ウィンドウ", language: "言語",
            new: "新規", open: "開く…",
            open_folder: "フォルダを開く…",
            load_bib: "文献ライブラリを読み込む…",
            clear_bib: "文献ライブラリを解除",
            cite_example: "文献引用の例…", mermaid_example: "Mermaid の例…", wiki_example: "Wikilink の例…", close_file: "タブを閉じる", save: "保存", save_as: "名前を付けて保存…",
            export_pdf: "PDF書き出し…", export_as: "エクスポート…", close_window: "ウィンドウを閉じる",
            bold: "太字", italic: "斜体", code: "インラインコード", link: "リンク",
            h1: "見出し 1", h2: "見出し 2", h3: "見出し 3",
            quote: "引用", ul: "箇条書き", ol: "番号付きリスト", task: "タスクリスト",
            formula: "数式ブロック", image: "画像を挿入…", table: "表", hr: "区切り線",
            toggle_theme: "ダーク/ライト切替", sync_scroll: "同期スクロール切替",
            toggle_sidebar: "サイドバー切替", close_workspace: "ワークスペースを閉じる",
            split: "分割表示", editor_only: "エディタのみ", preview_only: "プレビューのみ", help: "ヘルプ", help_intro: "MDeXの紹介", mdex_example: "MDeXの例…", convert_md: "Markdown に変換", convert_html: "HTML に変換", find: "検索", replace: "置換",
        },
        "ko" => Labels {
            file: "파일", edit: "편집", format: "서식", view: "보기", window: "창", language: "언어",
            new: "새로 만들기", open: "열기…",
            open_folder: "폴더 열기…",
            load_bib: "문헌고 불러오기…",
            clear_bib: "문헌고 해제",
            cite_example: "인용 예시…", mermaid_example: "Mermaid 예시…", wiki_example: "Wikilink 예시…", close_file: "탭 닫기", save: "저장", save_as: "다른 이름으로 저장…",
            export_pdf: "PDF 내보내기…", export_as: "내보내기…", close_window: "창 닫기",
            bold: "굵게", italic: "기울임", code: "인라인 코드", link: "링크",
            h1: "제목 1", h2: "제목 2", h3: "제목 3",
            quote: "인용", ul: "글머리 기호", ol: "번호 목록", task: "작업 목록",
            formula: "수식 블록", image: "이미지 삽입…", table: "표", hr: "구분선",
            toggle_theme: "다크/라이트 전환", sync_scroll: "동기 스크롤 전환",
            toggle_sidebar: "사이드바 전환", close_workspace: "작업 공간 닫기",
            split: "분할 보기", editor_only: "편집기만", preview_only: "미리보기만", help: "도움말", help_intro: "MDeX 소개", mdex_example: "MDeX 예시…", convert_md: "Markdown으로 변환", convert_html: "HTML로 변환", find: "찾기", replace: "바꾸기",
        },
        "es" => Labels {
            file: "Archivo", edit: "Editar", format: "Formato", view: "Ver", window: "Ventana", language: "Idioma",
            new: "Nuevo", open: "Abrir…",
            open_folder: "Abrir carpeta…",
            load_bib: "Cargar bibliografía…",
            clear_bib: "Descargar bibliografía",
            cite_example: "Ejemplo de citación…", mermaid_example: "Ejemplos de Mermaid…", wiki_example: "Ejemplo de Wikilink…", close_file: "Cerrar pestaña", save: "Guardar", save_as: "Guardar como…",
            export_pdf: "Exportar PDF…", export_as: "Exportar…", close_window: "Cerrar ventana",
            bold: "Negrita", italic: "Cursiva", code: "Código en línea", link: "Enlace",
            h1: "Encabezado 1", h2: "Encabezado 2", h3: "Encabezado 3",
            quote: "Cita", ul: "Lista con viñetas", ol: "Lista numerada", task: "Lista de tareas",
            formula: "Bloque de fórmula", image: "Insertar imagen…", table: "Tabla", hr: "Divisor",
            toggle_theme: "Alternar oscuro/claro", sync_scroll: "Alternar desplazamiento sincronizado",
            toggle_sidebar: "Alternar barra lateral", close_workspace: "Cerrar espacio de trabajo",
            split: "Vista dividida", editor_only: "Solo editor", preview_only: "Solo vista previa", help: "Ayuda", help_intro: "Introducción a MDeX", mdex_example: "Ejemplo de MDeX…", convert_md: "Convertir a Markdown", convert_html: "Convertir a HTML", find: "Buscar", replace: "Reemplazar",
        },
        "pt" => Labels {
            file: "Arquivo", edit: "Editar", format: "Formatar", view: "Ver", window: "Janela", language: "Idioma",
            new: "Novo", open: "Abrir…",
            open_folder: "Abrir pasta…",
            load_bib: "Carregar bibliografía…",
            clear_bib: "Descarregar bibliografia",
            cite_example: "Exemplo de citação…", mermaid_example: "Exemplos do Mermaid…", wiki_example: "Exemplo de Wikilink…", close_file: "Fechar guia", save: "Salvar", save_as: "Salvar como…",
            export_pdf: "Exportar PDF…", export_as: "Exportar…", close_window: "Fechar janela",
            bold: "Negrito", italic: "Itálico", code: "Código em linha", link: "Link",
            h1: "Cabeçalho 1", h2: "Cabeçalho 2", h3: "Cabeçalho 3",
            quote: "Citação", ul: "Lista com marcadores", ol: "Lista numerada", task: "Lista de tarefas",
            formula: "Bloco de fórmula", image: "Inserir imagem…", table: "Tabela", hr: "Divisor",
            toggle_theme: "Alternar escuro/claro", sync_scroll: "Alternar rolagem sincronizada",
            toggle_sidebar: "Alternar barra lateral", close_workspace: "Fechar espaço de trabalho",
            split: "Vista dividida", editor_only: "Apenas editor", preview_only: "Apenas pré-visualização", help: "Ajuda", help_intro: "Introdução ao MDeX", mdex_example: "Exemplo do MDeX…", convert_md: "Converter para Markdown", convert_html: "Converter para HTML", find: "Buscar", replace: "Substituir",
        },
        "ar" => Labels {
            file: "ملف", edit: "تحرير", format: "تنسيق", view: "عرض", window: "نافذة", language: "اللغة",
            new: "جديد", open: "فتح…",
            open_folder: "فتح مجلد…",
            load_bib: "تحميل المراجع…",
            clear_bib: "إلغاء تحميل المراجع",
            cite_example: "مثال على الاستشهاد…", mermaid_example: "أمثلة Mermaid…", wiki_example: "مثال Wikilink…", close_file: "إغلاق التبويب", save: "حفظ", save_as: "حفظ باسم…",
            export_pdf: "تصدير PDF…", export_as: "تصدير…", close_window: "إغلاق النافذة",
            bold: "عريض", italic: "مائل", code: "كود سطري", link: "رابط",
            h1: "عنوان 1", h2: "عنوان 2", h3: "عنوان 3",
            quote: "اقتباس", ul: "قائمة نقطية", ol: "قائمة مرقمة", task: "قائمة مهام",
            formula: "كتلة صيغة", image: "إدراج صورة…", table: "جدول", hr: "فاصل",
            toggle_theme: "تبديل داكن/فاتح", sync_scroll: "تبديل التمرير المتزامن",
            toggle_sidebar: "تبديل الشريط الجانبي", close_workspace: "إغلاق مساحة العمل",
            split: "عرض مقسم", editor_only: "المحرر فقط", preview_only: "المعاينة فقط", help: "مساعدة", help_intro: "مقدمة عن MDeX", mdex_example: "مثال MDeX…", convert_md: "تحويل إلى Markdown", convert_html: "تحويل إلى HTML", find: "بحث", replace: "استبدال",
        },
        "hi" => Labels {
            file: "फ़ाइल", edit: "संपादन", format: "प्रारूप", view: "दृश्य", window: "विंडो", language: "भाषा",
            new: "नया", open: "खोलें…",
            open_folder: "फ़ोल्डर खोलें…",
            load_bib: "ग्रंथ-सूची लोड करें…",
            clear_bib: "ग्रंथ-सूची अनलोड करें",
            cite_example: "उद्धरण उदाहरण…", mermaid_example: "Mermaid उदाहरण…", wiki_example: "Wikilink उदाहरण…", close_file: "टैब बंद करें", save: "सहेजें", save_as: "नाम से सहेजें…",
            export_pdf: "PDF निर्यात…", export_as: "निर्यात…", close_window: "विंडो बंद करें",
            bold: "बोल्ड", italic: "तिरछा", code: "इनलाइन कोड", link: "लिंक",
            h1: "शीर्षक 1", h2: "शीर्षक 2", h3: "शीर्षक 3",
            quote: "उद्धरण", ul: "बुलेट सूची", ol: "क्रमांकित सूची", task: "कार्य सूची",
            formula: "सूत्र खंड", image: "चित्र डालें…", table: "तालिका", hr: "विभाजक",
            toggle_theme: "गहरा/हल्का बदलें", sync_scroll: "सिंक स्क्रॉल बदलें",
            toggle_sidebar: "साइडबार टॉगल", close_workspace: "वर्कस्पेस बंद करें",
            split: "विभाजित दृश्य", editor_only: "केवल संपादक", preview_only: "केवल पूर्वावलोकन", help: "सहायता", help_intro: "MDeX परिचय", mdex_example: "MDeX उदाहरण…", convert_md: "Markdown में बदलें", convert_html: "HTML में बदलें", find: "खोजें", replace: "बदलें",
        },
        "pa" => Labels {
            file: "ਫ਼ਾਈਲ", edit: "ਸੰਪਾਦਨ", format: "ਫਾਰਮੈਟ", view: "ਵੇਖੋ", window: "ਵਿੰਡੋ", language: "ਭਾਸ਼ਾ",
            new: "ਨਵਾਂ", open: "ਖੋਲ੍ਹੋ…",
            open_folder: "ਫ਼ੋਲਡਰ ਖੋਲ੍ਹੋ…",
            load_bib: "ਗ੍ਰੰਥ-ਸੂਚੀ ਲੋਡ ਕਰੋ…",
            clear_bib: "ਗ੍ਰੰਥ-ਸੂਚੀ ਅਨਲੋਡ",
            cite_example: "ਹਵਾਲਾ ਉਦਾਹਰਣ…", mermaid_example: "Mermaid ਉਦਾਹਰਣ…", wiki_example: "Wikilink ਉਦਾਹਰਣ…", close_file: "ਟੈਬ ਬੰਦ", save: "ਸੰਭਾਲੋ", save_as: "ਨਾਮ ਨਾਲ ਸੰਭਾਲੋ…",
            export_pdf: "PDF ਨਿਰਯਾਤ…", export_as: "ਨਿਰਯਾਤ…", close_window: "ਵਿੰਡੋ ਬੰਦ",
            bold: "ਬੋਲਡ", italic: "ਤਿਰਛਾ", code: "ਇਨਲਾਈਨ ਕੋਡ", link: "ਲਿੰਕ",
            h1: "ਸਿਰਲੇਖ 1", h2: "ਸਿਰਲੇਖ 2", h3: "ਸਿਰਲੇਖ 3",
            quote: "ਹਵਾਲਾ", ul: "ਬੁਲੈਟ ਸੂਚੀ", ol: "ਅੰਕਿਤ ਸੂਚੀ", task: "ਕੰਮ ਸੂਚੀ",
            formula: "ਫਾਰਮੂਲਾ ਬਲਾਕ", image: "ਚਿੱਤਰ ਪਾਓ…", table: "ਸਾਰਣੀ", hr: "ਵੱਖਰੇਵਾਂ",
            toggle_theme: "ਗੂੜ੍ਹਾ/ਹਲਕਾ ਬਦਲੋ", sync_scroll: "ਸਿੰਕ ਸਕ੍ਰੌਲ ਬਦਲੋ",
            toggle_sidebar: "ਸਾਈਡਬਾਰ ਬਦਲੋ", close_workspace: "ਵਰਕਸਪੇਸ ਬੰਦ ਕਰੋ",
            split: "ਵੰਡੀ ਵੇਖੋ", editor_only: "ਸਿਰਫ਼ ਸੰਪਾਦਕ", preview_only: "ਸਿਰਫ਼ ਝਲਕ", help: "ਮਦਦ", help_intro: "MDeX ਜਾਣ-ਪਛਾਣ", mdex_example: "MDeX ਉਦਾਹਰਣ…", convert_md: "Markdown ਵਿੱਚ ਬਦਲੋ", convert_html: "HTML ਵਿੱਚ ਬਦਲੋ", find: "ਖੋਜੋ", replace: "ਬਦਲੋ",
        },
        "vi" => Labels {
            file: "Tệp", edit: "Soạn thảo", format: "Định dạng", view: "Xem", window: "Cửa sổ", language: "Ngôn ngữ",
            new: "Mới", open: "Mở…",
            open_folder: "Mở thư mục…",
            load_bib: "Nạp tài liệu tham khảo…",
            clear_bib: "Bỏ nạp tài liệu tham khảo",
            cite_example: "Ví dụ trích dẫn…", mermaid_example: "Ví dụ Mermaid…", wiki_example: "Ví dụ Wikilink…", close_file: "Đóng thẻ", save: "Lưu", save_as: "Lưu thành…",
            export_pdf: "Xuất PDF…", export_as: "Xuất…", close_window: "Đóng cửa sổ",
            bold: "Đậm", italic: "Nghiêng", code: "Mã nội dòng", link: "Liên kết",
            h1: "Tiêu đề 1", h2: "Tiêu đề 2", h3: "Tiêu đề 3",
            quote: "Trích dẫn", ul: "Danh sách đầu mục", ol: "Danh sách số", task: "Danh sách việc",
            formula: "Khối công thức", image: "Chèn ảnh…", table: "Bảng", hr: "Dòng phân cách",
            toggle_theme: "Tối/Sáng", sync_scroll: "Bật/Tắt đồng bộ cuộn",
            toggle_sidebar: "Chuyển đổi thanh bên", close_workspace: "Đóng không gian làm việc",
            split: "Chia đôi", editor_only: "Chỉ soạn thảo", preview_only: "Chỉ xem trước", help: "Trợ giúp", help_intro: "Giới thiệu MDeX", mdex_example: "Ví dụ MDeX…", convert_md: "Chuyển sang Markdown", convert_html: "Chuyển sang HTML", find: "Tìm", replace: "Thay thế",
        },
        "id" => Labels {
            file: "Berkas", edit: "Sunting", format: "Format", view: "Tampilan", window: "Jendela", language: "Bahasa",
            new: "Baru", open: "Buka…",
            open_folder: "Buka folder…",
            load_bib: "Muat Pustaka…",
            clear_bib: "Lepas Pustaka",
            cite_example: "Contoh Kutipan…", mermaid_example: "Contoh Mermaid…", wiki_example: "Contoh Wikilink…", close_file: "Tutup Tab", save: "Simpan", save_as: "Simpan Sebagai…",
            export_pdf: "Ekspor PDF…", export_as: "Ekspor…", close_window: "Tutup Jendela",
            bold: "Tebal", italic: "Miring", code: "Kode Sebaris", link: "Tautan",
            h1: "Judul 1", h2: "Judul 2", h3: "Judul 3",
            quote: "Kutipan", ul: "Daftar Poin", ol: "Daftar Bernomor", task: "Daftar Tugas",
            formula: "Blok Rumus", image: "Sisip Gambar…", table: "Tabel", hr: "Pemisah",
            toggle_theme: "Gelap/Terang", sync_scroll: "Aktif/Nonaktif Sinkron Gulir",
            toggle_sidebar: "Alihkan bilah samping", close_workspace: "Tutup ruang kerja",
            split: "Bagi", editor_only: "Editor", preview_only: "Pratinjau", help: "Bantuan", help_intro: "Pengenalan MDeX", mdex_example: "Contoh MDeX…", convert_md: "Konversi ke Markdown", convert_html: "Konversi ke HTML", find: "Cari", replace: "Ganti",
        },
        "ur" => Labels {
            file: "فائل", edit: "ترمیم", format: "تصور", view: "دیکھیں", window: "ونڈو", language: "زبان",
            new: "نیا", open: "کھولیں…",
            open_folder: "فولڈر کھولیں…",
            load_bib: "کتابیات لوڈ کریں…",
            clear_bib: "کتابیات ان لوڈ",
            cite_example: "اقتباس مثال…", mermaid_example: "Mermaid مثالیں…", wiki_example: "Wikilink مثال…", close_file: "ٹیب بند کریں", save: "محفوظ کریں", save_as: "اس نام سے محفوظ…",
            export_pdf: "PDF برآمد…", export_as: "برآمد…", close_window: "ونڈو بند کریں",
            bold: "موٹا", italic: "ترچھا", code: "ان لائن کوڈ", link: "ربط",
            h1: "سرخی 1", h2: "سرخی 2", h3: "سرخی 3",
            quote: "اقتباس", ul: "نقطہ فہرست", ol: "ترقیم فہرست", task: "فہرستِ کام",
            formula: "صیغہ بلاک", image: "تصویر داخل کریں…", table: "جدول", hr: "تقسیم کار",
            toggle_theme: "گہرا/ہلکا بدلیں", sync_scroll: "مطابقت اسکرول بدلیں",
            toggle_sidebar: "سائیڈبار ٹوگل", close_workspace: "ورک اسپیس بند کریں",
            split: "تقسیم", editor_only: "صرف ایڈیٹر", preview_only: "صرف پیش نظارہ", help: "مدد", help_intro: "MDeX تعارف", mdex_example: "MDeX مثال…", convert_md: "Markdown میں تبدیل", convert_html: "HTML میں تبدیل", find: "تلاش", replace: "تبدیل",
        },
        "mn" => Labels {
            file: "Файл", edit: "Засварлах", format: "Формат", view: "Харах", window: "Цонх", language: "Хэл",
            new: "Шинэ", open: "Нээх…",
            open_folder: "Фолдер нээх…",
            load_bib: "Номын сан ачаалах…",
            clear_bib: "Номын сан ачаалахгүй болгох",
            cite_example: "Эшлэлийн жишээ…", mermaid_example: "Mermaid жишээ…", wiki_example: "Wikilink жишээ…", close_file: "Таб хаах", save: "Хадгалах", save_as: "Өөр нэрээр хадгалах…",
            export_pdf: "PDF экспортлох…", export_as: "Экспорт…", close_window: "Цонх хаах",
            bold: "Тод", italic: "Налуу", code: "Шугаман код", link: "Холбоос",
            h1: "Гарчиг 1", h2: "Гарчиг 2", h3: "Гарчиг 3",
            quote: "Ишлэл", ul: "Цэгт жагсаалт", ol: "Дугаарласан жагсаалт", task: "Даалгаврын жагсаалт",
            formula: "Томьёоны блок", image: "Зураг оруулах…", table: "Хүснэгт", hr: "Хуваагч",
            toggle_theme: "Бараан/Цайвар сэлгэх", sync_scroll: "Синхрон гүйлгэх сэлгэх",
            toggle_sidebar: "Хажуугийн самбар шилжүүлэх", close_workspace: "Ажлын талбар хаах",
            split: "Хуваасан харагдац", editor_only: "Зөвхөн засварлагч", preview_only: "Зөвхөн урьдчилан харах", help: "Тусламж", help_intro: "MDeX-ийн танилцуулга", mdex_example: "MDeX жишээ…", convert_md: "Markdown болгох", convert_html: "HTML болгох", find: "Хайх", replace: "Солих",
        },
        _ => Labels {
            // 中文（默认）
            file: "文件", edit: "编辑", format: "格式", view: "视图", window: "窗口", language: "语言",
            new: "新建", open: "打开…",
            open_folder: "打开文件夹…",
            load_bib: "加载文献库…",
            clear_bib: "卸载文献库",
            cite_example: "文献引用示例…", mermaid_example: "Mermaid 图示例…", wiki_example: "Wikilink 示例…", close_file: "关闭标签页", save: "保存", save_as: "另存为…",
            export_pdf: "导出 PDF…", export_as: "导出…", close_window: "关闭窗口",
            bold: "加粗", italic: "斜体", code: "行内代码", link: "链接",
            h1: "标题 1", h2: "标题 2", h3: "标题 3",
            quote: "引用", ul: "无序列表", ol: "有序列表", task: "任务列表",
            formula: "公式块", image: "插入图片…", table: "表格", hr: "分割线",
            toggle_theme: "切换深色/浅色", sync_scroll: "切换同步滚动",
            toggle_sidebar: "切换侧栏", close_workspace: "关闭工作区",
            split: "左右分屏", editor_only: "仅编辑", preview_only: "仅预览", help: "帮助", help_intro: "MDeX简介", mdex_example: "MDeX 示例…", convert_md: "转为 Markdown", convert_html: "转为 HTML", find: "查找", replace: "替换",
        },
    }
}

/// 语言菜单项：每个语言用其本族语名（与当前界面语言无关）。
pub(crate) fn lang_item(app: &tauri::AppHandle, code: &str, name: &'static str) -> tauri::Result<MenuItem<tauri::Wry>> {
    MenuItem::with_id(app, format!("lang-{code}"), name, true, None::<&str>)
}

/// AI 设置菜单项文案（17 种语言；zh 为默认兜底）。文案与前端 I18N 的 aiSettings key 保持一致。
pub(crate) fn ai_settings_label(lang: &str) -> &'static str {
    match lang {
        "en" => "AI Settings",
        "fr" => "Paramètres AI",
        "de" => "AI-Einstellungen",
        "ru" => "Настройки AI",
        "it" => "Impostazioni AI",
        "ja" => "AI 設定",
        "ko" => "AI 설정",
        "es" => "Ajustes de IA",
        "pt" => "Configurações de IA",
        "ar" => "إعدادات AI",
        "hi" => "AI सेटिंग्स",
        "pa" => "AI ਸੈਟਿੰਗਾਂ",
        "vi" => "Cài đặt AI",
        "id" => "Pengaturan AI",
        "ur" => "AI ترتیبات",
        "mn" => "AI тохиргоо",
        _ => "AI 设置",
    }
}

pub(crate) fn build_menu(app: &tauri::AppHandle, lang: &str) -> tauri::Result<Menu<tauri::Wry>> {
    let l = labels(lang);

    // ===== 应用菜单（macOS 显示为加粗应用名；预定义项由系统本地化）=====
    let app_sub = Submenu::with_items(
        app,
        "MDeX",
        true,
        &[
            &PredefinedMenuItem::about(app, None, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, None)?,
        ],
    )?;

    // ===== 文件 =====
    let m_new = MenuItem::with_id(app, "new", l.new, true, None::<&str>)?;
    let m_open = MenuItem::with_id(app, "open", l.open, true, None::<&str>)?;
    let m_openfolder = MenuItem::with_id(app, "open-folder", l.open_folder, true, None::<&str>)?;
    let m_loadbib = MenuItem::with_id(app, "load-bib", l.load_bib, true, None::<&str>)?;
    let m_clearbib = MenuItem::with_id(app, "clear-bib", l.clear_bib, true, None::<&str>)?;
    let m_citeex = MenuItem::with_id(app, "cite-example", l.cite_example, true, None::<&str>)?;
    let m_mermaidex = MenuItem::with_id(app, "mermaid-example", l.mermaid_example, true, None::<&str>)?;
    let m_wikiex = MenuItem::with_id(app, "wiki-example", l.wiki_example, true, None::<&str>)?;
    let m_closefile = MenuItem::with_id(app, "close-file", l.close_file, true, None::<&str>)?;
    let m_save = MenuItem::with_id(app, "save", l.save, true, None::<&str>)?;
    let m_saveas = MenuItem::with_id(app, "save-as", l.save_as, true, None::<&str>)?;
    let m_export = MenuItem::with_id(app, "export", l.export_as, true, None::<&str>)?;
    let m_convmd = MenuItem::with_id(app, "convert-md", l.convert_md, true, None::<&str>)?;
    let m_convhtml = MenuItem::with_id(app, "convert-html", l.convert_html, true, None::<&str>)?;
    let m_close = MenuItem::with_id(app, "close", l.close_window, true, None::<&str>)?;
    let file_sub = Submenu::with_items(
        app,
        l.file,
        true,
        &[
            &m_new,
            &m_open,
            &m_openfolder,
            &m_loadbib,
            &m_clearbib,
            &m_closefile,
            &PredefinedMenuItem::separator(app)?,
            &m_save,
            &m_saveas,
            &m_export,
            &PredefinedMenuItem::separator(app)?,
            &m_convmd,
            &m_convhtml,
            &PredefinedMenuItem::separator(app)?,
            &m_close,
        ],
    )?;

    // ===== 编辑（预定义项 + 查找替换）=====
    let m_find = MenuItem::with_id(app, "find", l.find, true, None::<&str>)?;
    let m_replace = MenuItem::with_id(app, "replace", l.replace, true, None::<&str>)?;
    let m_aisettings = MenuItem::with_id(app, "ai-settings", ai_settings_label(lang), true, None::<&str>)?;
    let edit_sub = Submenu::with_items(
        app,
        l.edit,
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &m_find,
            &m_replace,
            &PredefinedMenuItem::separator(app)?,
            &m_aisettings,
        ],
    )?;

    // ===== 格式 =====
    let format_sub = Submenu::with_items(
        app,
        l.format,
        true,
        &[
            &MenuItem::with_id(app, "bold", l.bold, true, None::<&str>)?,
            &MenuItem::with_id(app, "italic", l.italic, true, None::<&str>)?,
            &MenuItem::with_id(app, "code", l.code, true, None::<&str>)?,
            &MenuItem::with_id(app, "link", l.link, true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "h1", l.h1, true, None::<&str>)?,
            &MenuItem::with_id(app, "h2", l.h2, true, None::<&str>)?,
            &MenuItem::with_id(app, "h3", l.h3, true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "quote", l.quote, true, None::<&str>)?,
            &MenuItem::with_id(app, "ul", l.ul, true, None::<&str>)?,
            &MenuItem::with_id(app, "ol", l.ol, true, None::<&str>)?,
            &MenuItem::with_id(app, "task", l.task, true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "formula", l.formula, true, None::<&str>)?,
            &MenuItem::with_id(app, "image", l.image, true, None::<&str>)?,
            &MenuItem::with_id(app, "table", l.table, true, None::<&str>)?,
            &MenuItem::with_id(app, "hr", l.hr, true, None::<&str>)?,
        ],
    )?;

    // ===== 视图 =====
    // 视图菜单：切换侧栏（带加速键——隐藏后 × 不可见，唯一键盘恢复途径）+ 关闭工作区
    let m_sidebar = MenuItem::with_id(app, "toggle-sidebar", l.toggle_sidebar, true, Some("CmdOrCtrl+Shift+B"))?;
    let m_closews = MenuItem::with_id(app, "close-workspace", l.close_workspace, true, None::<&str>)?;
    let view_sub = Submenu::with_items(
        app,
        l.view,
        true,
        &[
            &MenuItem::with_id(app, "toggle-theme", l.toggle_theme, true, None::<&str>)?,
            &MenuItem::with_id(app, "sync-scroll", l.sync_scroll, true, None::<&str>)?,
            &m_sidebar,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "view-split", l.split, true, None::<&str>)?,
            &MenuItem::with_id(app, "view-editor", l.editor_only, true, None::<&str>)?,
            &MenuItem::with_id(app, "view-preview", l.preview_only, true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &m_closews,
        ],
    )?;

    // ===== 语言（每个语言用本族语名）=====
    let lang_sub = Submenu::with_items(
        app,
        l.language,
        true,
        &[
            &lang_item(app, "zh", "中文")?,
            &lang_item(app, "en", "English")?,
            &lang_item(app, "fr", "Français")?,
            &lang_item(app, "de", "Deutsch")?,
            &lang_item(app, "ru", "Русский")?,
            &lang_item(app, "it", "Italiano")?,
            &lang_item(app, "ja", "日本語")?,
            &lang_item(app, "ko", "한국어")?,
            &lang_item(app, "es", "Español")?,
            &lang_item(app, "pt", "Português")?,
            &lang_item(app, "ar", "العربية")?,
            &lang_item(app, "hi", "हिन्दी")?,
            &lang_item(app, "pa", "ਪੰਜਾਬੀ")?,
            &lang_item(app, "vi", "Tiếng Việt")?,
            &lang_item(app, "id", "Bahasa Indonesia")?,
            &lang_item(app, "ur", "اردو")?,
            &lang_item(app, "mn", "Монгол (Кирилл)")?,
        ],
    )?;

    // ===== 窗口（预定义项，系统本地化）=====
    let win_sub = Submenu::with_items(
        app,
        l.window,
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::fullscreen(app, None)?,
        ],
    )?;

    // ===== 帮助 =====
    // 菜单项「MDeX简介」(id=help) 打开帮助弹窗；菜单栏标题仍为「帮助」(l.help)。
    let help_item = MenuItem::with_id(app, "help", l.help_intro, true, None::<&str>)?;
    let m_mdexex = MenuItem::with_id(app, "mdex-example", l.mdex_example, true, None::<&str>)?;
    let help_sub = Submenu::with_items(
        app,
        l.help,
        true,
        &[
            &help_item,
            &PredefinedMenuItem::separator(app)?,
            &m_mdexex,
            &m_citeex,
            &m_mermaidex,
            &m_wikiex,
        ],
    )?;

    Menu::with_items(app, &[&app_sub, &file_sub, &edit_sub, &format_sub, &view_sub, &lang_sub, &win_sub, &help_sub])
}
