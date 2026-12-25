/**
 * Generate the README's images from the plugin's REAL CSS — CURRENT UI edition.
 *
 * The `CSS` template, the colour tables and the sky painter are extracted
 * verbatim from `client.js` — the single source of truth — so these are not
 * hand-drawn mockups: they are the shipped stylesheet rendered by a headless
 * browser. Only the React runtime is replaced by static markup, and that
 * markup mirrors the component's CURRENT DOM:
 *
 *   - seven fixed stops (Off / Minimal / Low / Medium / High / Extra High / Ultra)
 *   - the ∞ Persistent puck at the right end of the rail (and its docked state)
 *   - the canvas sky (`cmes-sky`) painted by the plugin's own `paintSky`
 *   - the current locale labels and the current "N 档" badges
 *
 * The older `make-readme-shots.mjs` / `make-dark-shot.mjs` still mirror the
 * 2026-11 layout (four stops, Chinese level names, no ∞ puck) — they are kept
 * for reference and must not be used to regenerate the current shots.
 *
 * Usage:  node test/make-readme-shots-current-ui.mjs
 * Output: docs/images/*.html + docs/images/*.png
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const OUT = join(ROOT, 'docs', 'images');
mkdirSync(OUT, { recursive: true });

const src = readFileSync(join(ROOT, 'client.js'), 'utf8');

/* ---- real CSS ---- */
const cssStart = src.indexOf('const CSS = `');
const cssEnd = src.indexOf('`;', cssStart);
if (cssStart === -1 || cssEnd === -1) throw new Error('CSS block not found');
const P = 'cmes';
const css = src.slice(cssStart + 'const CSS = `'.length, cssEnd).replaceAll('${P}', P);

/* ---- real palettes ---- */
const pick = name => {
  const m = src.match(new RegExp(`const ${name} = \\{([\\s\\S]*?)\\n    \\};`));
  if (!m) throw new Error(`${name} not found`);
  const out = {};
  for (const kv of m[1].matchAll(/(\w+):\s*'([^']+)'/g)) out[kv[1]] = kv[2];
  return out;
};
const FILL = pick('EFFORT_FILL');
const INK = pick('EFFORT_INK');
const FILL_DARK = pick('EFFORT_FILL_DARK');
const INK_DARK = pick('EFFORT_INK_DARK');

/* ---- real icons ---- */
const ICON = (() => {
  const m = src.match(/const ICON = \{([\s\S]*?)\n    \};/);
  const out = {};
  for (const kv of m[1].matchAll(/(\w+):\s*'([^']+)'/g)) out[kv[1]] = kv[2];
  return out;
})();

/* ---- real sky painter (PHI .. paintSky) ---- */
const skyStart = src.indexOf('const PHI = 0.618');
const skyEnd = src.indexOf('function RailSky');
if (skyStart === -1 || skyEnd === -1) throw new Error('sky source not found');
const SKY_SRC = src.slice(skyStart, skyEnd);

const EFFORTS = [
  { id: 'off', label: 'Off' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'xhigh', label: 'Extra High' },
  { id: 'max', label: 'Ultra' }
];
const idxOf = id => EFFORTS.findIndex(e => e.id === id);

