# dsh-codex-model-effort-selector

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
[![version](https://img.shields.io/badge/version-1.2.0-blue?style=flat-square)](https://github.com/PrismaticDark/dsh-codex-model-effort-selector)
[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-red.svg)](https://github.com/the-shop/mitnc/blob/v1.1/LICENSE)
![offline assertions](https://img.shields.io/badge/offline%20assertions-130%20passing-brightgreen?style=flat-square)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.4-5b6ef5?style=flat-square)
![platform](https://img.shields.io/badge/platform-Windows-0078d4?style=flat-square)

> **给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）用的 Codex 桌面版「模型 + 推理强度」选择器。**
> 一枚按钮接管输入框上的模型席，点开是 Codex 那个弹层：**七档推理强度**、**一个 ∞ 档 Persistent**、**两级模型下钻**。
> 原版功能**一个没删**，反而多了一个 ∞ 和一个**真实可用**的 ⚡。

**[English](README.en.md) · 中文** ｜ 原项目：[ABING1111/dsh-codex-model-effort-selector](https://github.com/ABING1111/dsh-codex-model-effort-selector)（基于 MIT 授权的 v1.1.2 修改）

![插件实渲染预览](docs/images/hero.png)

<p align="center"><sub>全部截图由 <code>client.js</code> 的真实 CSS、色板与星空绘制函数渲染，生成脚本为 <code>test/make-readme-shots-current-ui.mjs</code>，非手绘示意图。</sub></p>

<p align="center">
  <a href="#overview">三十秒看懂</a> ·
  <a href="#install">安装</a> ·
  <a href="#features">核心亮点</a> ·
  <a href="#details">细节放大</a> ·
  <a href="#usage">使用</a> ·
  <a href="#compatibility">兼容性</a> ·
  <a href="#development">开发</a> ·
  <a href="#faq">常见问题</a>
</p>

---

<a id="overview"></a>
## 三十秒看懂 📌

| 符号 | 它是什么 | 真不真 |
| :---: | --- | --- |
| **7** | `Off · Minimal · Low · Medium · High · Extra High · Ultra` 七档推理强度 | ✅ **每一档都是真档位**：提交的是该模型认得的 effort id，不是画出来的假刻度 |
| **⚡** | Fast 开关 | ✅ **真开关**：宿主支持时直接开关 DSH 的 **Agent Teams 多代理协作**；不支持才降级成视觉开关 |
| **∞** | Persistent，滑轨右端的**第八档** | ✅ **真功能**：插入 DSH 原生 `/goal`，发送后目标真的跑起来、可暂停可恢复 |
| **0** | 从原版删掉的功能 | ✅ **一个都没有**，只做加法 |

> **一句话**：它不是把 Codex 的界面截图贴到 DSH 上，而是把 Codex 的**交互模型**接进了 DSH 的真实能力里——推理强度走模型真实档位，⚡ 走真实协作开关，∞ 走真实目标体系。

---

<a id="install"></a>
## 安装 📦

**前置条件**

- DSH `0.2.0-rc.2` 及以上（按该版本 slot 契约编写；已在桌面端 `0.3.0-rc.4` 实机验证）
- **无需构建**、**无需安装依赖**

### 方式一：DSH Desktop 插件面板（推荐）

桌面版的 profile 由 Electron 独占管理，命令行装不了，请走面板：

1. 把本仓库目录复制到本机任意位置（**安装后不要移动或删除**）
2. 打开 DSH Desktop → **设置 → 插件 → 添加插件**
3. 填入**本目录的完整路径**（不是 zip，也不是 `package.json`）
4. 勾选信任确认 → **安装** → **立即启用**
5. 若提示需要重启，**完全退出并重开** DSH Desktop（只关窗口不够）

### 方式二：命令行（仅非 desktop profile）

```powershell
dsh plugin --profile web add link:"<本目录的绝对路径>"
dsh --profile web --dump-config    # 确认出现 dsh-codex-model-effort-selector
```

### 验证已生效

重开 DSH 后，点开输入框下方的模型名——应该展开成「推理滑条 + 模型列表」的 Codex 风格弹层，滑轨右端还应该有一枚 **∞ 圆钮**。

```powershell
dsh plugin --profile desktop list | Select-String codex-model-effort
```

### 升级与卸载

- **升级**：面板里重装 / 重新指向新目录，然后**完全退出并重开** DSH Desktop
- **卸载**：面板卸载；手工装的用 `dsh plugin --profile <profile> remove dsh-codex-model-effort-selector`
- ⚠️ **不要**用 `Remove-Item -Recurse` 删 junction（可能顺着链接删掉插件本体）

---

<a id="features"></a>
## 功能：值得装的六个理由 🎯

### 1️⃣ 七档全是真档位，不是「四档硬凑成七档」

![七档等距，每档一色](docs/images/effort-levels.png)

这是本项目**最核心的一条**：界面上永远是 Codex 那七档，但每一档背后都挂着「这个模型真正认得的 effort id」。

| 显示档 | 优先发送的真实 effort | 模型没有这一档时的兜底 |
| --- | --- | --- |
| `Off` | `off` / `none` | 最低档 |
| `Minimal` | `minimal` | 最低档 |
| `Low` | `low` | 最低档 |
| `Medium` | `medium` / `mid` | 最低档 |
| `High` | `high` | 2/3 位置那一档 |
| `Extra High` | `xhigh` / `extra-high` | `high` |
| `Ultra` | `max` / `ultra` | 最高档 |

**所以**：一个只公布 4 档的模型，界面上照样是七档，但发出去的永远是它认识的 id——**界面统一，请求依旧合法**。反过来，「N 档」徽标显示的也是模型经七档阶梯映射后**真实可用**的档位数。

**交互细节（一条没丢）**

- **每档一色**：填充、轨道底色、标题文字、收起态按钮同步换色
- **拖动跟手**：拖动中连续跟指针（**不吸附**），松手才吸附到最近档；手势由 document 持有，拖出弹层再拖回来也不断
- **按压缩放**：按住旋钮放大到 1.16 倍，松手沿回弹曲线弹回；只缩放 `transform`，不改变布局盒
- **Ultra 动效**：紫罗兰流动渐变 + 画布星尘 + 粒子绽放；进入 Ultra 时短暂显示「更快消耗使用额度」警示（约 1.8 秒）

### 2️⃣ ⚡ 是真开关，不是装饰

![Fast 开关开与关对比](docs/images/fast.png)

> 同一个「High」档位下对比：⚡ 由描边变实心、轨道亮起星尘、收起态多一颗 ⚡

上游那个 ⚡ 只是「按一下亮颗灯」，本项目把它**接到了宿主的真实能力上**：

- **联动 Agent Teams**：宿主提供该能力时，⚡ 直接开关**真实的多代理协作**（`remote.agentTeams` + 会话投影 `agentTeam.enabled`）
- **状态与宿主一致**：界面永远显示宿主真实状态，不会出现「按钮亮着、协作却是关的」
- **用量提示**：悬停浮层写明 `1.5 倍消耗`（仅为界面提示，实际用量因任务而异）
- **无能力时自动降级**：退回按会话记忆的视觉开关（`localStorage` 键 `dsh.codex-effort-selector.fast.v1.<sessionId>`），切换对话后仍保持，绝不影响输入框

### 3️⃣ ∞ Persistent：把「一直干到目标达成」做成了一个档位

![∞ Persistent 的三个状态](docs/images/persistent.png)

> ① 常态：∞ 停在滑轨右端 ② 拖动中：旋钮滑进圆钮 ③ 已开启：标题变 `Persistent`，收起态也跟着变

滑轨右端那枚 ∞ 圆钮**不是装饰**，它是第八档，接的是 **DSH 原生的 `/goal` 目标体系**：

- **点 ∞**：在输入框插入原生 `/goal` 命令，正文与引用原样保留；**发送后才真正创建目标**
- **发送前再点一次 / 选普通档**：移除命令，不会误发
- **已有目标时**：∞ 变成**暂停 / 恢复**；选普通档或按重置会暂停正在跑的目标
- **目标轮数**：仍由 DSH 自己控制，插件不插手
- **拖动也能到**：指针进入右端圆钮区域即命中该档，旋钮和填充共用同一套 `--pos` 公式滑过去，松手后由弹簧吸附到圆钮中心
- **视觉**：深紫填充 + 沿扁椭圆顺时针游走的星弧（留约三分之一空段、尾部变淡），常速约 18 秒一圈，⚡ 打开后约 12 秒一圈
- **宿主没有目标服务**：∞ **直接隐藏**，不留点不动的按钮

### 4️⃣ 原版功能一个没删 —— 只做加法

| 变化 | 内容 |
| --- | --- |
| ➕ **新增** | `∞ Persistent` 第八档 · 七档固定阶梯 + `dispatch` 映射 · ⚡ 联动 Agent Teams · 高 DPI 缩放定位修正 |
| 🗑️ **删除** | **无**——一个都没删 |

<details>
<summary><b>展开查看保留的 16 项原版能力清单</b></summary>

- [x] Codex 风格弹层：**一个入口，两块面板**
- [x] 逐像素复刻的推理滑条（93 帧录屏量出来的几何与配色）
- [x] 七档等距、**每档一色**（色相 216.6° → 263.9° 单调推进）
- [x] 拖动连续跟手、不吸附，松手才吸附；按住旋钮 1.16× 形变
- [x] 键盘 `←/→` `↑/↓` `Home/End`
- [x] Ultra 档：**紫罗兰渐变 + 星尘 + 「更快消耗使用额度」警示**
- [x] 抵达最右端的**粒子绽放**
- [x] ⚡ Fast 开关（**升级成真开关**）
- [x] 两级模型下钻 + 搜索（支持不连续字符按序匹配）
- [x] 「N 档」徽标 / 当前模型打勾 / provider 失败如实列出
- [x] 换模型落中间档；无档位模型**整个不发** `reasoningEffort` 键
- [x] 重置回模型默认档（没有默认值时落中间档）
- [x] `Esc` 逐层退避：第二级 → 第一级 → 强度面板 → 关闭
- [x] 深色模式（两套色板各过一遍 WCAG 下限）
- [x] 无障碍：`role="slider"` + `aria-value*`、`role="dialog"` + `inert`、焦点环
- [x] **fail-open**：认不出就什么都不做，官方界面原样保留

</details>

### 5️⃣ 看着像 Codex，因为它就是按 Codex 量出来的

卡片高度、轨道位置与尺寸、旋钮直径、刻度点、行距——全部由 **Codex 桌面版录屏的 93 帧**逐像素量出（录屏缩放 1.385×，`CSS px = 录屏 px ÷ 1.385`），配色同样逐帧采样。完整数据见 [`docs/SPEC.md`](docs/SPEC.md)。

深色模式下**整套配色按官方深色表面重新求解**（不是简单反色）：

![深色模式：每档一色](docs/images/dark-mode.png)

- **主题同步**：读取官方 `<body data-ds-dark-theme>`（而非 `prefers-color-scheme`），用 `MutationObserver` 监听，切换主题即时变色
- **色相与可读性**：保留蓝→紫色相轴，亮度随档位上升；轨道换内嵌凹槽 `#232324`、旋钮换亮色圆钮、Ultra 警示扫光反色
- **对比度验证**：两套色板由 `test/palette.mjs` 各验一遍全部 WCAG 下限（24 项），并有回归断言防止浅色色值回流

### 6️⃣ 装得省心，坏不了

| 项 | 说明 |
| --- | --- |
| 运行时依赖 | **零**（`client.js` 手写，零构建、零第三方代码，图标路径均自绘） |
| 构建 | **不需要**，`client.js` 就是发布产物，便于静态审计 |
| 安装 | 桌面端插件面板填目录 → 启用 → 重开；或命令行 `dsh plugin --profile web add link:"<目录>"` |
| 出错兜底 | **fail-open**：目录未就绪、非目标会话或 subagent 会话等情况下不介入，官方界面保持原样 |
| 卸载 | 面板卸载，或 `dsh plugin --profile <profile> remove dsh-codex-model-effort-selector` |

---

<a id="details"></a>
## 细节放大 🔍

### 模型面板 · 两级下钻

![模型面板两级下钻](docs/images/model-panel.png)

| 层级 | 内容 |
| --- | --- |
| **第一级** | provider 列表；当前模型所在组在行右侧带蓝色小圆点，每行只有 provider 名 + 蓝点 + 右向雪弗龙 |
| **第二级** | 点 provider 后横向滑入：返回按钮 + provider 标题 + 搜索框 + 该 provider 的模型列表 |

- **档位与勾选**：每个模型行右侧带「N 档」徽标；不支持推理的显示「不支持」并灰化，当前模型打勾
- **搜索**：大小写不敏感，支持**不连续字符按序匹配**
- **切换模型**：落在中间档 `floor(n/2)`（7 档 → Medium）；无档位模型**整个不发** `reasoningEffort` 键（区别于显式 `null`）
- **错误透明**：provider 加载失败会如实显示「{name} 加载失败：{message}」，不留空白
- **键盘**：provider 列表用 `↑/↓`、`Home/End` 走行；搜索框里 `↑/↓` 选行、`Enter` 换模型

### 两个容易忽略的细节

![Fast 浮层与 Ultra 警示](docs/images/details.png)

**Fast 浮层与弹层材质**

- 弹层使用官方菜单材质（`backdrop-filter`），而非 `none` 的 `backdrop-filter` 会让弹层成为 `position: fixed` 子元素的包含块
- 因此浮层渲染为弹层的**兄弟节点**并交给浏览器 top layer，避免坐标错位或被 `overflow: hidden` 裁掉

**Ultra 警示时序**

- 从非 Ultra 进入 Ultra 的那一刻，滑轨与工具按钮淡出、警示淡入并扫光一次（1.1s，延迟 0.2s），持续 **1.8 秒**后淡回标题
- 停在 Ultra 不重复触发，离开 Ultra **立即**恢复

**滑条手感与缩放定位**

- **命中区域**：旋钮 30px、轨道 26px；轨道上下各加透明抓取带（`inset: -6px -3px`），边缘也能稳稳抓住
- **手势不中断**：旋钮保持 `pointer-events: none`，手势落在同一目标上；即使指针捕获丢失，document 捕获阶段监听仍在驱动滑条
- **高 DPI 缩放**：先测出祖先 CSS `zoom` 的真实缩放系数，在渲染坐标里算完再除回去，写完**再量一次真实矩形**按残差修正

### 无障碍与稳健性

- `role="slider"` + `aria-valuemin/max/now/valuetext`；弹层 `role="dialog"` + `aria-expanded/aria-haspopup/aria-busy`，收起时 `inert`；⚡ 与 ∞ 均有 `aria-pressed`
- 浅色/深色两套色板均通过 WCAG 对比度断言（`test/palette.mjs`）
- 系统开启「减少动态效果」时，星空、绽放、脉冲全部停止
- **fail-open**：不注册任何宿主钩子、不发事件、不碰官方 class 与文字

---

<a id="usage"></a>
## 使用 🧭

**收起态**（输入框右侧的一颗按钮：模型名 + 档位）：

```text
[ ⚡ 6 Astra  High  ⌄ ]      ← ⚡ 打开时（Fast / 团队协作）
[ 6 Astra  Ultra  ⌄ ]        ← 档位颜色跟随当前档
[ 6 Astra  Persistent  ⌄ ]   ← Persistent 生效时显示 Persistent
```

> 名字过长时**只省略模型名**，档位标签始终完整显示——模型名和档位是两个独立的 flex 子项，档位不会被挤出省略号。

**点开后的操作**

| 操作 | 结果 |
| --- | --- |
| 拖滑条 / 点轨道 | 改档位；拖动期间连续跟手，松手吸附到最近档 |
| 拖到右端的 ∞ 圆钮 | 开启 Persistent（等价于点一下 ∞） |
| `←/→` `↑/↓` / `Home` `End` | 键盘改档 |
| 点中间的档位标题 | 翻到模型列表第一级 |
| 点 provider 行 | 横向滑入该 provider 的模型列表（带搜索框） |
| 点某个模型 | 切换模型并回到强度面板，档位落在**中间档** |
| `Esc` | 逐层退避：第二级 → 第一级 → 强度面板 → 关闭 |
| ⚡ | Fast：宿主支持时开关团队协作，否则是按会话记忆的视觉开关 |
| ∞ | 插入 / 移除 DSH 原生 `/goal`；已有目标时暂停 / 恢复 |
| ↻ | 重置为模型默认档位（没有声明默认值时落中间档） |

---

<a id="compatibility"></a>
## 兼容性与已知限制 🧩

| 项 | 说明 |
| --- | --- |
| DSH | 已在 **DSH Desktop 0.3.0-rc.4（Windows）** 实机验证；`0.2.0-rc.2` 起可用（`renderSlot` 缺失时回退） |
| 运行时依赖 | **无** |
| 主题 | 跟随 DSH 主题令牌（`--dsw-*`），令牌缺失时回退到中性灰 + `#4d93f8` 蓝 |
| 平台 | Windows 实机验证；其余平台未测 |
| 新能力依赖 | ⚡ 的「团队协作」与 ∞ 的「目标」依赖宿主新服务；宿主没有就自动降级（⚡ 退回视觉开关，∞ 直接隐藏） |

**使用边界**

- **需要完全重启** DSH Desktop 才生效（客户端 bundle 在启动时注入）
- **依赖官方 slot 契约**：若官方改动 `conversation.input.model` 形状，插件会静默退回，不破坏官方界面
- **固定七档**：模型只公布一档也照样显示七档，靠 `dispatch` 保证请求合法；完全没有推理元数据时隐藏滑轨并提示「此模型未提供推理强度」
- **模型顺序**：以宿主模型目录为准，目录没列到的模型面板里也看不到
- **官方菜单入口**：席按钮被本插件遮蔽后，官方菜单不再能直接点开；⚡ 已接到同一个「团队协作」宿主服务上，切模型仍可用本插件面板或官方 `/model` 命令

**关于子槽位与「1017」徽标**

`conversation.input.model.label` 是独占声明的子槽位，官方席位与本插件都在声明它，注册表会对第二个声明者抛错，因此插件不能去抢声明。代价是官方那个装饰用的「1017」徽标在本插件占用席位期间不显示——**徽标是装饰，模型选择器是功能**。完整因果链见 [docs/INCIDENTS.md 第 20 条](docs/INCIDENTS.md)。

---

<a id="development"></a>
## 开发 🧪

包本身**零依赖**，不需要 `npm install`：

```powershell
# 语法检查
node --check client.js

# 离线断言套件（加载 / 注册契约 / 几何 / 配色 / 主题 / fail-open / 无障碍 / 悬浮窗 / 动效等）
node test/verify.mjs

# 配色断言（浅色 + 深色 WCAG 对比度、色相单调、色度、去重）
node test/palette.mjs

# 折叠 bug 回归与交互回归
node test/collapse-regression.mjs
node test/persistent.mjs
node test/motion.mjs
node test/progress.mjs

# 编码守卫（所有文本文件必须是无 BOM 的干净 UTF-8）
node test/encoding.mjs

# 席位生命周期与真实 SlotCore 集成（需设置 DSH_ASAR 或 DSH_RESOURCES）
node test/seat-lifecycle.mjs
node test/slots-integration.mjs

# 重新生成当前 README 截图（需要 Edge / Chrome）
node test/make-readme-shots-current-ui.mjs
```

<details>
<summary><b>测试台设计说明与截图脚本注意事项</b></summary>

- `test/verify.mjs` 真正执行 `client.js` 并捕获注册的 slot，断言注册形状与官方文档一致
- `test/palette.mjs` 从源码读取真实色值计算对比度，色值一改就会重新校验
- `test/collapse-regression.mjs` 同时实现有 bug 和修好后的状态机，先证明旧逻辑会「一次全开」，再验证新逻辑不会
- `test/seat-lifecycle.mjs` 与 `test/slots-integration.mjs` 从 `app.asar` 解包真实 `SlotCore`，端到端验证席位遮蔽、卸载恢复与生命周期

> **截图脚本注意**：`test/make-readme-shots.mjs` 和 `test/make-dark-shot.mjs` 仍是旧版式（四档、中文档名、无 ∞ 圆钮），请勿用它们重跑覆盖当前配图。当前 README 配图统一由 `test/make-readme-shots-current-ui.mjs` 生成。

</details>

---

## 项目结构与文档 📁

```text
client.js                  发布产物：浏览器 bundle，手写、零构建、可静态审计
index.js                   宿主半边，空实现——只为让本包成为 cordis 树上的节点
cordis.patch.yml           把本包 insert 进 profile 的组合层
package.json               声明 dsh.bundle.patch 与 dsh.client（含 inject 依赖）
locale/{zh,en}.json        插件在插件管理页里的标题与描述
icon.svg                   插件图标（蓝→紫对角渐变 + 白色闪电）
docs/                      架构、事故复盘、像素规格与 README 截图
test/                      离线断言、配色断言、回归测试、集成测试与截图生成器
```

| 文档 | 内容 |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 席位接管、状态机、几何、色彩、粒子数学、无障碍与测试策略 |
| [docs/INCIDENTS.md](docs/INCIDENTS.md) | 事故复盘：现象 → 根因 → 修法 → 断言（界面异常先翻这份） |
| [docs/SPEC.md](docs/SPEC.md) | 逐像素测量规格与复刻保真度对照 |
| [LOCAL-CHANGES.md](LOCAL-CHANGES.md) | 相对上游 1.1.2 的改动逐条记录 |
| [CHANGELOG.md](CHANGELOG.md) | 逐版改动记录 |

---

<a id="faq"></a>
## 常见问题 ❓

**装完没反应？**
先**完全退出并重开** DSH Desktop（不是关窗口）。还不行就检查插件详情页有没有报错——宿主读 `package.json` 是直接 `JSON.parse`，若清单带 BOM 导致解析失败，整包会被丢弃。

**点开还是官方那个模型菜单？**
说明本插件没被加载。确认 profile 里启用了本插件并**完全重启**过 DSH Desktop。本插件用 `priority: -1` 遮蔽官方席位。

**看不到 ∞ 圆钮？**
∞ 依赖宿主的 `/goal` 目标服务；宿主没有该服务时会主动隐藏。同理，⚡ 在没有 Agent Teams 的宿主上只剩视觉效果。

**⚡ 到底有没有用？**
宿主支持 Agent Teams 时它开关真实协作（界面状态 = 宿主状态）；不支持时退回按会话记忆的视觉开关，两种情况下都不会影响输入框。

<details>
<summary><b>展开：档位与模型目录相关的三个问题</b></summary>

- **滑条档位和预期不一样**：界面固定七档，底下用 `dispatch` 映射到模型真实 effort id；四档模型发出去的仍是它认识的 id。
- **提示「宿主没有列出任何 provider」**：说明宿主模型目录为空（官方 `/model` 此时也为空）。请到 DSH **设置 → 模型 / 账号**检查 provider 或账号令牌。
- **提示「还没有会话」**：当前处于「新会话」空白壳，还没有会话 id；发一条消息或打开已有会话即可。

</details>

---

## 来源与许可 🔗

- **原项目（上游）**：[ABING1111/dsh-codex-model-effort-selector](https://github.com/ABING1111/dsh-codex-model-effort-selector)（原协议 MIT），本仓库基于其 **1.1.2** 版本独立维护修改，逐条改动见 [LOCAL-CHANGES.md](LOCAL-CHANGES.md)
- **本仓库新增修改**：采用 **[MITNC-1.1（MIT + No Capture）](https://github.com/the-shop/mitnc)**，全文见 [LICENSE](LICENSE)。注意这里的 NC 指 **No Capture**，不是「非商业使用」；官方将其定位为 source-available 协议，而非 OSI 开源协议
- **上游代码部分**：继续适用原 MIT License，完整版权与许可声明保留在 [NOTICE](NOTICE)
- **目标宿主**：[deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)。本插件只使用公开面（槽位、`modelDirectories` 服务、Agent Teams / goals 远程服务与语义 DOM 锚点）
- **致谢**：模型列表的两级下钻交互参照了 [Bai-2008/a-better-dsh-codex-effort-slider](https://github.com/Bai-2008/a-better-dsh-codex-effort-slider)；闪电 / ∞ / 雪弗龙路径、粒子层与 CSS 均为手写，无第三方图标代码
