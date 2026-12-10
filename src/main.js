// 应用入口：esbuild 从这里开始打包（tools/build-html.mjs）。import 的顺序即执行顺序，不能调：
//   log.js   日志与诊断面——最先执行，它的全局错误兜底要能捕获后续模块的异常
//   help.js  帮助数据（挂 window.HELP_DATA）
//   app.js   主程序
//
// esbuild 会顺着 app.js 的 import 把 src/core/*.mjs、src/i18n/ 等真正的 ES 模块一并打进包，不需要在这里逐个列出；
// 这里只列"必须按先后顺序执行的经典脚本"。产物形态不变：发布版是内联进 index.html 的单 IIFE，开发构建可带 sourcemap。
"use strict";
import "./log.js";
import "./help.js";
import "./app.js";
