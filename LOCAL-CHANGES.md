# 本地改动记录（相对上游 dsh-codex-model-effort-selector 1.1.2）

## 2026-12-20 · Ultra 动效与 Persistent

本节以当前 `client.js` 和 DSH Desktop 0.3.0-rc.4 为准。下方早期记录中的四档配置和安装路径说明仅供追溯。

- 保留七档推理强度和各提供商的实际参数映射。Ultra 的星点平时小范围漂移，打开 ⚡ 后向左加速流动。Persistent 的星点沿扁椭圆顺时针移动，首尾留约三分之一圈空段，尾部变淡。常速约 18 秒一圈，打开 ⚡ 后逐渐加速到约 12 秒一圈。Off、Minimal 隐藏星点，其他普通档位开闪电后按填充长度显示少量星点。闪电联动 DSH 团队协作。1.5 倍是界面提示，实际用量因任务而异。宿主不支持团队协作时仅加速动效。系统开启减少动态效果时关闭动画。
- 点击 ∞ 会在输入框中插入 DSH 原生 `/goal` 命令，保留正文与引用。发送后才创建目标。发送前再点 ∞ 或选择一个普通档位，会移除命令。已有目标时，∞ 可以暂停或恢复，选择普通档位或重置会暂停运行中的目标。目标轮数仍由 DSH 控制。缺少目标服务时隐藏 ∞。
- 选定 Ultra 后，整行滑轨、旋钮与 ∞ 淡出，原位显示用量提示，1.8 秒后恢复。面板高度不变。∞ 图标两侧为描边留出空间。按钮、档位和旋钮增加悬停反馈。修正缩放下的定位与拖动偏差。
- 可用 `node test/persistent.mjs` 验证目标状态切换。设置 `DSH_ASAR` 指向桌面端的 `app.asar` 后，`test/seat-lifecycle.mjs` 与 `test/slots-integration.mjs` 可直接使用新版桌面端的注册组件。

本目录是从 GitHub `ABING1111/dsh-codex-model-effort-selector`（MIT）复制出来的**本地副本**，
profile 以 `link:` 方式引用它，**不再跟随上游更新**。上游原文件保留为 `client.js.orig`（未打补丁的 1.1.2）。

## 改了五处（全部在 client.js）

1. **档位名改英文**（`:50-52`）
   `Off / Minimal / Low / Medium / High / Extra High / Ultra`，中英词典一致。

2. **所有 provider 统一成 DeepSeek 官方那四档**（`:259-281`、`:769-773`、`:958`、`:1007`、`:1020`、`:1408`）
   新增 `OFFICIAL_STOPS` = Off / Low / High / Max 与 `officialLadder()`：
   把任意模型的档位列表按名次投影到这四档上，每一档带一个 `dispatch`（该 provider 真正认识的 effort id），
   提交时用 `dispatchOf()` 换回真实 id —— 界面对齐官方，请求仍然合法。
   单档模型不强行凑四档；无档位模型照旧隐藏滑杆。

3. **最高档特效跟「最高档」走**（`:753` 附近）
   `peak = isPeakId(displayed) || isLastStop`，折叠态胶囊同理。任何 provider 拖到最右端都是紫色渐变 + 粒子。

4. **删掉 ⚡ Fast 开关**（`:681`、`:1448`、`:1544`）
   按钮、触发器闪电都移除，状态恒为 `false`（上游那个开关本来也只是视觉效果，README 自述「仅视觉效果」）。
   > 2026-12-20 已恢复，见文末「追加：第 7 处」。

5. **删掉「更快消耗使用额度」提示**（`:882`、`:1455`）
   文案移除，`enterPeak()` 改为空函数，进入最高档不再无提示地变暗 1.8 秒。

## 维护

- 想重新对齐上游：用 `client.js.orig` 覆盖 `client.js`，再跑一次 `patch-ladder.mjs` 和上面 1/3/4/5 的等价改动。
- 本目录被 profile `link:` 引用，改完 `client.js` **刷新页面**即可（boot 清单没变时不必重启）。

## 追加：第 6 处（2026-11-05，DSH 0.2.2 缩放导致弹层飞出右边）

