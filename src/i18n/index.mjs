// 界面语言：当前语言状态 + 取词。文案数据在 ../i18n.js。
//
// 从 src/app.js 抽出（改造路线 reports/06 阶段 1.3）。此前 curLang 是 app.js 里一个可变全局，谁能读、谁能改没有边界；
// 现在状态归本模块私有，外部只能经 getLang() 读、setCurLang() 写（写入时自动回落到 zh）。
// "切换语言后刷新界面"（applyLang / setLang：DOM、localStorage、通知后端换菜单）仍留在 app.js——那是编排，不是状态。
import { I18N } from "../i18n.js";

export { I18N };
// 取词按表查：语言代码与键都是运行时的字符串，不受字面量类型的约束（strict 检查下的显式声明；数据本身仍是上面的 I18N）
const TABLE = /** @type {Record<string, Record<string, string>>} */ (I18N);

// 从右向左（RTL）语言集合：切换到这些语言时设 <html dir="rtl">，正文/标题/列表自动右起排版。
// 当前阿拉伯语(ar)、乌尔都语(ur)；将来新增希伯来语(he)/波斯语(fa) 等加进此集合即可（BUG-050 新增语言清单第 ③ 步）。
export const RTL_LANGS = new Set(["ar", "ur"]);

let curLang = "zh";

/** 当前界面语言代码。 */
export const getLang = () => curLang;

/** 设当前语言；I18N 里没有的语言回落到 zh。返回实际生效的语言代码。 @param {string} lang @returns {string} */
export const setCurLang = (lang) => {
  curLang = TABLE[lang] ? lang : "zh";
  return curLang;
};

/** 取界面文案：当前语言 → 中文（回退锚）→ 键名本身。 @param {string} k @returns {string} */
export function t(k) {
  return (TABLE[curLang] && TABLE[curLang][k]) || TABLE.zh[k] || k;
}
