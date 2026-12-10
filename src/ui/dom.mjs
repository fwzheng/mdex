// 取元素的小工具。$ 返回 HTMLElement；后四个与 $ 运行时完全相同，只是把 tsc 推断收窄到真实控件类型（.value / .disabled 等）。
// 从 src/app.js 抽出（改造路线阶段 1.4）：AI 模块也要用，不能再靠 app.js 的闭包。
/** @param {string} id @returns {HTMLElement | null} */
export const $ = (id) => document.getElementById(id);

// 经 unknown 中转：document.getElementById 给的是 HTMLElement | null，这里按调用方的约定直接断言成具体控件（元素缺失时的行为不变）。
/** @param {string} id @returns {HTMLInputElement} */
export const $input = (id) => /** @type {HTMLInputElement} */ (/** @type {unknown} */ ($(id)));
/** @param {string} id @returns {HTMLTextAreaElement} */
export const $textarea = (id) => /** @type {HTMLTextAreaElement} */ (/** @type {unknown} */ ($(id)));
/** @param {string} id @returns {HTMLSelectElement} */
export const $select = (id) => /** @type {HTMLSelectElement} */ (/** @type {unknown} */ ($(id)));
/** @param {string} id @returns {HTMLButtonElement} */
export const $button = (id) => /** @type {HTMLButtonElement} */ (/** @type {unknown} */ ($(id)));
