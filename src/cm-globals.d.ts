// CodeMirror 聚合全局的类型声明。
// 运行时：src/cm-entry.js 经 esbuild 打成 vendor/codemirror.js，挂 window.CM；
// 类型：直接取自 node_modules/@codemirror/* 的 .d.ts（与 build:cm 的打包源同一份、由 package-lock 锁定），
// 所以 CM.* 的每个调用点都能按真实签名校验，而不是 any。
//
// 约定：cm-entry.js 的 `window.CM = {…}` 键集合必须与本文件 `CmApi` 的键集合完全一致
// （tools/test-pure.mjs 有断言）。新增 API 的步骤：
//   1. src/cm-entry.js import 并加入 window.CM；2. 这里补一行类型；3. `npm run build:cm` 重新生成 vendor。

type CMState = typeof import("@codemirror/state");
type CMView = typeof import("@codemirror/view");
type CMCommands = typeof import("@codemirror/commands");
type CMSearch = typeof import("@codemirror/search");
type CMLanguage = typeof import("@codemirror/language");
type CMMarkdown = typeof import("@codemirror/lang-markdown");

type CmApi = {
  // state
  EditorState: CMState["EditorState"];
  EditorSelection: CMState["EditorSelection"];
  Transaction: CMState["Transaction"];
  StateField: CMState["StateField"];
  StateEffect: CMState["StateEffect"];
  // view
  EditorView: CMView["EditorView"];
  keymap: CMView["keymap"];
  lineNumbers: CMView["lineNumbers"];
  highlightActiveLine: CMView["highlightActiveLine"];
  highlightSpecialChars: CMView["highlightSpecialChars"];
  Decoration: CMView["Decoration"];
  ViewPlugin: CMView["ViewPlugin"];
  WidgetType: CMView["WidgetType"];
  drawSelection: CMView["drawSelection"];
  // commands
  history: CMCommands["history"];
  historyKeymap: CMCommands["historyKeymap"];
  defaultKeymap: CMCommands["defaultKeymap"];
  undo: CMCommands["undo"];
  redo: CMCommands["redo"];
  indentWithTab: CMCommands["indentWithTab"];
  // search
  search: CMSearch["search"];
  openSearchPanel: CMSearch["openSearchPanel"];
  searchKeymap: CMSearch["searchKeymap"];
  highlightSelectionMatches: CMSearch["highlightSelectionMatches"];
  // language
  syntaxHighlighting: CMLanguage["syntaxHighlighting"];
  defaultHighlightStyle: CMLanguage["defaultHighlightStyle"];
  HighlightStyle: CMLanguage["HighlightStyle"];
  // markdown
  markdown: CMMarkdown["markdown"];
};

declare const CM: CmApi;

interface Window {
  CM?: CmApi;
}