function mixHex(a, b, t) {
  const pa = [1, 3, 5].map(i => parseInt(a.substr(i, 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.substr(i, 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function svg(d, size, extra = '') {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" style="width:${size};height:${size};flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round"${extra}><path d="${d}"/></svg>`;
}
function iconSvg(name, size) {
  const vb = name === 'infinity' ? '-2 -2 28 28' : '0 0 24 24';
  return `<svg viewBox="${vb}" aria-hidden="true" style="width:${size};height:${size};flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round"><path d="${ICON[name]}"/></svg>`;
}
function boltSvg(fast) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" style="width:15px;height:17px;flex:none;fill:${fast ? 'currentColor' : 'none'};stroke:currentColor;stroke-width:${fast ? 0.7 : 1.5};stroke-linejoin:round"><path d="${ICON.bolt}"/></svg>`;
}

/* ---------- current component markup ---------- */
function effortPane(opts = {}) {
  const {
    level = 'high', fast = false, message = false,
    persistent = false, docking = false, goal = true,
    model = '6 Astra', dark = false
  } = opts;
  const index = idxOf(level);
  const e = EFFORTS[index];
  const peak = level === 'max';
  const fill = dark ? FILL_DARK[level] : FILL[level];
  const ink = dark ? INK_DARK[level] : INK[level];
  const track = mixHex(dark ? '#232324' : '#e8e7e8', fill, 0.22);
  const pos = index / (EFFORTS.length - 1);
  const dots = EFFORTS.map((_, i) =>
    `<i class="${P}-dot${i <= index ? ' passed' : ''}" style="--${P}-tick:${i / (EFFORTS.length - 1)}"></i>`).join('');

  const popClass = [
    `${P}-popover`,
    peak ? 'peak' : '',
    goal ? 'has-goal' : '',
    persistent ? 'persistent' : '',
    docking ? 'docking' : ''
  ].filter(Boolean).join(' ');

  const heading = persistent ? 'Persistent' : e.label;
  const railStyle = [
    `--${P}-fill:${fill}`,
    `--${P}-track:${track}`,
    `--${P}-dot:var(--dsw-alias-label-caption,#b6b6b8)`,
    `--${P}-pos:${pos}`
  ].join(';');

  const skyState = persistent
    ? { time: 2.4, wind: 40, orbit: 1.9, wash: 1.5, fast: fast ? 1 : 0, peak: 0, goal: 1 }
    : { time: 1.35, wind: 30, orbit: .9, wash: 1.1, fast: fast ? 1 : 0, peak: peak ? 1 : 0, goal: 0 };

  const headingHtml = `
    <button class="${P}-modelLink">
      <span class="${P}-heading"><span>${heading}</span></span>
      <span class="${P}-modelName"><span class="${P}-nameText">${model}</span>${svg(ICON.chevron, '10px')}</span>
    </button>`;

  const controls = `
    <div class="${P}-controls${message ? ' notifying' : ''}">
      <div class="${P}-rail" style="${railStyle}">
        <div class="${P}-fill"><canvas class="${P}-sky" width="768" height="78" data-state='${JSON.stringify(skyState)}'></canvas></div>
        ${dots}
        <div class="${P}-knob"></div>
      </div>
      ${goal ? `<button class="${P}-infinity${docking ? ' armed' : ''}" type="button">${iconSvg('infinity', 20)}</button>` : ''}
    </div>`;

  return `
  <div class="${P}-root">
  <div class="${popClass}" style="--${P}-ink:${persistent ? 'var(--cmes-goalInk,#573387)' : ink}">
    <div class="${P}-pane ${P}-main">
      <button class="${P}-tool ${P}-fast${fast ? ' active' : ''}">${boltSvg(fast)}</button>
      ${headingHtml}
      <button class="${P}-tool ${P}-reset">${svg(ICON.reset, '16px')}</button>
      ${controls}
      ${message ? `<div class="${P}-warning" role="status"><span>更快消耗使用额度</span></div>` : ''}
    </div>
  </div></div>`;
}

function trigger(opts = {}) {
  const { level = 'high', fast = false, persistent = false, model = '6 Astra', dark = false } = opts;
  const e = EFFORTS[idxOf(level)];
  const ink = persistent ? 'var(--cmes-goalInk,#573387)' : (dark ? INK_DARK[level] : INK[level]);
  const peak = level === 'max';
  const bolt = fast
    ? `<svg class="${P}-bolt" viewBox="0 0 24 24" aria-hidden="true" style="width:14px;height:16px"><path d="${ICON.bolt}"/></svg>`
    : '';
  const label = persistent ? 'Persistent' : e.label;
  return `<div class="${P}-root" style="display:inline-flex">
  <button class="${P}-trigger${peak ? ' peak' : ''}${fast ? ' fast' : ''}" style="--${P}-ink:${ink}">
    ${bolt}
    <span class="${P}-caption">${model}</span>
    <span class="${P}-triggerEffort">${label}</span>
    ${svg(ICON.down, '12px').replace('style="', `class="${P}-chev" style="`)}
  </button></div>`;
}

const MODELS = [
  { group: 'xiaomi', items: [['MiMo-V2.6-Flash', false, 7]] },
  { group: 'DeepSeek', items: [['DeepSeek-V4-Pro', false, 7]] },
  { group: 'DeepSeek Account', items: [['DeepSeek-V4-Flash', false, 7]] },
  { group: 'WorkBuddy', items: [['WorkBuddy-Coder', false, 0]] },
  { group: 'Trae', items: [['6 Astra', true, 7], ['5.5', false, 7], ['6.1 Sol', false, 7], ['5.6 Terra', false, 7], ['5.6 Sol', false, 7]] }
];
const ROW_H = 41, MODEL_H = 39, LIST_MAX_H = 252, LIST_PAD_B = 4;
const HEAD_H = 36, SEARCH_H = 40, EMPTY_H = 48, SEC_H = 30, PAD = 20;
const CUR = 'Trae';

function modelsPane({ query = '', view = 1, sub = null } = {}) {
  const q = query.trim().toLowerCase();
  const active = MODELS.find(g => g.group === sub) || null;
  let rows = [];
  if (active) {
    rows = active.items.filter(([name]) => {
      const n = name.toLowerCase();
      if (n.includes(q)) return true;
      let i = 0; for (const ch of n) if (ch === q[i]) i++;
      return i === q.length;
    });
  }
  const h = (view !== 2 || !active)
    ? PAD + Math.max(44, SEC_H + MODELS.length * ROW_H)
    : PAD + Math.max(44, HEAD_H + SEARCH_H + (rows.length === 0 ? EMPTY_H + LIST_PAD_B
      : Math.min(rows.length * MODEL_H + LIST_PAD_B, LIST_MAX_H)));

  const providerNodes = MODELS.map(g => `<button class="${P}-row" type="button" aria-expanded="${view === 2 && sub === g.group}">
      <span class="${P}-rowName">${g.group}</span>
      <span class="${P}-rowDot"${g.group === CUR ? '' : ' hidden'} aria-hidden="true"></span>
      ${svg(ICON.chevron, '11px').replace('style="', `class="${P}-rowChev" style="`)}
    </button>`).join('');

  const modelNodes = rows.map(([name, sel, lv]) => `
    <button class="${P}-model${sel ? ' sel' : ''}${lv === 0 ? ' na' : ''}" type="button" role="menuitemradio" aria-checked="${sel}">
      <span class="${P}-modelName"><span>${name}</span><span class="${P}-cnt">${lv === 0 ? '不支持' : lv + ' 档'}</span></span>
      ${svg(ICON.check, '15px').replace('style="', `class="${P}-ck" style="`)}
    </button>`).join('') || `<div class="${P}-empty">没有匹配的模型</div>`;

  return `
  <div class="${P}-root">
  <div class="${P}-popover" style="--${P}-height:${h}px">
    <div class="${P}-pane ${P}-models">
      <div class="${P}-viewport${view === 2 ? ' view2' : ''}">
        <div class="${P}-page slot1">
          <div class="${P}-sec">切换模型</div>
          <div class="${P}-rows">${providerNodes}</div>
        </div>
        <div class="${P}-page slot2">
          <div class="${P}-head">
            <button class="${P}-back" type="button" aria-label="返回">${svg(ICON.chevron, '12px')}</button>
            <span class="${P}-title">${active ? active.group : ''}</span>
          </div>
          <label class="${P}-search">${svg(ICON.search, '13px')}<input type="text" value="${query}" placeholder="搜索模型…"></label>
          <div class="${P}-list">${modelNodes}</div>
        </div>
      </div>
    </div>
  </div></div>`;
}

/* ---------- page scaffolding ---------- */
const TOKENS = `
:root{
  --dsw-font-family:"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;
  --dsw-alias-bg-layer-1:#ececed;
  --dsw-alias-bg-layer-2:#ffffff;
  --dsw-alias-bg-layer-3:#f1f2f4;
  --dsw-alias-label-primary:#15171b;
  --dsw-alias-label-secondary:#707073;
  --dsw-alias-label-tertiary:#9aa0ab;
  --dsw-alias-label-caption:#7c8290;
  --dsw-alias-border-l1:rgba(0,0,0,.08);
  --dsw-alias-interactive-bg-hover:rgba(20,22,26,.055);
  --dsw-specific-menu:#ffffff;
  --dsw-elevation-panel:0 0 0 .5px rgba(0,0,0,.05),0 5px 18px rgba(0,0,0,.10);
  --dsw-menu-backdrop-filter:none;
  --dsw-focus-ring-color:#3989e9;
  --dsw-alias-state-business-primary:#3989e9;
  --dsw-alias-state-error-primary:#e5484d;
}
`;
const DARK_TOKENS = `
.canvas{
  --dsw-alias-bg-layer-1:#232324;
  --dsw-alias-bg-layer-2:#2c2c2e;
  --dsw-alias-bg-layer-3:#353638;
  --dsw-alias-label-primary:#f9fafb;
  --dsw-alias-label-secondary:#cfd3d6;
  --dsw-alias-label-tertiary:#adb2b8;
  --dsw-alias-label-caption:#81858c;
  --dsw-alias-border-l1:#ffffff0f;
  --dsw-alias-interactive-bg-hover:#ffffff14;
  --dsw-specific-menu:#43454a73;
  --dsw-elevation-panel:0 0 0 .5px #ffffff0f,0 3px 8px 0 #00000014,0 0 16px 0 #0000000a;
  --dsw-menu-backdrop-filter:none;
  --cmes-knob:#f9fafb;--cmes-knobShadow:rgba(0,0,0,.45);
  --cmes-dotPassed:#f9fafb;
  --cmes-accent:#7aaaff;--cmes-accentPeak:#c39bff;--cmes-accentHalo:rgba(122,170,255,.20);
  --cmes-warnHi:#c39bff;--cmes-warnLo:#f3e6ff;
  --dsw-elevation-stroke-color:rgba(176,133,255,.45);
}`;

const HARNESS = `
html,body{margin:0;padding:0}
body{background:#eef1f6;font-family:var(--dsw-font-family);color:#15171b;-webkit-font-smoothing:antialiased}
.canvas{position:relative;overflow:hidden}
.host{position:relative}
.host .${P}-popover{position:absolute!important;bottom:auto!important;left:0!important;top:0!important}
.hostList .${P}-popover{position:static!important;bottom:auto!important;left:auto!important;top:auto!important}
.tipLayer .${P}-tip{opacity:1!important;visibility:visible!important;transform:none!important}
/* freeze the 1.8s Ultra notice at its visible frame so the shot is deterministic */
.${P}-controls.notifying{animation:none!important;opacity:0!important}
.${P}-warning{animation:none!important;opacity:1!important;transform:none!important}
.${P}-warning span{animation:none!important}
`;

const SKY_SCRIPT = `
${SKY_SRC}
document.querySelectorAll('canvas.${P}-sky').forEach(c => {
  const st = JSON.parse(c.dataset.state || '{}');
  const s = Object.assign({ time: 1.2, wind: 0, orbit: .8, wash: .9, fast: 0, peak: 0, goal: 0 }, st);
  const ctx = c.getContext('2d');
  const width = c.offsetWidth || 240;
  if (!width) return;
  ctx.setTransform(c.width / width, 0, 0, c.height / 26, 0, 0);
  paintSky(ctx, width, s);
});
`;

const page = (title, body, w, h, dark = false) => `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title>
<style>${TOKENS}${dark ? DARK_TOKENS : ''}${css}${HARNESS}
.canvas{width:${w}px;height:${h}px}
</style></head>
<body><div class="canvas">${body}</div>
<script>${SKY_SCRIPT}</script>
</body></html>`;

const LABEL = 'font-size:11px;font-weight:700;letter-spacing:.1em;color:#7c8290;margin-bottom:8px';

/* ---------- the shots ---------- */
const shots = [];

/* 1. hero */
shots.push({
  name: 'hero',
  w: 1280, h: 700,
  html: page('hero', `
  <div style="position:absolute;inset:0;background:
      radial-gradient(900px 460px at 10% -10%, #dfe9ff 0%, transparent 58%),
      radial-gradient(820px 520px at 98% 104%, #ece2ff 0%, transparent 60%),
      linear-gradient(180deg,#f7f9fd 0%,#eef1f8 100%)"></div>
  <div style="position:absolute;left:0;right:0;top:0;padding:52px 60px 0">
    <div style="font-size:13px;font-weight:700;letter-spacing:.16em;color:#7c8290">DEEPSEEK HARNESS · CLIENT PLUGIN</div>
    <div style="margin-top:12px;font-size:38px;font-weight:650;letter-spacing:-.01em;color:#0f1116">
      把 Codex 的模型选择器，搬进 DSH 输入框
    </div>
    <div style="margin-top:10px;font-size:15px;color:#5b6270">七档推理强度 · 一个 ∞ 档 Persistent · 两级模型下钻</div>
  </div>

  <div style="position:absolute;left:0;right:0;top:250px;display:flex;gap:30px;align-items:flex-start;justify-content:center">
    <div style="flex:0 0 auto">
      <div style="${LABEL}"><span style="color:#8b46ee">①</span> 推理强度 · ULTRA</div>
      <div class="host" style="width:272px;height:104px">${effortPane({ level: 'max' })}</div>
      <div style="margin-top:16px;font-size:11px;font-weight:700;letter-spacing:.1em;color:#7c8290;margin-bottom:10px">收起态</div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
        ${trigger({ level: 'low' })}${trigger({ level: 'high' })}${trigger({ level: 'max' })}
        ${trigger({ level: 'high', fast: true })}
      </div>
    </div>
    <div style="flex:0 0 auto">
      <div style="${LABEL}"><span style="color:#3a83f7">②</span> 模型列表 · 第一级 PROVIDER</div>
      <div class="hostList" style="width:272px">${modelsPane({ view: 1 })}</div>
    </div>
    <div style="flex:0 0 auto">
      <div style="${LABEL}"><span style="color:#3a83f7">③</span> 第二级 · 模型 + 搜索</div>
      <div class="hostList" style="width:272px">${modelsPane({ view: 2, sub: 'Trae' })}</div>
    </div>
  </div>
  `, 1280, 700)
});

/* 2. the seven stops */
shots.push({
  name: 'effort-levels',
  w: 1240, h: 660,
  html: page('effort levels', `
  <div style="position:absolute;inset:0;background:#f4f6fa"></div>
  <div style="position:absolute;left:44px;top:34px;font-size:19px;font-weight:650;color:#0f1116">七档等距 · 每档一色</div>
  <div style="position:absolute;left:44px;top:64px;font-size:13px;color:#5b6270">所有推理模型都显示同样 7 档；填充 / 轨道底色 / 标题文字同步换色，色相从蓝 216.6° 单调推进到紫罗兰 263.9°</div>
  <div style="position:absolute;left:44px;top:112px;display:flex;flex-wrap:wrap;gap:22px 26px">
    ${EFFORTS.map((e) => `
      <div>
        <div style="${LABEL}">${e.label.toUpperCase()} · <code style="font-family:ui-monospace,Consolas,monospace;text-transform:none;color:#3a83f7">${e.id}</code></div>
        <div class="host" style="width:272px;height:104px">${effortPane({ level: e.id })}</div>
      </div>`).join('')}
  </div>
  `, 1240, 660)
});

/* 3. model pane */
shots.push({
  name: 'model-panel',
  w: 1180, h: 620,
  html: page('model panel', `
  <div style="position:absolute;inset:0;background:#f4f6fa"></div>
  <div style="position:absolute;left:44px;top:32px;font-size:19px;font-weight:650;color:#0f1116">模型面板 · 两级下钻</div>
  <div style="position:absolute;left:44px;top:62px;font-size:13px;color:#5b6270">第一级列出 provider（当前模型所在组带蓝点）→ 点开横向滑入该 provider 的模型与搜索框</div>
  <div style="position:absolute;left:44px;top:112px;display:flex;gap:26px;align-items:flex-start">
    <div>
      <div style="${LABEL}">第一级 · PROVIDER</div>
      <div class="hostList" style="width:272px">${modelsPane({ view: 1 })}</div>
    </div>
    <div>
      <div style="${LABEL}">第二级 · 模型 + 搜索「5」</div>
      <div class="hostList" style="width:272px">${modelsPane({ view: 2, sub: 'Trae', query: '5' })}</div>
    </div>
    <div>
      <div style="${LABEL}">第二级 · 无匹配</div>
      <div class="hostList" style="width:272px">${modelsPane({ view: 2, sub: 'Trae', query: 'zzz' })}</div>
    </div>
  </div>
  `, 1180, 620)
});

/* 4. Fast (Agent Teams) */
shots.push({
  name: 'fast',
  w: 1160, h: 420,
  html: page('fast mode', `
  <div style="position:absolute;inset:0;background:#f4f6fa"></div>
  <div style="position:absolute;left:48px;top:32px;font-size:19px;font-weight:650;color:#0f1116">⚡ Fast · 开 / 关对比</div>
  <div style="position:absolute;left:48px;top:62px;font-size:13px;color:#5b6270">
    同一个「High」档位下对比：⚡ 由描边变实心、轨道亮起星尘、收起态多一颗 ⚡
  </div>

  <div style="position:absolute;left:48px;top:118px;display:flex;gap:32px;align-items:flex-start">
    <div>
      <div style="${LABEL}">FAST 关</div>
      <div class="host" style="width:272px;height:120px">${effortPane({ level: 'high', fast: false })}</div>
      <div style="margin-top:16px;font-size:11px;font-weight:700;letter-spacing:.1em;color:#7c8290;margin-bottom:10px">收起态</div>
      <div>${trigger({ level: 'high' })}</div>
    </div>
    <div>
      <div style="font-size:11px;font-weight:700;letter-spacing:.1em;color:#3988f6;margin-bottom:10px">FAST 开</div>
      <div class="host" style="width:272px;height:120px">${effortPane({ level: 'high', fast: true })}</div>
      <div style="margin-top:16px;font-size:11px;font-weight:700;letter-spacing:.1em;color:#7c8290;margin-bottom:10px">收起态</div>
      <div>${trigger({ level: 'high', fast: true })}</div>
    </div>
  </div>

  <div style="position:absolute;left:790px;top:118px;width:330px">
    <div style="font-size:11px;font-weight:700;letter-spacing:.1em;color:#7c8290;margin-bottom:12px">⚡ 改变什么</div>
    <div style="display:flex;flex-direction:column;gap:13px">
      <div style="display:flex;gap:11px">
        <div style="width:3px;border-radius:2px;background:#3988f6;flex:none"></div>
        <div style="font-size:13px;color:#3c414a;line-height:1.6">
          <b style="color:#0f1116">联动 DSH 团队协作</b><br>宿主支持 Agent Teams 时，⚡ 直接开关真实的多代理协作
        </div>
      </div>
      <div style="display:flex;gap:11px">
        <div style="width:3px;border-radius:2px;background:#3988f6;flex:none"></div>
        <div style="font-size:13px;color:#3c414a;line-height:1.6">
          <b style="color:#0f1116">1.5 倍速 · 用量更多</b><br>悬停 ⚡ 出现说明浮层；实际消耗随任务而异
        </div>
      </div>
      <div style="display:flex;gap:11px">
        <div style="width:3px;border-radius:2px;background:#3988f6;flex:none"></div>
        <div style="font-size:13px;color:#3c414a;line-height:1.6">
          <b style="color:#0f1116">图标变实心 · 星尘点亮</b><br>描边 1.5 → 实心 + 0.7 细描边，轨道亮起星尘流
        </div>
      </div>
      <div style="display:flex;gap:11px">
        <div style="width:3px;border-radius:2px;background:#b6b6b8;flex:none"></div>
        <div style="font-size:13px;color:#3c414a;line-height:1.6">
          <b style="color:#0f1116">宿主没有该能力时降级</b><br>退回按会话记忆的纯视觉开关，不影响输入框
        </div>
      </div>
    </div>
  </div>
  `, 1160, 420)
});

/* 5. the ∞ Persistent tier */
shots.push({
  name: 'persistent',
  w: 1280, h: 620,
  html: page('persistent tier', `
  <div style="position:absolute;inset:0;background:#f4f6fa"></div>
  <div style="position:absolute;left:44px;top:32px;font-size:19px;font-weight:650;color:#0f1116">∞ Persistent · 滑轨右端的第八档</div>
  <div style="position:absolute;left:44px;top:62px;font-size:13px;color:#5b6270">∞ 不是视觉装饰：它调用 DSH 原生的 /goal 目标体系 —— 拖到那儿即可开启，松开手就能停 / 恢复</div>

  <div style="position:absolute;left:44px;top:120px;display:flex;gap:30px;align-items:flex-start">
    <div>
      <div style="${LABEL}">① 常态 · ∞ 停在右端</div>
      <div class="host" style="width:272px;height:104px">${effortPane({ level: 'high' })}</div>
    </div>
    <div>
      <div style="${LABEL}">② 拖动中 · 旋钮进入 ⌒</div>
      <div class="host" style="width:272px;height:104px">${effortPane({ level: 'high', persistent: true, docking: true })}</div>
    </div>
    <div>
      <div style="${LABEL}">③ 已开启 · Persistent</div>
      <div class="host" style="width:272px;height:104px">${effortPane({ level: 'high', persistent: true })}</div>
    </div>
    <div>
      <div style="${LABEL}">收起态</div>
      <div style="display:flex;flex-direction:column;gap:10px;align-items:flex-start;padding-top:6px">
        ${trigger({ level: 'high' })}
        ${trigger({ level: 'high', persistent: true })}
      </div>
    </div>
  </div>

  <div style="position:absolute;left:44px;top:300px;display:flex;gap:56px">
    <div style="width:360px">
      <div style="font-size:11px;font-weight:700;letter-spacing:.1em;color:#7c8290;margin-bottom:10px">它做什么</div>
      <div style="font-size:13px;color:#3c414a;line-height:1.75">
        点 ∞ 会在输入框里插入 DSH 原生的 <code style="font-family:ui-monospace,Consolas,monospace;color:#3a83f7">/goal</code> 命令，
        <b style="color:#0f1116">发送后才真正创建目标</b>；发送前再点一次或选一个普通档位，命令会被移除。
      </div>
    </div>
    <div style="width:360px">
      <div style="font-size:11px;font-weight:700;letter-spacing:.1em;color:#7c8290;margin-bottom:10px">已有目标时</div>
      <div style="font-size:13px;color:#3c414a;line-height:1.75">
        ∞ 可以<b style="color:#0f1116">暂停 / 恢复</b>运行中的目标；选一个普通档位或按重置会暂停它。
        目标轮数仍由 DSH 自己控制，插件不插手。
      </div>
    </div>
    <div style="width:360px">
      <div style="font-size:11px;font-weight:700;letter-spacing:.1em;color:#7c8290;margin-bottom:10px">拖动也能到</div>
      <div style="font-size:13px;color:#3c414a;line-height:1.75">
        滑轨右侧原本有 50px 空隙（留给 ∞ 圆钮），几何上表达不出「第八档」。
        现在指针进入圆钮区域就算命中这一档，<b style="color:#0f1116">拖过去是滑过去，不是瞬移</b>。
      </div>
    </div>
  </div>
  `, 1280, 620)
});

/* 6. details: tooltip + ultra warning */
shots.push({
  name: 'details',
  w: 860, h: 470,
  html: page('details', `
  <div style="position:absolute;inset:0;background:#f4f6fa"></div>
  <div style="position:absolute;left:44px;top:32px;font-size:19px;font-weight:650;color:#0f1116">两个细节</div>
  <div style="position:absolute;left:44px;top:62px;font-size:13px;color:#5b6270">Fast 说明浮层渲染在弹层之外（弹层的 backdrop-filter 会让它成为 fixed 子元素的包含块）；Ultra 档短暂显示额度警示</div>
  <div style="position:absolute;left:44px;top:186px;display:flex;gap:34px;align-items:flex-start">
    <div>
      <div style="${LABEL}">FAST 说明浮层</div>
      <div style="height:74px"></div>
      <div class="host tipLayer" style="width:272px;height:200px">${effortPane({ level: 'high', fast: true })}
        <span class="${P}-tip" role="tooltip" style="position:absolute;left:-6px;top:-58px">
          <span class="${P}-tipTitle">1.5 倍消耗</span>
        </span>
      </div>
    </div>
    <div>
      <div style="${LABEL}">ULTRA 进入瞬间</div>
      <div style="height:74px"></div>
      <div class="host" style="width:272px;height:200px">${effortPane({ level: 'max', message: true })}</div>
    </div>
  </div>
  `, 860, 470)
});

/* 7. dark mode */
shots.push({
  name: 'dark-mode',
  w: 1240, h: 660,
  dark: true,
  html: page('dark mode', `
  <div style="position:absolute;inset:0;background:
      radial-gradient(900px 460px at 8% -12%, rgba(146,143,255,.12) 0%, transparent 58%),
      radial-gradient(820px 520px at 99% 108%, rgba(189,145,255,.10) 0%, transparent 60%),
      linear-gradient(180deg,#17171a 0%,#0f0f12 100%)"></div>
  <div style="position:absolute;left:44px;top:32px;font-size:19px;font-weight:650;color:#f9fafb">深色模式 · 每档一色</div>
  <div style="position:absolute;left:44px;top:62px;font-size:13px;color:#a5a9b1">同一份 CSS 在官方深色表面下重新求解：主题判定读 body[data-ds-dark-theme]，切换即时变色，浅色主题逐位未动</div>
  <div style="position:absolute;left:44px;top:112px;display:flex;flex-wrap:wrap;gap:22px 26px">
    ${EFFORTS.map(e => `
      <div>
        <div style="${LABEL}">${e.label.toUpperCase()} · <code style="font-family:ui-monospace,Consolas,monospace;text-transform:none;color:${FILL_DARK[e.id]}">${FILL_DARK[e.id]}</code></div>
        <div class="host" style="width:272px;height:104px">${effortPane({ level: e.id, dark: true })}</div>
      </div>`).join('')}
    <div>
      <div style="${LABEL}">ULTRA · 警示</div>
      <div class="host" style="width:272px;height:104px">${effortPane({ level: 'max', message: true, dark: true })}</div>
    </div>
    <div>
      <div style="${LABEL}">PERSISTENT</div>
      <div class="host" style="width:272px;height:104px">${effortPane({ level: 'high', persistent: true, dark: true })}</div>
    </div>
    <div>
      <div style="${LABEL}">收起态</div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;width:272px;min-height:104px">
        ${trigger({ level: 'high', fast: true, dark: true })}${trigger({ level: 'max', dark: true })}${trigger({ level: 'off', dark: true })}
      </div>
    </div>
  </div>
  `, 1240, 660, true)
});

/* ---------- write + screenshot ---------- */
const CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
];
const browser = CANDIDATES.find(p => existsSync(p)) || null;
if (!browser) throw new Error('no browser found');

let done = 0;
for (const s of shots) {
  const htmlPath = join(OUT, `${s.name}.html`);
  writeFileSync(htmlPath, s.html, 'utf8');
  const png = join(OUT, `${s.name}.png`);
  execFileSync(browser, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2',
    `--screenshot=${png}`, `--window-size=${s.w},${s.h}`,
    `file:///${htmlPath.replace(/\\/g, '/')}`
  ], { stdio: 'ignore', timeout: 60000 });
  console.log(`wrote docs/images/${s.name}.png (${s.w}x${s.h} @2x, ${readFileSync(png).length} bytes)`);
  done++;
}
console.log(`\n${done}/${shots.length} PNGs generated`);