**现象**：DSH 桌面端（0.2.2-rc.1，Windows 150% 缩放）里点开模型弹层，面板不贴着模型按钮，
而是跑到窗口最右边并被窗口边缘裁掉一半，模型名显示成 `deepseek-v4.1-flas…`。

**根因**：DSH 桌面端在祖先节点上给了 CSS `zoom`（跟显示 DPI / 界面缩放走）。
在缩放子树里，`style.left` 的 px 是**布局像素**，而 `getBoundingClientRect()` 回的是**渲染像素**。
上游 `align()` 直接拿渲染坐标算完又写回 `left`，等于把偏移乘了一次缩放系数
（实测 1.25 倍时面板右移 ~300px 并越界）。Web 端 / 无缩放环境下量不出来，所以之前一直没暴露。

**改法**（`align()`，约 `:1060-1093`）：

- 用 `root.offsetWidth` 与 `root.getBoundingClientRect().width` 的比值测出真实缩放系数
  （必须用 root，弹层自己带 `closed` 态的 `scale(.98)`，拿它测会得到 0.98 的假系数）；
- `left / bottom / 宽度` 全部先在渲染坐标里算好、再除以系数写回 CSS 变量；
- 写入后**再量一次真实矩形**，左右越界就按残差修正（不信任算术）；
- 弹层宽度改由 `--cmes-w` 驱动（CSS 里 `width: var(--cmes-w, 272px)`），窄窗口下随缩放收窄；
- 算「触发点上方还剩多少空间」时也把窗口高度换算到布局像素（`:1352-1362` 附近）。

**回归验证**（无头 Chrome，同一份 DSH 0.2.2 客户端）：

| 场景 | 改前 | 改后 |
|---|---|---|
| 无缩放 1600×1000 | 居中、不越界 | 居中（偏差 -2px）、不越界 |
| html zoom 1.25 | 左 1314 / 右 1654，越界 54px（复现你的截图） | 左 1015 / 右 1355，居中、不越界 |
| html zoom 1.5 | 越界更严重 | 居中、不越界 |
| body zoom 1.25，宽 1700 | 越界 | 居中、不越界 |
| zoom 1.25 + 矮窗口 620（模型长列表） | — | 顶部 31px、底部 388px，不出屏 |

改前版本备份：`client.js.bak-20261105-093651`；上游原版仍是 `client.js.orig`。

## 追加：第 7 处（2026-12-20 恢复 ⚡ Fast 开关）

**原因**：第 4 处把 ⚡ Fast 开关删了，但 `README.md` 仍按上游描述 ⚡（收起态 `[ ⚡ 模型名 档位 ⌄ ]`、弹层面板里的 ⚡ 开关与悬停说明），装好之后「文档里有、实际没有」。

**恢复内容**（全部在 `client.js`）：

- `useState(false)` → `useState(() => readFast(sessionId))`：Fast 状态重新按会话记忆（`readFast/writeFast` 本来就没删）；
- 强度面板左侧补回 ⚡ 按钮：`setFast(v => !v)` 切换、`aria-pressed`、`aria-describedby="cmes-fast-tip"`、悬停/聚焦显示说明浮层；
- 收起态触发器在 Fast 打开时渲染 `.cmes-bolt` 闪电并带上 `fast` 类（实心闪电样式）；
- 保留第 5 处：`enterPeak()` 仍为空函数，「更快消耗使用额度」的 1.8 秒警示不再出现（Fast 的星尘粒子、按钮高亮与收起态 ⚡ 正常生效）；
- `test/verify.mjs` 的两条本地断言同步改回「⚡ 已被引用 / Fast 开关已恢复」。

**2026-12-20 追加恢复（同一轮）**：

