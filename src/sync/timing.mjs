// 同步滚动用到的全部时间常量（毫秒）与阈值（像素）。
//
// 以前它们是散落在 src/sync/index.mjs、src/sync/click.mjs、src/editor/search.mjs（编辑器滚动处理器）里的魔法数字，
// 每个数字背后都对应一条从真机日志里换来的规则（BUG-148/150/166j/166k/166v…）。集中在这里：
// 读策略代码时不必再猜"这个 600 是什么窗口"，做时间常量实验时也只改一处。

export const SYNC_TIMING = Object.freeze({
  // —— "用户正在滚这一侧"的新鲜度 ——
  // WKWebView 下 scroll 事件可能比真实输入晚 1s+ 到达，单靠 scroll 判断不了驱动方（BUG-148 死锁），
  // 所以只认原生输入事件（wheel / touchstart / pointerdown / keydown）的时间戳。
  userFresh: 600,       // 该侧最近一次原生输入之后多久内，它的 scroll 才算"用户在滚"
  pvStale: 600,         // preview→editor 同步要求预览用户输入的新鲜度；超过即沉默（BUG-166l：防止用旧段映射把 editor 拉回）

  // —— 暂停契约（BUG-166j）：大步滚动期间零程序写入，静置后一次对齐 ——
  bigStep: 800,         // 单步滚动超过它 = 滑块拖动 / 深惯性（滚轮每步只有 50–120px）→ 进入暂停
  settle: 300,          // 暂停后静置多久做一次对齐
  edSettleUser: 900,    // 编辑器侧 settle：编辑器的用户输入最长多久以前仍算"用户刚拖过编辑器"
  pvSettleUser: 900,    // 预览侧 settle 的同类判据
  progQuiet: 1500,      // 预览侧 settle：距上次程序写预览超过它，才认为这次暂停不是我们自己刚推的余波

  // —— scroll 事件来源分类（src/sync/policy.mjs；BUG-178 / BUG-180：换窗位移、程序回声曾被当成"用户大步拖动"）——
  echoWindow: 1200,     // 程序写入之后多久内，该侧的 scroll 先算"我们自己推的回声"（WKWebView 平滑滚动余波延迟可达 1s+）
  echoTail: 80,         // 回声落到写入目标（= 这一次写入已到位）之后只再留这么久；之后来的 scroll 另有来源
  swapWindow: 150,      // 预览换窗 / spacer 变化之后多久内的位移算"换窗造成"（浏览器滚动锚定的调整在 1–2 帧内到达）

  // —— 驱动方向标记的寿命 ——
  srcReset: 120,        // scrollend 之后多久清 scrollSrc
  clickSrcReset: 300,   // 点击定位之后多久清 scrollSrc（定位引发的滚动会持续一阵，比普通 scrollend 长）
  clickAnchor: 1300,    // 预览点击之后 editor→preview 沉默多久（BUG-166w：映射非完美互逆，重推必离开点击处）
  clickAlignFirst: 180, // 编辑区点击后多久做首次对齐（等懒解析 / 首帧）
  clickAlignRetry: 160, // 首次对齐发现预览未覆盖时，换窗解析后多久重试

  // —— preview→editor 方向感知防抖（BUG-166f）——
  glitchTolerance: 2,   // 预览中心前进 / 后退的判定容差
  glitch: 80,           // 目标相对编辑器实际位反向超过它 → 判 glitch 跳过本帧（"反向超过一个视口"另按视口高算）

  // —— 自绘滚动条的收尾对齐（BUG-166v）——
  finishAlignDelay: 120, // 松手后多久开始覆盖重试链（先让主推一帧跑完）
  finishAlignRetry: 150, // 每次重试间隔（≈ 懒解析一窗的时间）
  finishAlignTries: 8,   // 最多重试次数（≈ 1.2s），超时放弃、由后续滚轮兜底

  // —— 缓存重测 ——
  imgLoadRebuild: 60,  // 图片加载后多久重测 Y 缓存（多图分批合并）
  mapRecompute: 80,    // 编辑器尺寸变化后多久重算源码行表
});
