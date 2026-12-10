// app.js 共享的应用级类型（供 // @ts-check 的 JSDoc 引用；类型名全局可见）。

/** 搜索命中标记：CM Decoration.mark 的输入区间。current = 当前条（闪一下定位）。 */
type SearchMark = { start: number; end: number; current?: boolean };
/** JS 文件里泛型实参不能写 `SearchMark[]`（会被解析成比较运算），故用别名。 */
type SearchMarkList = SearchMark[];
type SearchMarkSpec = import("@codemirror/state").StateFieldSpec<SearchMarkList>;
/** StateEffectType 是 StateEffect.define() 的返回类型（带 .of()）；StateEffect<T> 实例类型没有 .of()。 */
type SetSearchMarksEffect = import("@codemirror/state").StateEffectType<SearchMarkList>;

/** AI 选区可视化输入：start === end 表示插入模式（画零宽光标竖线）。 */
type AiSel = { start: number; end: number };
type AiSelSpec = import("@codemirror/state").StateFieldSpec<AiSel | null>;
type SetAiSelEffect = import("@codemirror/state").StateEffectType<AiSel | null>;

/**
 * CM→textarea 适配器（app.js `cmAdapter`）：以 cm.scrollDOM 为基元素，用 defineProperty 模拟 textarea 子集。
 * scrollTop / clientHeight / scrollHeight / style 等仍是原生 HTMLElement 属性（scrollDOM 本身就是滚动容器）。
 */
type EditorAdapter = HTMLElement & {
  /** 读 = CM 文档全文；写 = dispatch 全量替换（loadTab / undo / AI 编辑都走这里）。 */
  value: string;
  /** 只读（适配器只定义了 getter）：写入在严格模式下会抛 TypeError，类型上标 readonly 让 tsc 拦住。 */
  readonly selectionStart: number;
  readonly selectionEnd: number;
  /** 第 3 参 scroll === true 才带 scrollIntoView（BUG-165h：CM 高度树未收敛时会把视口拉走）。 */
  setSelectionRange(start: number, end?: number | null, scroll?: boolean): void;
  focus(): void;
  /** "input" 事件被改道到 editorInputListeners（CM 不发原生 input）；其余事件走原生。 */
  addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void;
};

/** 一种界面语言的帮助文档数据块（结构见 src/help.js）。 */
type HelpLang = Record<string, any>;