- 第 2 处四档阶梯改回 **七档**（`LADDER_STOPS`：Off / Minimal / Low / Medium / High / Extra High / Ultra），所有推理模型都显示 7 档；映射按用户给定逻辑：`off→模型 off（无则最低档）`，`minimal/low/medium→最低档`，`high/xhigh→模型的 high 档`，`max→模型的 max/ultra（无则最高档）`；新增 `stopIdForReal()` 负责把真实 effort id 对应到显示档（当前档位/默认档位/重置都用它）。
- 第 5 处 Ultra 额度警示恢复：`enterPeak()` 恢复 1.8 秒 `message` 计时，`effortView` 补回 `.cmes-warning` 节点（「更快消耗使用额度」）。
- `test/verify.mjs` 增至 49 项并全部通过。
- **回弹修复**：七档里多个显示档共用同一个 dispatch（如 Medium/Low/Minimal 都发最低档），提交后仅凭真实 effort 反推显示档会让旋钮回弹到另一个档。新增 `stopMemoRef` 按 `provider|model` 记住用户所选显示档，只要该档的 `dispatch` 仍等于当前真实 effort 就保持显示该档。
- **严格复盘引擎**：`officialLadder()` 现在先查模型真实支持的对应 effort，支持就直发（Minimal→`minimal`、Low→`low`、**Medium→`medium`/`mid`**、Extra High→`xhigh`/`extra-high`），模型缺该档时才退回兜底映射（低半区→最低档、高半区→`high`、Ultra→`max`/最高档）。

**落盘**：`client.js` 改完后除项目目录外，同步替换了 DSH profile 实际加载的那一份
（`C:\Users\Lenovo\.dsh\profiles\desktop\node_modules\dsh-codex-model-effort-selector\client.js`，
原文件是 pnpm 硬链接，已重命名为 `client.js.bak-before-fast-restore-20261220` 再写入新文件，避免改动 pnpm store）。改完需完全退出并重开 DSH Desktop。

## 2026-12-23 · ∞ 档位可以用拖动到达

**现象**：滑轨往右只能停在 Ultra；滑轨右侧的 ∞（Persistent）只能点击，拖不过去。

**根因**：`.popover.has-goal .rail{right:50px}` 把滑轨右端缩短了 50px，∞ 圆钮占在这段空隙里。
旋钮的 `--pos` 只映射 0..1，指针位置被 clamp 到轨道内，几何上永远表达不了这个“第 8 档”。

**改法**（`client.js`）：

- `dockHit(clientX)`：指针进入 ∞ 圆钮所在区域（`clientX >= 圆钮 left - 1`，保留 1px 容差），
  即进入 dock；`goalEnabled` 关闭 / `checking` / 禁用 / `goalBusy` 时不启用。
- `applyPointer`：命中 dock 时停写 `--pos`、置 `dock` 预览态，面板换用 Persistent 材质
  （紫色渐变填充、隐藏刻度点、旋钮停靠在 ∞ 上、∞ 加 armed 环），标题显示 Persistent。
- `finish`：在 dock 松手 = 与点击 ∞ 相同的 `toggleGoal()`（已是 Persistent 则无操作，不会误关）；
  不在 dock 松手走原逻辑不变。`cancelDrag` / `close` 清掉 dock。
- 松手后 `dock` 保持到 goal 请求落定：成功由 `persistent` 接管，失败则回落到原档位。
- CSS 新增 `.cmes-infinity.armed` 与深色 `--cmes-goalRing`。

**2026-12-23 续 · 修掉进入 ∞ 时的跳变**：原先 `fractionAt` 把上限钳在 1，指针一进圆钮就改由
`.persistent .knob/.fill` 的 `calc(100% + 8px / 23px)` 直接定位；拖动中 `.rail.moving` 又关掉了位移过渡，
所以旋钮/填充从 Ultra 到 ∞ 是瞬移，而其它档位是跟手移动。现在 `fractionAt` 不再钳上限（选档处才 `Math.min(1, …)`），
`applyPointer` 在 gap 与圆钮区也用同一个 `--pos` 连续写入；新增 `.docking` 仅在拖动中把 persistent 的定位规则
还原成 `--pos` 公式，松手去掉 `.docking` 后照常由 `.36s` 弹簧吸附到圆钮中心（与轨道各档同一曲线）。

**验证**：`node test/verify.mjs` 54/54、`node test/persistent.mjs` 3/3，其余测试全过；
已备份并同步 `C:\Users\Lenovo\.dsh\profiles\desktop\node_modules\dsh-codex-model-effort-selector\client.js`
（备份 `client.js.bak-before-dock-drag-20261223`）。**需刷新页面 / 完全退出重开 DSH Desktop 生效**。
