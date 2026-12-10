// 外部全局声明（vendor 库 + Tauri 桥），供 src/app.js 的 // @ts-check 使用。
// 这些库由 tools/build-html.mjs 在构建期内联，运行时确存在于全局；类型暂以 any 标注
// （不校验 vendor 内部实现），目的是消除"未声明名"噪音，并让 src/app.js 的 DOM/Tab 校验生效。

declare const marked: any;
declare const DOMPurify: any;
declare const katex: any;
declare const hljs: any;
declare const mermaid: any;
declare const renderMathInElement: any;
declare const TurndownService: any;
declare const turndownPluginGfm: any;
declare const BibTeXParser: any;

interface Window {
  __TAURI__: any;
  marked?: any;
  DOMPurify?: any;
  katex?: any;
  hljs?: any;
  mermaid?: any;
  renderMathInElement?: any;
  TurndownService?: any;
  turndownPluginGfm?: any;
  BibTeXParser?: any;
  jspdf?: any;
  html2canvas?: any;
  svg2pdf?: any;

  // 纯数据模块挂的全局（src/help.js），构建期内联、必须先于 app.js 加载。
  // （界面文案 src/i18n.js 已改为 ES 模块导出，经 src/i18n/index.mjs 导入，不再挂 window。）
  HELP_DATA?: { HELP_STRINGS: Record<string, HelpLang> };

  // 调试/测试钩子：app.js 暴露给 tools/test-*.mjs（回归测试经它们驱动编辑器与同步链路）
  __cm?: import("@codemirror/view").EditorView;
  __aiSelTest?: (start?: number | null, end?: number | null) => void;
  __sbClickAlign?: () => void;
  __sbDragTick?: () => void;
  __setSyncDragPaused?: (paused: boolean) => void;
  __MDEX_EDITOR__?: string;

  // 日志与诊断面（src/log.js，先于 app.js 加载）。接口在这里声明，log.js 自身的 LOG 对象会被 tsc 按此结构校验，
  // 两边不一致会直接报错——防止声明与实现漂移。
  MDEX_LOG?: MdexLog;
  __mdex?: {
    log: MdexLog;
    debug: { enable(...tags: string[]): void; disable(...tags: string[]): void; list(): string[] };
    dumpLog(): string;
    errors(): MdexLogEntry[];
    clearLog(): void;
    isTagOn(tag: string): boolean;
    /** 被 swallow() 吞掉的异常，按调用点计数（降序）。由 app.js 在启动时挂上（log.js 自身不提供）。 */
    swallowed?(): Record<string, number>;
    /** 测试钩子（由 app.js 挂上）：切换界面语言，等同原生菜单里选语言。 */
    test?: { setLang(lang: string): void; mdToLatex(src: string, mermaidImgs: object, bibSection: string): string };
  };
}

interface MdexLogger {
  /** ev 可传函数：只有该级别/标签确实会记录时才求值（滚动热路径用）。 */
  debug(ev: string | (() => string), data?: unknown): void;
  info(ev: string | (() => string), data?: unknown): void;
  warn(ev: string | (() => string), data?: unknown): void;
  error(ev: string, err?: unknown, data?: unknown): void;
}
interface MdexLogEntry { t: number; l: "debug" | "info" | "warn" | "error"; tag: string; msg: string; stack?: string }
interface MdexLogSinkLine { t: number; level: string; tag: string; msg: string }
interface MdexLog {
  tag: (tag: string) => MdexLogger;
  /** 把任意值压成可记录的元数据（基本类型保留、对象取一层、全部截长）。 */
  meta(v: unknown): unknown;
  setSink(fn: ((lines: MdexLogSinkLine[]) => unknown) | null): void;
  setOnErrorToast(fn: ((msg: string) => void) | null): void;
  setLevel(l: "debug" | "info" | "warn" | "error"): void;
  entries(): MdexLogEntry[];
  dump(): string;
  flush(): MdexLogSinkLine[];
}
declare const MDEX_LOG: MdexLog;
