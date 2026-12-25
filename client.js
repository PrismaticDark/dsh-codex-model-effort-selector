/**
 * Codex model + reasoning-effort selector — client (web) bundle.
 *
 * Replaces DSH's compact `conversation.input.model` seat with a Codex-style
 * popover that holds two panes:
 *
 *   - `models` — the provider-grouped model list (Codex list styling)
 *   - `effort` — the pixel-replica reasoning-effort slider
 *
 * Every geometry value in `CSS` was measured frame-by-frame from the original
 * Codex desktop recording (93 frames); see `docs/codex-reasoning-slider-spec.md`.
 * The recording was captured at 1.385x, so CSS px = recorded px / 1.385.
 *
 * Written by hand against the documented host API:
 *   ctx.slots            — `conversation.input.model` seat
 *   ctx.modelDirectories — session-scoped catalog + `select()`
 *   ctx.sessions         — subagent address check
 *   ctx.locale           — dictionaries
 *
 * Persistent is optional. It uses the session's native /goal command and
 * goal lifecycle, independently of the provider's reasoning effort.
 */

window.__ModuleLoader__.load({
  id: 'dsh-codex-model-effort-selector',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useLayoutEffect, useRef, useSyncExternalStore, useMemo } = React;

    const NS = 'dsh-codex-model-effort-selector';
    const P = 'cmes';   // class prefix

    /* ------------------------------------------------------------------ *
     * Copy
     * ------------------------------------------------------------------ */
    /* Both dictionaries must carry an identical key set. Effort labels live
     * here too, so the ladder re-localises live when the user switches
     * language — no reload, no remount. */
    const zh = {
      choose: '选择模型', effort: '推理强度', fast: '1.5 倍消耗',
      reset: 'Reset to default',
      warning: '更快消耗使用额度', model: '切换模型', back: '返回',
      loading: '正在加载模型', empty: '没有可用模型',
      unsupported: '此模型未提供推理强度', retry: '重试',
      busy: '正在切换', failed: '切换失败',
      unavailable: '此会话不能切换模型',
      search: '搜索模型', noMatch: '没有匹配的模型', clear: '清除搜索',
      'effort.off': 'Off', 'effort.minimal': 'Minimal', 'effort.low': 'Low',
      'effort.medium': 'Medium', 'effort.high': 'High', 'effort.xhigh': 'Extra High',
      'effort.max': 'Ultra'
    };
    const en = {
      choose: 'Select model', effort: 'Reasoning effort', fast: '1.5× usage',
      reset: 'Reset to default',
      warning: 'Uses more quota', model: 'Switch model', back: 'Back',
      loading: 'Loading models', empty: 'No available models',
      unsupported: 'This model provides no reasoning effort levels', retry: 'Retry',
      busy: 'Switching', failed: 'Selection failed',
      unavailable: 'Model selection unavailable',
      search: 'Search models', noMatch: 'No matching models', clear: 'Clear search',
      'effort.off': 'Off', 'effort.minimal': 'Minimal', 'effort.low': 'Light',
      'effort.medium': 'Medium', 'effort.high': 'High', 'effort.xhigh': 'Extra High',
      'effort.max': 'Ultra'
    };

    /* ------------------------------------------------------------------ *
     * Effort ladder — Codex vocabulary applied to whatever ids DSH reports.
     *
     * The original Codex slider is five evenly spaced stops labelled
     * 轻度 / 中 / 高 / 极高 / Ultra. We reuse that ladder for ordering, and
     * fall back to the model's own `name` for ids we do not recognise.
     * ------------------------------------------------------------------ */
    const EFFORT_ORDER = [
      'off', 'none', 'minimal', 'low', 'medium', 'mid',
      'high', 'xhigh', 'extra-high', 'max', 'ultra'
    ];
    /* Which ids map onto the localised labels above. */
    const EFFORT_KEY = {
      off: 'effort.off', none: 'effort.off', minimal: 'effort.minimal',
      low: 'effort.low', medium: 'effort.medium', mid: 'effort.medium',
      high: 'effort.high', xhigh: 'effort.xhigh', 'extra-high': 'effort.xhigh',
      max: 'effort.max', ultra: 'effort.max'
    };
    /* The "Ultra" tier: the one stop that turns the rail violet and raises the
     * quota warning. Keyed on the id, exactly like the original app, so a
     * 3-level model (light/high) never fakes an Ultra stop. */
    const PEAK_IDS = ['max', 'ultra'];
    const isPeakId = id => PEAK_IDS.includes(String(id ?? '').toLowerCase().trim());

    /* ------------------------------------------------------------------ *
     * Per-effort palette.
     *
     * Every value clears three WCAG floors, verified by `test/palette.mjs`,
     * SEPARATELY PER THEME (the shipped dark card #2a2b2e and the light card
     * #f8f9fa composite differ by ~13:1 in luminance, so no single ramp can
     * serve both — see the disjoint luminance windows in docs/ARCHITECTURE.md):
     *   A. fill vs the unfilled rail                      >= 2.5
     *   B. knob vs fill                                   >= 2.2
     *   C. heading ink vs card                            >= 4.5  — AA body text
     *
     * `minimal` cannot be a genuinely light blue in LIGHT mode: anything
     * lighter than ~#4a8ef8 drops below floor A against the pale rail and
     * washes out. The "low energy" feel therefore comes from ink + saturation,
     * not from lightness.
     *
     * `off` is deliberately neutral slate — a closed level must not look
     * energised, and it must not be mistakable for the pale-violet Ultra.
     * ------------------------------------------------------------------ */
    /* The ramp is ordered by HUE, not by lightness: 216.6deg -> 263.9deg,
     * blue drifting to violet as effort rises. Luminance is deliberately NOT
     * monotonic — violet is inherently darker than blue at equal saturation,
     * so demanding a darkening ramp would force `max` to desaturate toward
     * pink and stop reading as "Ultra". `max` is instead the most luminous of
     * the violet pair, which suits a peak level.
     * All fills clear >= 2.5 against the unfilled rail. */
    const EFFORT_FILL = {
      off: '#8a8a8f', minimal: '#4a8ef8', low: '#3a83f7', medium: '#4a72f2',
      high: '#5f5ce8', xhigh: '#7b48e8', max: '#914ef6'
    };
    const EFFORT_INK = {
      off: '#707073', minimal: '#2b62bd', low: '#2f6fd0', medium: '#3a55b8',
      high: '#4a3fc0', xhigh: '#6a35c8', max: '#8b46ee'
    };
    /* ------------------------------------------------------------------ *
     * Dark palette — solved per level against the SHIPPED dark surfaces
     * (`@deepseek-ai/dsh-client-ui-theme`, v0.2.0-rc.2):
     *   card  = --dsw-specific-menu #43454a73 over page #151517 -> #2a2b2e
     *   card token fallback = --dsw-alias-bg-layer-2            -> #2c2c2e
     *   card upper bound    = --dsw-alias-bg-layer-3            -> #353638
     *   rail  = --dsw-alias-bg-layer-1 (an inset groove)        -> #232324
     *   knob  = --dsw-alias-label-primary (a bright puck)       -> #f9fafb
     * Ink is checked against the LIGHTEST surface (#353638) so it clears 4.5
     * everywhere the component can be painted.
     *
     * The ramp keeps the light palette's HUE axis (216 -> 264deg, blue to
     * violet) but inverts the energy reading: in light mode effort read as a
     * deepening ink, while on a dark card darker ink means LESS visible, so
     * relative luminance now rises 0.245 -> 0.383 as effort climbs. Fills stay
     * below the knob's luminance so the knob still reads against the fill, and
     * inks stay above every dark surface so the level name never disappears.
     * ------------------------------------------------------------------ */
    const EFFORT_FILL_DARK = {
      off: '#737378', minimal: '#3684ff', low: '#448dff', medium: '#6e90ff',
      high: '#928fff', xhigh: '#b18dff', max: '#bd91ff'
    };
    const EFFORT_INK_DARK = {
      off: '#a9a9ae', minimal: '#73a9ff', low: '#76aafe', medium: '#8ba7ff',
      high: '#a4a2ff', xhigh: '#bc9cff', max: '#c39bff'
    };
    /* Unknown ids fall between `low` and `high` so a custom level still reads. */
    const FILL_FALLBACK = '#3a83f7';
    const INK_FALLBACK = '#2f6fd0';
    const FILL_FALLBACK_DARK = '#448dff';
    const INK_FALLBACK_DARK = '#76aafe';

    /** Which ladder bucket an effort id belongs to (for the palette). */
    function effortBucket(id) {
      const k = String(id ?? '').toLowerCase().trim();
      if (['off', 'none', '关闭', '无'].includes(k)) return 'off';
      if (k === 'minimal') return 'minimal';
      if (k === 'low') return 'low';
      if (k === 'medium' || k === 'mid') return 'medium';
      if (k === 'high') return 'high';
      if (k === 'xhigh' || k === 'extra-high') return 'xhigh';
      if (k === 'max' || k === 'ultra') return 'max';
      return null;
    }
    function fillFor(id, dark) {
      const b = effortBucket(id);
      if (b) return (dark ? EFFORT_FILL_DARK : EFFORT_FILL)[b];
      return dark ? FILL_FALLBACK_DARK : FILL_FALLBACK;
    }
    function inkFor(id, dark) {
      const b = effortBucket(id);
      if (b) return (dark ? EFFORT_INK_DARK : EFFORT_INK)[b];
      return dark ? INK_FALLBACK_DARK : INK_FALLBACK;
    }
    /** Mix a hex colour toward another by `t` (0..1). Used for the rail track. */
    function mixHex(a, b, t) {
      const pa = [1, 3, 5].map(i => parseInt(a.substr(i, 2), 16));
      const pb = [1, 3, 5].map(i => parseInt(b.substr(i, 2), 16));
      const out = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
      return '#' + out.map(v => v.toString(16).padStart(2, '0')).join('');
    }
    /* self-test: a non-linear mix would silently break the track's floor A */
    if (mixHex('#000000', '#ffffff', 0.5) !== '#808080') {
      throw new Error('mixHex self-test failed: the tint is not linear');
    }

    /* ------------------------------------------------------------------ *
     * Theme — dark mode detection.
     *
     * DSH signals the active palette by toggling `data-ds-dark-theme` on
     * `<body>` (the boot script sets it before any plugin runs, and the
     * shipped palette keys every dark token off that same attribute), so the
     * attribute — NOT `prefers-color-scheme` — is the authoritative signal:
     * the user can pick "dark" while the OS is light, and the media query
     * would then disagree with the palette actually in force.
     *
     * `useSyncExternalStore` keeps the reactive contract explicit: the store
     * notifies subscribers through a MutationObserver, so flipping the theme
     * in settings re-colours the popover live, with no reload.
     * ------------------------------------------------------------------ */
    const RAIL_BASE_LIGHT = '#e8e7e8';   // measured from the original recording
    const RAIL_BASE_DARK = '#232324';    // --dsw-alias-bg-layer-1 (inset groove)
    /* 22% of the level colour tinted over the rail base — the same mix the
     * light theme always used, just over a theme-correct base. */
    const TRACK_TINT = 0.22;

    function isDarkNow() {
      try {
        return typeof document !== 'undefined'
          && document.body != null
          && document.body.hasAttribute('data-ds-dark-theme') === true;
      } catch (e) { return false; }
    }
    function subscribeTheme(notify) {
      if (typeof MutationObserver === 'undefined' || typeof document === 'undefined'
        || document.body == null) return () => {};
      const mo = new MutationObserver(notify);
      mo.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });
      return () => mo.disconnect();
    }
    /** Reactive dark-mode flag for the component tree. */
    function useDarkTheme() {
      return useSyncExternalStore(subscribeTheme, isDarkNow, () => false);
    }
    /** The rail's un-filled base colour for the active theme. */
    function railBase(dark) {
      return dark ? RAIL_BASE_DARK : RAIL_BASE_LIGHT;
    }
    /** Tinted track: the base mixed 22% toward the current level's fill. */
    function trackFor(fill, dark) {
      return mixHex(railBase(dark), fill, TRACK_TINT);
    }

    function rank(id) {
      const i = EFFORT_ORDER.indexOf(String(id).toLowerCase());
      return i === -1 ? 50 : i;
    }
    /** Sort the model's declared efforts into Codex ladder order. */
    function sortEfforts(list) {
      return [...(list || [])].sort((a, b) => rank(a.id) - rank(b.id));
    }
    /** Localised label for an effort; falls back to the model's own name. */
    function effortLabel(effort, t) {
      if (!effort) return '';
      const key = EFFORT_KEY[String(effort.id).toLowerCase()];
      if (key) {
        const translated = t(key);
        // locale lookup echoes the key back when it is missing
        if (translated && translated !== key) return translated;
      }
      return effort.name || effort.id;
    }

    /* LOCAL PATCH: 恢复七档阶梯（Off / Minimal / Low / Medium / High / Extra High / Ultra），
     * 所有推理模型都显示同样 7 个档位；每档记住该模型真正认得的 effort id（dispatch），
     * 提交时发真实 id，界面统一、请求依旧合法。
     * 档位映射（严格复盘引擎）：每一档先找模型真实支持的对应 effort；
     * 找到了就直接发真实档位，找不到才按兜底逻辑发：
     *   关闭      → 模型有 off/none 就发它，否则发最低档
     *   Minimal   → 模型有 minimal 就发它，否则发最低档
     *   Low       → 模型有 low 就发它，否则发最低档
     *   Medium    → 模型有 medium/mid 就发它，否则发最低档（绝大部分模型都有中档）
     *   High      → 模型有 high 就发它，否则取 2/3 位置的档
     *   Extra High→ 模型有 xhigh/extra-high 就发它，否则发 high 兜底档
     *   Ultra     → 模型有 max/ultra 就发它，否则取最高档 */
    const LADDER_STOPS = [
      { id: 'off', name: 'Off' },
      { id: 'minimal', name: 'Minimal' },
      { id: 'low', name: 'Low' },
      { id: 'medium', name: 'Medium' },
      { id: 'high', name: 'High' },
      { id: 'xhigh', name: 'Extra High' },
      { id: 'max', name: 'Ultra' }
    ];
    const normEffort = id => String(id ?? '').toLowerCase().trim();
    function officialLadder(list) {
      const real = sortEfforts(list);
      if (real.length === 0) return [];
      const offEffort = real.find(e => ['off', 'none'].includes(normEffort(e.id)));
      const active = real.filter(e => !['off', 'none'].includes(normEffort(e.id)));
      const pool = active.length ? active : real;
      const lowest = pool[0];
      const high = pool.find(e => normEffort(e.id) === 'high')
        || pool[Math.min(pool.length - 1, Math.floor((pool.length - 1) * 2 / 3))];
      const max = pool.find(e => ['max', 'ultra'].includes(normEffort(e.id)))
        || pool[pool.length - 1];
      const at = (...ids) => pool.find(e => ids.includes(normEffort(e.id)));
      const dispatchFor = {
        off: (offEffort || lowest).id,
        minimal: (at('minimal') || lowest).id,
        low: (at('low') || lowest).id,
        medium: (at('medium', 'mid') || lowest).id,
        high: high.id,
        xhigh: (at('xhigh', 'extra-high') || high).id,
        max: max.id
      };
      return LADDER_STOPS.map(stop => ({
        id: stop.id, name: stop.name, dispatch: dispatchFor[stop.id]
      }));
    }
    /* 真实 effort id 应落在哪个显示档上：先按语义 id 精确匹配，再按 dispatch 兜底。 */
    function stopIdForReal(efforts, real) {
      if (real === undefined || real === null) return undefined;
      const k = normEffort(real);
      const alias = { none: 'off', mid: 'medium', 'extra-high': 'xhigh', ultra: 'max' }[k] || k;
      const exact = efforts.find(e => e.id === alias);
      if (exact) return exact.id;
      return efforts.find(e => normEffort(e.dispatch) === k)?.id;
    }
    /** 官方档位 id -> 该 provider 认得的 id */
    function dispatchOf(list, id) {
      const hit = list.find(e => e.id === id);
      return hit ? hit.dispatch : id;
    }

    /* ------------------------------------------------------------------ *
     * Geometry — measured from the original recording.
     *
     * Verified cross-checks (recorded px -> CSS px, ratio 1.385):
     *   card height    144 -> 104.0   |  rail top    91 -> 65.7
     *   rail height     36 ->  26.0   |  rail width 346 -> 249.8
     *   knob diameter   40 ->  28.9   |  dot diameter 5 ->   3.6
     *   list row pitch  42.6 -> 30.8  |  list font   14 ->  10.1 cap
     * ------------------------------------------------------------------ */
    const CSS = `
.${P}-root{position:relative;display:inline-flex;min-width:0;font-family:var(--dsw-font-family);font-size:14px;letter-spacing:0}
.${P}-root *{box-sizing:border-box;corner-shape:round}
.${P}-root button{font:inherit;cursor:pointer;border:0;background:transparent;color:inherit}

/* ---------- trigger (collapsed seat) ---------- */
.${P}-trigger{display:inline-flex;align-items:center;gap:5px;max-width:250px;height:28px;padding:0 7px;border-radius:8px;color:var(--dsw-alias-label-caption);font-size:13px!important}
.${P}-trigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.${P}-trigger:disabled{cursor:default;opacity:.55}
.${P}-trigger:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.${P}-bolt{width:14px;height:16px;flex:none;color:var(--dsw-alias-label-primary);fill:none;stroke:currentColor;stroke-width:1.5;stroke-linejoin:round}
.${P}-trigger.fast .${P}-bolt{fill:currentColor;stroke-width:.7}
.${P}-iconSmall{width:14px;height:14px;flex:none}
/* The caption is the ONLY part allowed to shrink: the model name truncates with
   an ellipsis while the level keeps its (two) characters. They used to share one
   truncating box, so with a long model name — and with Fast on, which costs
   another ~21px for the ⚡ — the level slid past the ellipsis and disappeared. */
.${P}-caption{flex:0 1 auto;display:var(--dsh-composer-model-text-display,inline);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.${P}-triggerEffort{flex:none;display:var(--dsh-composer-model-text-display,inline);white-space:nowrap;color:var(--${P}-ink,var(--dsw-alias-label-caption));transition:color .2s ease}
.${P}-compact{display:var(--dsh-composer-model-icon-display,none)}
.${P}-chev{width:12px;height:12px;flex:none;color:var(--dsw-alias-label-caption);transition:transform .12s ease}
.${P}-trigger[aria-expanded=true] .${P}-chev{transform:rotate(180deg)}

/* Fast tooltip — use the browser top layer to escape host clipping. */

.${P}-tip{position:fixed;inset:auto;margin:0;border:0;width:max-content;height:auto;max-width:calc(100vw - 16px);box-sizing:border-box;z-index:1400;padding:7px 13px;white-space:normal;overflow-wrap:anywhere;background:#1d1d21;box-shadow:0 4px 14px #0002;border-radius:17px;font-size:12px;line-height:17px;text-align:center;color:#c8c8cd;opacity:0;visibility:hidden;pointer-events:none;transform-origin:50% 100%;transform:translateY(4px) scale(.94);transition:opacity .12s,transform .26s cubic-bezier(.19,1,.3,1.35),visibility 0s .16s}
.${P}-tip.show{opacity:1;visibility:visible;transform:none;transition-delay:.05s,.05s,0s}
.${P}-tip span{display:block}
.${P}-tip .${P}-tipTitle{color:#fff;font-size:13px;font-weight:600;line-height:18px}

/* ---------- popover ---------- */
.${P}-popover{position:fixed;bottom:var(--${P}-bottom,40px);left:var(--${P}-left,12px);width:var(--${P}-w,272px);max-width:calc(100vw - 24px);height:var(--${P}-height,104px);max-height:var(--${P}-room,calc(100vh - 12px));padding:0;background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2));border-radius:14px;box-shadow:var(--dsw-elevation-panel);backdrop-filter:var(--dsw-menu-backdrop-filter);z-index:1100;overflow:hidden;transform-origin:bottom center;transition:opacity .18s ease,transform .32s cubic-bezier(.18,.95,.28,1.32),height .3s cubic-bezier(.2,.88,.24,1.16),visibility 0s}
.${P}-popover.closed{opacity:0;pointer-events:none;visibility:hidden;transform:scale(.93);transition:opacity .14s,transform .18s ease,visibility 0s .18s}
.${P}-popover.peak{--dsw-elevation-stroke-color:rgba(145,78,246,.28)}

/* ---------- panes ---------- */
.${P}-pane{position:absolute;left:0;right:0;bottom:0;opacity:1;transform:translateY(0);transition:opacity .14s ease,transform .2s ease,visibility 0s}
.${P}-pane.hidden{opacity:0;pointer-events:none;visibility:hidden;transform:translateY(5px);transition-delay:0s,0s,.14s}

/* ---------- effort pane ---------- */
.${P}-main{height:104px;transition:opacity .14s ease,transform .2s ease,visibility 0s,height .3s cubic-bezier(.2,.88,.24,1.16)}
.${P}-tool{position:absolute;top:7px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;padding:0;border-radius:8px;color:var(--dsw-alias-label-caption)}
.${P}-tool:hover{background:var(--dsw-alias-interactive-bg-hover)}
.${P}-fast{left:7px}
.${P}-reset{right:7px}
.${P}-tool svg{width:16px;height:16px}
.${P}-fast.active{color:var(--${P}-accent,#3988f6)}
.${P}-popover.peak .${P}-fast.active{color:var(--${P}-accentPeak,#9b48eb)}
.${P}-modelLink{position:absolute;left:43px;right:43px;top:8px;height:42px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:2px 4px;border-radius:5px;transition:opacity .2s ease}
.${P}-modelLink:hover{background:var(--dsw-alias-interactive-bg-hover)}
.${P}-heading{display:flex;gap:3px;justify-content:center;align-items:center;max-width:100%;height:20px;color:var(--${P}-ink,#3989e9);font-size:14px;line-height:20px;white-space:nowrap;transition:color .2s ease}
.${P}-heading svg{width:10px;height:10px;color:var(--dsw-alias-label-caption)}
.${P}-modelName{display:block;max-width:100%;height:18px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.${P}-controls{position:absolute;bottom:0;left:0;right:0;height:52px}
.${P}-controls.notifying{opacity:0;pointer-events:none;animation:${P}-restore 1.8s ease both}
@keyframes ${P}-restore{0%{opacity:1}15%,83%{opacity:0}100%{opacity:1}}
.${P}-warning{position:absolute;inset:auto 0 0;height:52px;display:grid;place-items:center;color:var(--${P}-ink);font-size:13px;pointer-events:none;animation:${P}-notice 1.8s ease both}
.${P}-warning span{background:linear-gradient(90deg,currentColor 42%,var(--${P}-sweep,#52238a) 50%,currentColor 58%);background-size:300% 100%;background-clip:text;-webkit-text-fill-color:transparent;animation:${P}-sweep 1.1s linear .2s both}
@keyframes ${P}-sweep{from{background-position:100% 0}to{background-position:0 0}}
@keyframes ${P}-notice{0%,10%{opacity:0;transform:translateY(3px)}23%,77%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-2px)}}
.${P}-heading{font-weight:600}
.${P}-heading span{animation:${P}-label .32s cubic-bezier(.16,.95,.28,1.38)}
@keyframes ${P}-label{from{opacity:.27;transform:translateY(5px) scale(.91)}to{opacity:1;transform:none}}
.${P}-fast.active svg{animation:${P}-pop .42s ease-out}
@keyframes ${P}-pop{0%{scale:.78}38%{scale:1.22}67%{scale:.94}100%{scale:1}}
.${P}-modelLink .${P}-modelName{display:flex;justify-content:center;gap:3px}
.${P}-modelName .${P}-nameText{min-width:0;overflow:hidden;text-overflow:ellipsis}
.${P}-modelLink svg{width:10px;height:10px}
.${P}-status{position:absolute;left:10px;right:10px;top:6px;max-height:48px;overflow:auto;text-align:center;color:var(--dsw-alias-state-error-primary,#bd3030);background:var(--dsw-alias-bg-layer-2,#fff);font-size:12px;padding:6px;border-radius:9px}
.${P}-root button{transition:background-color .16s,color .18s,transform .2s}
.${P}-root button:active:not(:disabled){transform:scale(.96)}
.${P}-root button:focus-visible{outline:2px solid var(--dsw-focus-ring-color,#3989e9);outline-offset:1px}
.${P}-tool svg,.${P}-rowChev,.${P}-modelLink svg,.${P}-infinity svg{transition:transform .36s cubic-bezier(.16,1.2,.32,1.56)}
.${P}-tool:hover svg{transform:scale(1.15)}
.${P}-fast:hover svg{transform:rotate(10deg) scale(1.19)}
.${P}-reset:hover svg{transform:rotate(-40deg)}
.${P}-modelLink:hover svg,.${P}-row:hover .${P}-rowChev{transform:translateX(2px)}
.${P}-root .${P}-tool{color:var(--dsw-alias-label-caption,#888)}
.${P}-root .${P}-fast.active{color:var(--${P}-ink)}
.${P}-trigger[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover,#8881)}
.${P}-popover.has-goal .${P}-rail,.${P}-popover.has-goal .${P}-noeffort{right:50px}
.${P}-root .${P}-infinity{position:absolute;right:12px;bottom:11px;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:var(--dsw-alias-bg-layer-2,#fff);border:1px solid var(--dsw-alias-border-l1,#0002);color:var(--dsw-alias-label-secondary,#777);padding:0;z-index:4;transition:color .2s,transform .34s cubic-bezier(.2,1.24,.3,1.6),box-shadow .24s}
.${P}-infinity svg{display:block;width:20px;height:20px;overflow:visible}
.${P}-root .${P}-infinity:hover{color:var(--${P}-goalInk,#5b348a);box-shadow:0 2px 9px #624a8c24;transform:scale(1.06)}
.${P}-infinity:hover svg{transform:scale(1.13)}
.${P}-root .${P}-infinity[aria-pressed=true]{color:#533581;background:#fff;box-shadow:0 1px 5px #30104a24}
.${P}-root .${P}-infinity{touch-action:none}
.${P}-root .${P}-infinity.armed{color:#533581}
.${P}-infinity.armed path{animation:${P}-trace .32s ease-out}
@keyframes ${P}-trace{from{stroke-dasharray:0 100}to{stroke-dasharray:60 100}}
/* One outline replaces both surfaces. Keep the real button above it for input. */
.${P}-join{position:absolute;right:-38px;top:-2px;width:30px;height:30px;overflow:visible;pointer-events:none;z-index:3;fill:var(--${P}-knob,#fff);stroke:#0002;stroke-width:.65;filter:drop-shadow(0 1px 2px #0001)}
.${P}-rail.joined .${P}-knob{opacity:0}
.${P}-root .${P}-rail.joined + .${P}-infinity{background:transparent;border-color:transparent;box-shadow:none;transform:none}
.${P}-rail.joined + .${P}-infinity svg{transform:none}
.${P}-popover.persistent:not(.docking) .${P}-knob{opacity:0;transition:left var(--${P}-snap),opacity 0s .23s}
.${P}-popover.persistent .${P}-rail.joined .${P}-knob{transition-delay:0s}
.${P}-popover.persistent:not(.docking) .${P}-infinity{color:#533581}
.${P}-popover.persistent:not(.docking) .${P}-rail{--${P}-snap:.23s cubic-bezier(.23,.85,.35,1)}
.${P}-popover.persistent .${P}-fill{width:calc(100% + 23px)}
.${P}-persistentBar{position:absolute;left:12px;right:27px;bottom:13px;height:26px;background:linear-gradient(100deg,#2d1356,#735397 52%,#311654);border-radius:13px}
.${P}-popover.persistent .${P}-knob{left:calc(100% + 8px)}
/* DRAG ARRIVAL ON THE DOCK: while the pointer carries the knob across the gap
   onto the ∞ puck, the knob and fill must keep following the pointer — driven
   by the same --pos geometry as every track stop — instead of jumping to the
   committed position above. Only the release hands them back to those rules
   (the knob's left transition then snaps it onto the puck centre). */
.${P}-popover.persistent.docking .${P}-fill{width:calc((100% - 30px)*var(--${P}-pos,0) + 15px)}
.${P}-popover.persistent.docking .${P}-knob{left:calc((100% - 30px)*var(--${P}-pos,0))}
.${P}-popover.persistent .${P}-dot{opacity:0}
.${P}-popover .${P}-rail:hover .${P}-dot.hovered{opacity:1;transform:scale(2);background:var(--${P}-ink);box-shadow:0 0 0 1px #fff9}
.${P}-rail.over-knob:not(.dragging) .${P}-knob{transform:scale(1.09)}
.${P}-root .${P}-rail,.${P}-root .${P}-noeffort{top:auto;bottom:13px}

/* ---------- rail (the measured slider) ----------
   The track itself is tinted toward the current level's fill, so the rail
   reads as "this level" even where it is not yet filled. The fill and track
   colours are stamped per level by the component, over the theme's own rail
   base (measured #e8e7e8 in light, the inset #232324 groove in dark). */
.${P}-rail{position:absolute;left:12px;right:12px;top:65px;height:26px;border-radius:16px;background:var(--${P}-track,#e8e7e8);touch-action:none;cursor:pointer;transition:background .25s ease}
/* GRAB AREA — the visible knob is 30px tall while the track is only 26px, so
   the knob's 2px overhang used to be a dead zone: pointer-events:none on the
   puck meant a press there hit the PANE, no pointerdown reached the rail and the
   drag never started. That is worst at the far-right stop, where the knob is the
   only target left on the track ("按住无法滑动"). Fixed STRUCTURALLY, by
   widening the track's own hit box: this transparent pad covers the whole
   overhang (and 4px more on each side). Because it is a box of the rail, hit
   tests land on the rail itself.
   The knob deliberately stays pointer-events:none: the pad already covers
   everything the knob overhangs, and keeping the puck transparent to input
   means the event TARGET never changes while the value slides under the
   cursor — one stable target for the whole gesture, which is exactly what
   keeps a drag from being interrupted part-way. */
.${P}-rail::before{content:"";position:absolute;inset:-6px -3px;border-radius:20px}
.${P}-rail:focus-visible{outline:2px solid var(--dsw-focus-ring-color,#3989e9);outline-offset:2px}
/* Both edges follow the same damped spring. A real drag bypasses it. */
.${P}-rail{--${P}-snap:.36s linear(0,.09 6%,.34 15%,.71 27%,.92 39%,1.019 55%,1.012 68%,.998 85%,1)}
.${P}-fill{position:absolute;inset:0 auto 0 0;width:calc((100% - 30px)*var(--${P}-pos,0) + 15px);border-radius:13px 0 0 13px;overflow:hidden;pointer-events:none;background:var(--${P}-fill,#3a83f7);transition:width var(--${P}-snap),background-color .24s}
.${P}-fill::before,.${P}-fill::after,.${P}-sky{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.${P}-fill::before,.${P}-fill::after{content:"";opacity:0;transition:opacity .3s ease}
.${P}-fill::before{background:var(--${P}-peakGradient,linear-gradient(90deg,#3b83f6,#3b82f6 10%,#4c75f4 30%,#8d80fc 50%,#a779fe 65%,#9166fe 80%,#7448ee));transform:translateX(18%) scaleX(1.4);transition:opacity .26s,transform .95s cubic-bezier(.18,.62,.22,1)}
.${P}-popover.peak .${P}-fill::before{opacity:1;transform:none}
.${P}-fill::after{background:linear-gradient(100deg,#2d1356,#735397 52%,#311654)}
.${P}-popover.persistent:not(.docking) .${P}-fill::after{opacity:1;transition-duration:.16s}
.${P}-popover.docking .${P}-fill::before{opacity:1;transform:translateX(-12%) scaleX(1.3)}
.${P}-popover.docking .${P}-fill::after{background:linear-gradient(95deg,#a4bbff,transparent 64%,#39127680);opacity:.64}
.${P}-sky{z-index:1;display:block}
.${P}-dot{position:absolute;top:11px;left:calc((100% - 30px)*var(--${P}-tick,0) + 15px);width:4px;height:4px;margin-left:-2px;border-radius:50%;background:var(--${P}-dot,#b6b6b8);pointer-events:none;transition:background .18s ease,opacity .18s ease,transform .21s cubic-bezier(.2,.85,.3,1.5)}
/* a passed tick sits ON the fill, so it takes the knob's own colour: that is
   the one surface guaranteed to read against every level's fill in both
   themes (the light knob is white, the dark knob is #f9fafb). */
.${P}-dot.passed{background:var(--${P}-dotPassed,rgba(255,255,255,.55))}
.${P}-dot.hovered{transform:scale(1.75)}
.${P}-popover.peak .${P}-dot{opacity:0}

/* ---------- arrival bloom ----------
   Reaching the far-right stop fires a ONE-SHOT burst of motes out of the knob,
   the way the original app does at Ultra. Measured from the recording
   (523px capture / 1.468 = CSS px): six violet motes leave the knob edge at
   r≈19px, sit at r≈33px one frame later, r≈44px the frame after, and are gone
   by the third — so the whole flourish lives ~0.5s and never loops.
   Two shape facts are taken from the measurement, not invented:
     • every mote fanned LEFTWARD (angles ±100°..±175°). That is what fits —
       the knob parks against the card's right edge, so a full circle would be
       half-clipped — and it is why the burst reads as coming OUT of the track;
     • the motes travel further horizontally (rx≈44px) than vertically
       (ry≈22px), matching the measured ellipse.
   Per-mote offsets and lifetimes are stamped inline from buildBloom, so the
   burst is deterministic and a re-render never reshuffles a burst in flight. */
.${P}-bloom{position:absolute;left:calc(100% - 15px);top:13px;width:0;height:0;pointer-events:none;z-index:3}
.${P}-bp{position:absolute;left:0;top:0;width:var(--sz,4px);height:var(--sz,4px);margin-top:calc(var(--sz,4px) * -0.5);margin-left:calc(var(--sz,4px) * -0.5);border-radius:50%;background:var(--${P}-mote,#c9a9fb);box-shadow:0 0 6px var(--${P}-mote,#c9a9fb);opacity:0;animation:${P}-burst var(--bd,.62s) cubic-bezier(.15,.72,.25,1) var(--bdel,0s) 1 both}
@keyframes ${P}-burst{
  0%{opacity:0;transform:translate(var(--x0,0px),var(--y0,0px)) scale(.4)}
  18%{opacity:var(--bmax,.95)}
  100%{opacity:0;transform:translate(var(--x1,0px),var(--y1,0px)) scale(.5)}
}
/* one soft ring rides out with the motes: it is what makes the burst read as a
   bloom rather than as scattered dots */
.${P}-halo{position:absolute;left:0;top:0;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;background:radial-gradient(circle,var(--${P}-mote,#c9a9fb) 0%,transparent 66%);opacity:0;animation:${P}-haloRing .5s ease-out 1 both}
@keyframes ${P}-haloRing{0%{opacity:.55;transform:scale(.24)}100%{opacity:0;transform:scale(1.55)}}
.${P}-knob{position:absolute;left:calc((100% - 30px)*var(--${P}-pos,0));top:-2px;width:30px;height:30px;border-radius:50%;background:var(--${P}-knob,var(--dsw-alias-bg-layer-2,#f8f8f8));box-shadow:var(--dsw-elevation-panel,0 1px 4px #0001),0 1px 3px var(--${P}-knobShadow,rgba(0,0,0,.10));border:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.07));pointer-events:none;z-index:2;transform:scale(1);transform-origin:50% 50%;transition:left var(--${P}-snap),transform .4s linear(0,.45 10%,.93 23%,1.21 39%,1.06 56%,.97 74%,1)}
/* PRESS / RELEASE DEFORMATION.
   Holding the knob swells it; letting go springs it back through the overshoot
   curve above. Scale ONLY — no halo ring, no shadow bloom — so the press reads
   as the knob being picked up rather than as a glow lighting up. The transform
   origin is the knob's own centre, so the silhouette grows symmetrically about
   the value it points at and its layout box — the thing the finger-drag maths
   reads — never moves. */
.${P}-rail.dragging .${P}-knob{transform:scale(1.16)}
/* while dragging, the knob must track the pointer with NO left transition and
   NO snapping — snapping happens on release. The transform transition stays so
   the press itself still deforms smoothly. */
.${P}-rail.moving .${P}-knob{transition:transform .14s cubic-bezier(.2,.9,.3,1.2)}
.${P}-rail.moving .${P}-fill{transition:none}
.${P}-rail.dragging{cursor:grabbing}
.${P}-noeffort{position:absolute;top:65px;left:12px;right:12px;text-align:center;font-size:12px;line-height:26px;color:var(--dsw-alias-label-secondary)}
@media (prefers-reduced-motion:reduce){
  .${P}-root *,.${P}-root *::before,.${P}-root *::after{animation:none!important;transition:none!important}
  /* the arrival burst is pure decoration; collapse it instead of slowing it,
     because a slow radial burst reads as a rendering glitch */
  .${P}-bp{animation-duration:.01s;animation-delay:0s}
  .${P}-halo{animation-duration:.01s}
  /* the press keeps a smaller, transition-free swell: motion without movement */
  .${P}-rail.dragging .${P}-knob{transform:scale(1.06);transition:none}
}

/* ---------- model pane: two-level drill-down ----------
   Page 1 lists providers (each with the currently selected model name on the
   right + a chevron); clicking one slides page 2 in — that provider's models
   with a search box and a back button. This replaces the earlier
   collapsible-group list, which had a contradictory open/closed state model.
   Geometry follows the reference implementation (panel 272 wide, provider row
   41, model row 39, list max-height 252). */
/* Issue 2 fix: the pane is anchored with bottom:0 but no top, so its height is
   content-driven. That made the models pane's height:100% resolve to auto, the
   whole flex chain lost its definite height, and a long provider list simply
   overflowed the popover and got clipped with nothing to scroll. Pinning top:0
   gives the pane a definite height so min-height:0 on the descendants can
   actually hand the leftover space to the row list. */
.${P}-models{top:0;height:100%;padding:10px;overflow:hidden;display:flex;flex-direction:column}
.${P}-viewport{position:relative;overflow:hidden;transition:height .3s cubic-bezier(.32,.72,.28,1);flex:1 1 auto;min-height:0}
/* Each page is a full-height flex column so its inner list can scroll.
   Without this the page is content-sized and the LAST row gets clipped by the
   viewport's overflow:hidden with no way to scroll to it (issue 2). */
.${P}-page{position:absolute;top:0;left:0;width:100%;height:100%;display:flex;flex-direction:column;overflow:hidden;transition:transform .3s cubic-bezier(.32,.72,.28,1)}
.${P}-page.slot1{transform:translateX(0)}
.${P}-page.slot2{transform:translateX(100%);overflow-y:auto;overscroll-behavior:contain}
.${P}-page.slot2 .${P}-list{min-height:43px}
.${P}-viewport.view2 .${P}-page.slot1{transform:translateX(-100%)}
.${P}-viewport.view2 .${P}-page.slot2{transform:translateX(0)}
.${P}-sec{flex:none;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#9aa0ab);padding:4px 8px 8px}
/* page 1's provider list needs its OWN scroller: the reference learned that a
   clipped provider row is unreachable because page 1 has no scroll container. */
.${P}-rows{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 2px 4px}
.${P}-row{width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;background:transparent;border:0;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:1.5;padding:10px;border-radius:10px;cursor:pointer;text-align:left;user-select:none}
.${P}-row:hover,.${P}-row:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:none}
/* Issue 1: a small blue dot marks the provider that holds the CURRENT model,
   so the active group is visible without opening every provider. It is the
   second item (after the name), so it sits at the right end of the row. */
.${P}-rowDot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--${P}-accent,#3a83f7);box-shadow:0 0 0 3px var(--${P}-accentHalo,rgba(58,131,247,.16))}
/* The provider row is name + dot + chevron: the name absorbs the free space,
   which pushes the dot and the chevron to the right edge. */
.${P}-rowName{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${P}-rowChev{width:11px;height:11px;flex:none;color:var(--dsw-alias-label-tertiary,#9aa0ab)}
.${P}-head{flex:none;display:flex;align-items:center;gap:6px;padding:2px 4px 8px}
.${P}-back{width:26px;height:26px;flex:none;display:grid;place-items:center;background:transparent;border:0;border-radius:8px;color:var(--dsw-alias-label-tertiary,#9aa0ab);cursor:pointer}
.${P}-back:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.${P}-back svg{width:12px;height:12px}
.${P}-title{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${P}-search{flex:none;display:flex;align-items:center;gap:8px;margin:0 4px 6px;padding:7px 10px;background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-interactive-bg-hover));border-radius:10px}
.${P}-search svg{width:13px;height:13px;flex:none;color:var(--dsw-alias-label-caption,#7c8290)}
.${P}-search input{flex:1 1 auto;min-width:0;background:transparent;border:0;outline:0;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.${P}-list{flex:1 1 auto;min-height:0;overflow-y:auto;max-height:252px;overscroll-behavior:contain;padding:0 2px 4px}
.${P}-model{width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;background:transparent;border:0;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:1.5;padding:9px 10px;border-radius:9px;cursor:pointer;text-align:left;user-select:none}
.${P}-model:hover,.${P}-model:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:none}
.${P}-modelName{display:flex;align-items:center;gap:6px;min-width:0}
.${P}-modelName>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${P}-model.na .${P}-modelName>span:first-child{color:var(--dsw-alias-label-tertiary,#9aa0ab)}
.${P}-cnt{flex:none;font-size:10.5px;color:var(--dsw-alias-label-caption,#7c8290);background:var(--dsw-alias-interactive-bg-hover);border-radius:6px;padding:1px 6px}
.${P}-model.na .${P}-cnt{color:var(--dsw-alias-state-warn-label,#6b5b4a)}
.${P}-ck{width:15px;height:15px;flex:none;color:var(--dsw-alias-label-primary);opacity:0}
.${P}-model.sel .${P}-ck{opacity:1}
.${P}-empty{color:var(--dsw-alias-label-tertiary,#9aa0ab);font-size:13px;padding:14px 10px;text-align:center}
.${P}-failure{border-radius:8px;background:var(--dsw-alias-interactive-bg-hover-danger,rgba(229,72,77,.12));color:var(--dsw-alias-state-error-primary,#e5484d);font-size:12px;line-height:1.6;padding:4px 8px;margin:0 2px 3px;word-break:break-word}
.${P}-sr{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

/* ---------- dark theme ----------
   DSH toggles data-ds-dark-theme on <body>; only the static chrome below
   needs a palette swap, because the fills, inks and track are stamped per
   level in JS from the EFFORT_*_DARK tables. Surfaces, borders and labels
   already come from --dsw-alias-* tokens, which flip on their own.
   Values follow the shipped dark tokens:
     label-primary #f9fafb | business #7aaaff | bg-layer-1 #232324 */
body[data-ds-dark-theme] .${P}-root{
  /* the knob becomes a bright puck: the token it inherits in dark (#2c2c2e)
     would be near-identical to the #232324 track and would vanish */
  --${P}-goalInk:#d3b4ff;
  --${P}-sweep:#f3e6ff;
  --${P}-knob:#f9fafb;
  --${P}-knobShadow:rgba(0,0,0,.45);
  /* a passed tick matches the knob, so it reads on every dark fill */
  --${P}-dotPassed:#f9fafb;
  /* accents lift to the shipped dark business/peak hues */
  --${P}-accent:#7aaaff;
  --${P}-accentPeak:#c39bff;
  --${P}-accentHalo:rgba(122,170,255,.20);
  /* the Ultra gradient keeps its hue arc but every stop clears the track */
  --${P}-peakGradient:linear-gradient(90deg,#3e89ff 0%,#438bff 10%,#518dff 20%,#668bff 30%,#7c8aff 40%,#9386ff 50%,#a084ff 55%,#a785ff 60%,#b085ff 65%,#b087ff 70%,#af8bff 75%,#ae8fff 80%,#ae91ff 85%,#af95ff 93%,#b296fe 100%);
  /* Ultra's elevation stroke reads at dark contrast */
  --dsw-elevation-stroke-color:rgba(176,133,255,.45);
}
`;

    /* ------------------------------------------------------------------ *
     * Icons (hand-drawn paths; no third-party assets)
     * ------------------------------------------------------------------ */
    const ICON = {
      infinity: 'M12 12C9 8.4 7.7 6.7 5.4 6.7a5.3 5.3 0 0 0 0 10.6C10.1 17.3 13.9 6.7 18.6 6.7a5.3 5.3 0 0 1 0 10.6C16.3 17.3 15 15.6 12 12Z',
      chevron: 'm9 18 6-6-6-6',
      down: 'm6 9 6 6 6-6',
      check: 'm20 6-11 11-5-5',
      reset: 'M3 11a9 9 0 1 1 2.6 7M3 4v7h7',
      close: 'M6 6l12 12M18 6L6 18',
      search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
      model: 'M12 3 3 8l9 5 9-5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5',
      bolt: 'M14.4 2Q16 .2 15.8 2.5L15.1 8.5H20.5Q22 8.5 21 9.8L10.7 21.7Q9 23.4 9.2 21.2L10 14.2H4.2Q2.6 14.2 3.6 12.9L14.4 2Z'
    };
    function icon(name, cls) {
      return h('svg', {
        className: cls || `${P}-icon`, viewBox: name === 'infinity' ? '-2 -2 28 28' : '0 0 24 24', 'aria-hidden': true,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.7,
        strokeLinecap: 'round', strokeLinejoin: 'round'
      }, h('path', { d: ICON[name] || ICON.chevron }));
    }

    /* ------------------------------------------------------------------ *
     * Sparkle dust — deterministic (no Math.random), so re-renders never
     * reshuffle. Phase uses a low-discrepancy sequence; height is a separate
     * hash so dots never queue into a diagonal.
     * ------------------------------------------------------------------ */
    const PHI = 0.6180339887498949;
    function hash01(n) {
      const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    }
    // Advance phases instead of restarting animations when Fast changes.
    // Time is in seconds, distances in layout pixels. The recording is ~1.4x.
    const TAU = 2 * Math.PI;
    const GOAL_TURN_SECONDS = 18;
    const clamp01 = x => Math.min(1, Math.max(0, x));
    const stars = Array.from({ length: 28 }, (_, i) => ({
      phase: TAU * ((i * PHI) % 1),
      lane: hash01(13 * i + 5),
      jitter: hash01(9 * i + 4) - .5,
      size: .55 + .88 * hash01(7 * i + 3),
      light: .42 + .4 * hash01(3 * i + 10)
    }));

    function advanceSky(s, dt, fast, peak, goal) {
      const ease = 1 - Math.exp(-dt * 12);
      s.fast += (Number(fast) - s.fast) * ease;
      s.peak += (Number(peak) - s.peak) * ease;
      s.goal += (Number(goal) - s.goal) * ease;
      s.time += dt;
      s.wind += dt * 107 * s.fast;
      const goalRate = TAU / GOAL_TURN_SECONDS * (1 + .5 * s.fast);
      if (goal) s.orbit += dt * goalRate;
      // Let the glow follow the slower trail without changing Ultra's speed.
      s.wash += dt * ((.78 + .39 * s.fast) * (1 - s.goal) + goalRate * s.goal);
    }

    function paintSky(ctx, width, s) {
      // The rightmost 15px sit behind the knob. Only draw over visible ink.
      const span = width - 15;
      if (span < 45) return;
      const special = Math.max(s.goal, s.peak);
      const fade = clamp01((span - 45) / 28);
      const dot = (x, y, star, alpha) => {
        if (alpha < .015) return;
        const pulse = .82 + .18 * Math.sin(2.6 * s.time + star.phase);
        ctx.globalAlpha = alpha * star.light * pulse;
        ctx.beginPath();
        ctx.arc(x, y, star.size * (.8 + .25 * pulse), 0, TAU);
        ctx.fill();
      };

      // A broad, slowly travelling patch of light under the stars.
      if (special > .005) {
        const x = span * (.5 + .42 * Math.sin(s.wash * 1.32));
        const wash = ctx.createRadialGradient(x, 13, 0, x, 13, span * .58);
        wash.addColorStop(0, '#eccbff');
        wash.addColorStop(1, '#a38cff00');
        ctx.fillStyle = wash;
        ctx.globalAlpha = .21 * special * fade;
        ctx.fillRect(0, 0, width, 26);
      }
      ctx.fillStyle = '#fff';

      // Ordinary Fast levels reveal a progressively longer portion of a
      // fixed-spacing stream. Never pack the whole stream into a short fill.
      const opacity = fade * Math.max(s.peak, s.fast) * (1 - s.goal);
      if (opacity > .005) {
        const spacing = 13;
        // Complete groups of three keep the sparse lanes evenly spaced at wraparound.
        const streamCount = 24;
        const period = streamCount * spacing;
        for (let i = 0; i < streamCount; i++) {
          const p = stars[i];
          const angle = p.phase + s.time * (1.1 + .65 * p.lane);
          const drift = (1 - s.fast) * 7;
          const offset = spacing * (i + .5 + .42 * p.jitter) + drift * Math.cos(angle) - s.wind;
          const x = ((offset % period) + period) % period;
          if (x >= span) continue;
          const y = 13 + (p.lane - .5) * (7 + 11 * s.fast) + drift * Math.sin(angle);
          const edge = clamp01(Math.min(x, span - x) / 8);
          // Thin the stream further below Medium and fade individual stars in.
          const density = clamp01((span - 45) / 125 + .4 * s.peak);
          dot(x, y, p, opacity * edge * clamp01((density - (i % 3) / 3) * 3));
        }
      }

      // Persistent is a travelling arc, with roughly one third of the ellipse
      // empty. Keep the gap attached to the moving ends, even at the seam.
      if (s.goal > .005) {
        const count = Math.min(22, span / 9.6);
        const gap = TAU * (.32 + .045 * Math.cos(s.orbit));
        const gapCentre = s.orbit - 1.15;
        for (let i = 0; i < count; i++) {
          const p = stars[i];
          const u = p.phase / TAU;
          const angle = gapCentre + gap / 2 + u * (TAU - gap);
          const x = span * (.5 + (.39 + .085 * p.lane) * Math.cos(angle));
          const y = 13 + (5.7 + 3.6 * p.lane) * Math.sin(angle) + p.jitter;
          const tail = .36 + .64 * clamp01(u / .18);
          dot(x, y, p, s.goal * fade * tail * clamp01(count - i));
        }
      }
      ctx.globalAlpha = 1;
    }

    // Only compress the visual travel. Release uses the real pointer.
    function stretchDock(raw, end) {
      if (raw <= 1 || end <= 1) return Math.min(raw, end);
      const span = end - 1;
      return 1 + span * .47 * (1 - Math.exp(-(raw - 1) / (1.65 * span)));
    }

    // Two circular arcs joined by mirrored cubic curves tangent to both.
    // The waist opens as the centres converge, leaving one circle at rest.
    function dockOutline(distance, radius, puck) {
      const d = Math.max(0, distance);
      const t = Math.min(1, d / 38);
      const sin = .82 * t ** 2;
      const cos = Math.sqrt(1 - sin * sin);
      const a = -d + radius * sin, b = -puck * sin;
      const y = radius * cos, z = puck * cos;
      const handle = (b - a) * .46;
      const bend = handle * sin / cos;
      const u = a + handle, v = b - handle;
      return [
        'M', a, -y, 'C', u, bend-y, v, bend-z, b, -z,
        'A', puck, puck, 0, 1, 1, b, z,
        'C', v, z-bend, u, y-bend, a, y,
        'A', radius, radius, 0, 1, 1, a, -y, 'Z'
      ].join(' ');
    }

    function RailSky({ open, fast, peak, goal }) {
      const canvas = useRef(null);
      const motion = useRef({ time: 0, wind: 0, orbit: 0, wash: 0, fast: 0, peak: 0, goal: 0 });
      useLayoutEffect(() => {
        if (!open) return;
        const surface = canvas.current;
        const ctx = surface.getContext('2d');
        if (!ctx) return;
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
        const s = motion.current;
        let frame, last;
        function draw(now) {
          const dt = last === undefined ? 0 : Math.max(0, Math.min(.05, (now - last) / 1000));
          last = now;
          ctx.resetTransform();
          ctx.clearRect(0, 0, surface.width, surface.height);
          if (reduced.matches) return;
          advanceSky(s, dt, fast, peak, goal);
          if (!fast && !peak && !goal && Math.max(s.fast, s.peak, s.goal) < .005) return;
          const width = surface.offsetWidth;
          if (width > 0) {
            ctx.setTransform(surface.width / width, 0, 0, surface.height / 26, 0, 0);
            paintSky(ctx, width, s);
          }
          frame = requestAnimationFrame(draw);
        }
        const restart = () => {
          cancelAnimationFrame(frame);
          last = undefined;
          draw(performance.now());
        };
        reduced.addEventListener('change', restart);
        restart();
        return () => {
          cancelAnimationFrame(frame);
          reduced.removeEventListener('change', restart);
        };
      }, [open, fast, peak, goal]);
      return h('canvas', {
        ref: canvas, className: P + '-sky', width: 768, height: 78, 'aria-hidden': true
      });
    }

    /* ------------------------------------------------------------------ *
     * Arrival bloom — the one-shot burst fired when the knob lands on the
     * far-right stop. Same determinism rules as the dust above: a hash picks
     * every angle, radius, size and lifetime, so a re-render mid-burst cannot
     * reshuffle it and two sessions render the identical flourish.
     *
     * Geometry follows the measurement (see the CSS block): motes start at the
     * knob's edge, die at rx≈44px / ry≈22px, are 3-5px across, and fan
     * leftward-only so the burst stays inside the card at every width.
     * ------------------------------------------------------------------ */
    const BLOOM_COUNT = 9;
    function buildBloom(count) {
      const out = [];
      for (let i = 0; i < count; i++) {
        /* Fan the motes across the LEFT half-plane only (the knob parks against
           the card's right edge, so a full circle would be half-clipped), and
           push them away from the pure-horizontal band: a mote that travels
           straight left is drawn over the vivid fill and disappears, while one
           that climbs or dips lands on the card's pale surface and reads.
           Alternating sides keeps the burst symmetric like the recording. */
        const side = i % 2 === 0 ? 1 : -1;                  // +1 down, -1 up
        const t = hash01(i * 5 + 2);
        const deg = side > 0
          ? 108 + 56 * t                                    // 108..164 down-left
          : 180 + (72 - 56 * t);                            // 196..252 up-left
        const ang = deg * Math.PI / 180;
        const near = 9 + 5 * hash01(i * 11 + 7);            // leaves the knob edge
        const far = 0.72 + 0.55 * hash01(i * 17 + 3);       // share of the reach
        const rx = 34 + 12 * hash01(i * 23 + 13);           // 34..46px across
        const ry = 20 + 9 * hash01(i * 29 + 19);            // 20..29px up/down
        out.push({
          key: i,
          x0: (Math.cos(ang) * near).toFixed(1) + 'px',
          y0: (Math.sin(ang) * near).toFixed(1) + 'px',
          x1: (Math.cos(ang) * rx * far).toFixed(1) + 'px',
          y1: (Math.sin(ang) * ry * far).toFixed(1) + 'px',
          sz: (2.2 + 1.9 * hash01(i * 31 + 5)).toFixed(1) + 'px',
          bmax: (0.70 + 0.30 * hash01(i * 37 + 23)).toFixed(2),
          bd: (0.36 + 0.2 * hash01(i * 41 + 11)).toFixed(2) + 's',
          bdel: (0.11 + 0.05 * hash01(i * 43 + 17)).toFixed(3) + 's'
        });
      }
      return out;
    }

    /* ------------------------------------------------------------------ *
     * Fast toggle — per-conversation persistence.
     *
     * The ⚡ toggle used to live only in component state. The seat is
     * session-scoped, so switching conversations and coming back REMOUNTED the
     * component and the toggle silently fell back to "off" ("选 Fast 后切走再
     * 切回来又变回默认"). It is a per-conversation preference, so it is stored
     * per session and restored on mount.
     *
     * Key shape follows the host's own convention
     * (`dsh.conversation.<sessionId>`, `dsh.sidebar-right.v1`, …):
     *   dsh.codex-effort-selector.fast.v1.<sessionId>
     *
     * Two layers on purpose:
     *   - an in-memory mirror makes a switch inside one app run independent of
     *     storage entirely (and keeps the fix working where storage is blocked);
     *   - localStorage carries it across restarts.
     * This plugin is fail-open, so every storage access is guarded: a failure
     * only costs the restart, never the composer.
     * ------------------------------------------------------------------ */
    const FAST_STORE_PREFIX = 'dsh.codex-effort-selector.fast.v1.';
    const fastMemory = new Map();
    function readFast(sessionId) {
      if (!sessionId) return false;
      if (fastMemory.has(sessionId)) return fastMemory.get(sessionId);
      try {
        if (typeof localStorage === 'undefined') return false;
        return localStorage.getItem(FAST_STORE_PREFIX + sessionId) === '1';
      } catch { return false; }
    }
    function writeFast(sessionId, on) {
      if (!sessionId) return;
      fastMemory.set(sessionId, on);
      try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(FAST_STORE_PREFIX + sessionId, on ? '1' : '0');
      } catch { /* storage disabled — the in-memory mirror still holds it */ }
    }

    /* ================================================================== *
     * Selector component
     * ================================================================== */
    /* The `renderSlot` prop is deliberately NOT used here.
     *
     * `renderSlot('conversation.input.model.label', …)` is only legal for an
     * entry that DECLARES that child slot, and that child belongs to the
     * shipped `@deepseek-ai/dsh-client-ui-model-selection` entry. Declaring it
     * here as well is what killed the official registration and made the model
     * selector disappear from the composer when this plugin was switched off
     * (incident 20). The renderer only builds a `renderSlot` binding for an
     * entry that declares children, so with no `children` in our registration
     * the prop is simply absent — which is exactly what we want. */
    const noGoal = { subscribe: () => () => {}, getSnapshot: () => 'unavailable' };
    /* Fallback for hosts without the Agent Teams service: ⚡ keeps its old
     * per-conversation visual behaviour and never throws. */
    const noTeam = {
      available: false,
      subscribe: () => () => {},
      getSnapshot: () => false,
      set: () => Promise.resolve()
    };

    /* Agent Teams — the REAL host switch, wired to ⚡.
     *
     * DSH 0.3.x ships `ctx.agentTeams` and projects the saved selection as
     * `agentTeam.enabled` on the Session. The shipped UI for it lives INSIDE
     * the model menu (`conversation.input.model.options` → an `agent-team`
     * pane), and this plugin shadows that whole menu at priority -1 — so while
     * this plugin holds the seat, the capability has no other entry at all.
     *
     * Everything here is optional on purpose: a host without the service or
     * the projection yields `noTeam`, and ⚡ degrades to the old purely-visual
     * toggle instead of taking the seat down. */
    function teamControl(ctx, sessionId) {
      try { return bindTeam(ctx, sessionId); }
      catch { return noTeam; }
    }
    function bindTeam(ctx, sessionId) {
      const binding = ctx.sessions.binding?.(sessionId);
      const remote = ctx.get ? ctx.get('remote.agentTeams') : undefined;
      let projection;
      try { projection = binding?.session?.projections?.faceOf?.('agentTeam'); } catch { projection = undefined; }
      if (!binding || typeof remote?.setEnabled !== 'function' || typeof projection?.getSnapshot !== 'function' || typeof projection.subscribe !== 'function') return noTeam;
      return {
        available: true,
        subscribe(notify) {
          try { return projection.subscribe(notify); }
          catch { return () => {}; }
        },
        getSnapshot() {
          try { return projection.getSnapshot()?.enabled === true; }
          catch { return false; }
        },
        set: (enabled, signal) => Promise.resolve(remote.setEnabled(sessionId, enabled, signal))
          .then(result => {
            if (result && result.ok === false) throw new Error(result.error?.message || 'Agent Teams change failed');
          })
      };
    }

    // Use the same command chip and revision-checked goal operations as DSH.
    // Do not submit the draft, flatten references or send "persistent" as an effort.
    function goalControl(ctx, sessionId) {
      const binding = ctx.sessions.binding?.(sessionId);
      if (!binding || !ctx.get) return noGoal;
      const actx = binding.ctx;
      const input = ctx.get('conversation')?.input?.for(actx);
      const triggers = ctx.get('inputTriggers')?.sessionOf(actx);
      const goals = ctx.get('remote.goals');
      const projection = binding.session.projections.faceOf('goal');
      if (!input?.state || !triggers?.resolveClaim || !projection || !goals?.get || !ctx.remote?.$on) return noGoal;
      if ([input.state, projection].some(store => typeof store.getSnapshot !== 'function' || typeof store.subscribe !== 'function')) return noGoal;

      const current = () => projection.getSnapshot()?.goal;
      const isDraft = () => input.state.getSnapshot().claim?.name === 'goal';
      let live, epoch = 0;
      function getSnapshot() {
        const goal = current();
        if (goal?.phase === 'active') {
          if (live?.id !== goal.id || live.revision !== goal.revision) return 'checking';
          return live.activation === 'armed' ? 'active' : 'paused';
        }
        if (goal && goal.phase !== 'complete') return 'paused';
        return isDraft() ? 'draft' : 'off';
      }
      function subscribe(notify) {
        // Process-local activation can change without changing the goal phase.
        const refresh = () => {
          const read = ++epoch;
          if (current()?.phase === 'active') {
            goals.get(sessionId).then(result => {
              if (read !== epoch || !result.ok) return;
              live = result.value;
              notify();
            }).catch(() => {}); // No mutations while activation is unknown.
          }
          notify();
        };
        const disposers = [
          input.state.subscribe(notify), projection.subscribe(refresh),
          ctx.remote.$on('goal/activation-changed', event => {
            if (event.sessionId !== sessionId) return;
            epoch++;
            live = event.goal;
            notify();
          }),
          ctx.on('connection/reset', () => { live = undefined; refresh(); })
        ];
        refresh();
        return () => { epoch++; disposers.forEach(dispose => dispose?.()); };
      }
      async function change(mode, signal) {
        const valid = () => !signal.aborted && ctx.sessions.binding(sessionId) === binding && getSnapshot() === mode;
        if (!valid()) return false;
        if (mode === 'active' || mode === 'paused') {
          const { id, revision } = current();
          const result = await goals[mode === 'active' ? 'pause' : 'resume'](sessionId, { id, revision });
          if (!result.ok) throw new Error(result.error?.message || 'Goal change failed');
          return true;
        }
        const { draft, draftRev, phase, claim } = input.state.getSnapshot();
        if (mode === 'draft' && phase === 'claimed') {
          // In DSH's detect coordinates the chip is one atomic character.
          const end = draft.startsWith(claim.token) ? 1 + claim.token.length - claim.token.trimEnd().length : 1;
          return actx.bail(actx, 'slash/input-consume-token', {
            guard: { kind: 'span', span: { start: 0, end, draftRev } }
          }) === true;
        }
        if (mode !== 'off' || phase !== 'plain' || /^\s*\//.test(draft)) return false;
        const command = await triggers.resolveClaim('/goal', signal);
        return valid() && command?.name === 'goal' && input.beginCommand(command, { start: 0, end: 0, draftRev });
      }
      return { subscribe, getSnapshot, change };
    }

    function Selector({ directory, load, select, available, locked, t, sessionId, goal = noGoal, team = noTeam }) {
      const state = useSyncExternalStore(
        fn => directory.subscribe(fn),
        () => directory.getSnapshot()
      );

      const [open, setOpen] = useState(false);
      const [present, setPresent] = useState(false);
      const [pane, setPane] = useState('effort');
      /* LOCAL PATCH: ⚡ now drives the REAL Agent Teams selection.
       *
       * `teamOn` is the host projection (`agentTeam.enabled`), so the button can
       * never show a state the host does not actually have. When the host has no
       * Team service the old per-conversation visual flag is used instead. */
      const teamOn = useSyncExternalStore(team.subscribe, team.getSnapshot);
      const [fastLocal, setFastState] = useState(() => readFast(sessionId));
      const fast = team.available ? teamOn : fastLocal;
      const goalMode = useSyncExternalStore(goal.subscribe, goal.getSnapshot);
      const [goalBusy, setGoalBusy] = useState(false);
      const goalRequest = useRef(null);
      const persistent = goalMode === 'draft' || goalMode === 'active';
      const goalEnabled = goalMode !== 'unavailable';
      const [preview, setPreview] = useState(null);
      const [hovered, setHovered] = useState(-1);
      const [moving, setMoving] = useState(false);
      const [dragging, setDragging] = useState(false);
      /* The ∞ dock: TRUE while the knob is parked on the puck that sits to the
       * right of the track. It previews the Persistent tier during a drag and
       * commits it on release, so that tier becomes reachable by the same
       * gesture every effort stop accepts instead of being click-only. */
      const [dock, setDock] = useState(false);
      const [message, setMessage] = useState(false);
      const [error, setError] = useState('');
      const [busy, setBusy] = useState(false);
      const [teamBusy, setTeamBusy] = useState(false);
      const [query, setQuery] = useState('');
      const [highlight, setHighlight] = useState(0);
      /* tooltip visibility is state now, not `:hover` CSS: the tooltip has to
       * live OUTSIDE the popover to escape the backdrop-filter containing block,
       * so it is no longer a descendant of the ⚡ button and no descendant
       * selector can reach it (see the CSS block for the full diagnosis). */
      const [tipOn, setTipOn] = useState(false);
      /* Bumped when the knob ARRIVES on the far-right stop. Used as the bloom
       * layer's React key, so each arrival remounts it and the CSS animation
       * replays from zero instead of resuming a finished one. */
      const [bloom, setBloom] = useState(0);
      /* Two-level drill-down (replaces the old collapsible-group list).
       * `view` is 1 (provider list) or 2 (that provider's models). */
      const [view, setView] = useState(1);
      const [subProvider, setSubProvider] = useState(null);

      const rootRef = useRef(null);
      const popupRef = useRef(null);
      const railRef = useRef(null);
      const triggerRef = useRef(null);
      const searchRef = useRef(null);
      const tipRef = useRef(null);
      const fastBtnRef = useRef(null);
      const goalBtnRef = useRef(null);
      const resetBtnRef = useRef(null);
      const previewRef = useRef(null);
      const dragRef = useRef(false);
      /* mirrors `dock` for the pointer/release paths (state is async) */
      const dockRef = useRef(false);
      /* TRUE while the gesture started ON the ∞ puck (a committed Persistent
       * is dragged back out by grabbing the puck: the knob is painted under
       * it, so the puck IS the knob's handle). `dockStartXRef` tells a real
       * drag from a plain click — the click must still toggle the goal. */
      const dockGrabRef = useRef(false);
      const dockMovedRef = useRef(false);
      const dockStartXRef = useRef(0);
      const joinRef = useRef(null);
      const settlingRef = useRef(false);
      /* set when a dock gesture must swallow the trailing synthetic click */
      const suppressDockClickRef = useRef(false);
      /* which pointerId owns the active drag (multi-pointer safety) */
      const pointerRef = useRef(null);
      const busyRef = useRef(false);
      const teamBusyRef = useRef(false);
      const pendingRef = useRef(null);
      const mountedRef = useRef(true);
      const timersRef = useRef([]);
      const latest = useRef({});
      /* The index the popover last showed, so the bloom fires on the ARRIVAL
       * transition only — not on every render that happens to sit at the end. */
      const seenIndexRef = useRef(null);
      /* mirrors `fast` for the writer below, and remembers which session the
       * mounted value belongs to (the seat may be reused across sessions) */
      const fastRef = useRef(fast);
      fastRef.current = fast;
      const fastSessionRef = useRef(sessionId);
      /* Which display stop the user picked for each provider/model. Several of
       * the seven display stops can dispatch to the SAME real effort id, so
       * deriving the stop from the real id alone would snap the knob back to a
       * different stop once the commit settles. Remember the chosen stop while
       * its dispatch still matches the real effort. */
      const stopMemoRef = useRef({});

      /* LOCAL PATCH: ⚡ toggles the HOST's Team selection whenever it exists;
       * only a host without the service falls back to the visual-only flag.
       * Accepts a value or an updater, like the setState it wraps. */
      const setFast = next => {
        const value = typeof next === 'function' ? next(fastRef.current) : next;
        if (value === fastRef.current || teamBusyRef.current) return;
        if (team.available) { void applyTeam(value); return; }
        fastRef.current = value;
        setFastState(value);
        writeFast(sessionId, value);
      };

      function applyTeam(enabled, signal) {
        if (!team.available || teamBusyRef.current) return undefined;
        teamBusyRef.current = true;
        setTeamBusy(true);
        return Promise.resolve().then(() => team.set(enabled, signal))
          .catch(() => {
            if (mountedRef.current) setError(t('failed'));
            return false;
          })
          .finally(() => {
            teamBusyRef.current = false;
            if (mountedRef.current) setTeamBusy(false);
          });
      }

      /* ---------- derive catalog state ---------- */
      const selection = state.pending || state.current;
      const groups = state.groups || [];
      const group = groups.find(g => g.id === selection?.provider);
      const model = group?.models.find(m => m.id === selection?.model);
      const efforts = officialLadder(model?.reasoning?.efforts);
      const realEffort = selection?.reasoningEffort ?? model?.reasoning?.defaultEffort;
      const stopKey = `${selection?.provider ?? ''}|${selection?.model ?? ''}`;
      const rememberedStop = stopMemoRef.current[stopKey];
      const keepRemembered = rememberedStop && efforts.some(e =>
        e.id === rememberedStop && normEffort(e.dispatch) === normEffort(realEffort));
      const savedEffort = efforts.length
        ? (keepRemembered
            ? rememberedStop
            : (stopIdForReal(efforts, realEffort) ?? efforts[Math.floor(efforts.length / 2)].id))
        : realEffort;
      const displayed = preview ?? savedEffort;
      const index = Math.max(0, efforts.findIndex(e => e.id === displayed));
      const fraction = efforts.length > 1 ? index / (efforts.length - 1) : 0;
      /* LOCAL PATCH: 最高档特效应跟「模型自己的最高档」走，而不是只认 id 是
       * max/ultra 的 provider —— 否则只有个别渠道在顶端会亮紫色。 */
      const isLastStop = efforts.length > 1 && index === efforts.length - 1;
      const peak = isPeakId(displayed) || isLastStop;
      const showGoal = persistent && !dragging;
      /* LOCAL PATCH: ∞ is a STOP, not only a button. While the pointer rests
       * on the puck the panel previews Persistent, so dragging onto it reads
       * exactly like clicking it; the committed state takes over on release. */
      const docked = goalEnabled && dock;
      const goalView = showGoal || docked;
      /* Per-theme palette: every fill/ink/track value below is picked for the
       * active theme, so a live theme switch re-colours without a remount. */
      const dark = useDarkTheme();
      const triggerLabel = persistent ? 'Persistent' : effortLabel(efforts.find(e => e.id === savedEffort), t);
      const modelName = model?.name || selection?.model || t('choose');
      const disabled = Boolean(locked || !available);
      const bloomMotes = useMemo(() => buildBloom(BLOOM_COUNT), []);
      const tipShown = Boolean(tipOn && open && pane === 'effort' && !dragging);
      const goalLabel = goalMode === 'active' ? 'Pause goal' : goalMode === 'paused' ? 'Resume goal'
        : goalMode === 'draft' ? 'Remove /goal' : goalMode === 'checking' ? 'Checking goal…' : 'Persistent';

      latest.current = { open: present, fast, peak, pane, efforts, index, savedEffort, view };

      /* Anchor the tooltip above the current button. */
      function positionTip() {
        const tip = tipRef.current;
        const btn = (tipOn === 'goal' ? goalBtnRef : tipOn === 'reset' ? resetBtnRef : fastBtnRef).current;
        if (!tip || !btn) return;
        // Fixed descendants of transformed host containers inherit a local
        // origin. The browser top layer always uses viewport coordinates.
        if (tip.showPopover && !tip.matches(':popover-open')) {
          tip.setAttribute('popover', 'manual');
          try { tip.showPopover(); }
          catch { tip.removeAttribute('popover'); }
        }
        const r = btn.getBoundingClientRect();
        const tw = tip.offsetWidth || 120;
        const th = tip.offsetHeight || 44;
        const root = rootRef.current;
        const scale = root?.getBoundingClientRect().width / root?.offsetWidth || 1;
        const left = Math.max(8, Math.min((r.left + r.width / 2) / scale - tw / 2, window.innerWidth / scale - tw - 8));
        tip.style.left = `${left}px`;
        tip.style.top = `${Math.max(8, r.top / scale - th - 5)}px`;
      }

      /* ---------- effects ---------- */
      useEffect(() => { if (available) load(); }, [available, load]);
      useEffect(() => {
        if (!error) return;
        const timer = setTimeout(() => setError(''), 3200);
        return () => clearTimeout(timer);
      }, [error]);

      /* If the host REUSES this component instance for another session (instead
       * of remounting it), adopt that session's stored Fast preference. On a
       * real remount the useState initializer already did it, and this effect
       * sees no change. */
      useEffect(() => {
        if (fastSessionRef.current === sessionId) return;
        fastSessionRef.current = sessionId;
        const stored = readFast(sessionId);
        /* The host projection owns ⚡ whenever Team is available, so there is
         * nothing to adopt from storage in that case. */
        if (team.available) return;
        fastRef.current = stored;
        setFastState(stored);
      }, [sessionId, team.available]);

      useLayoutEffect(() => {
        if (open) { setPresent(true); return; }
        const timer = setTimeout(() => setPresent(false), 180);
        return () => clearTimeout(timer);
      }, [open]);

      useEffect(() => {
        mountedRef.current = true;
        return () => {
          mountedRef.current = false;
          timersRef.current.forEach(clearTimeout);
        };
      }, []);

      /* The tooltip is measured AFTER it is in the DOM. Positioning it in the
       * hover handler was a second, hidden defect: on the very first hover the
       * layer had never been laid out, so `offsetWidth/offsetHeight` fell back
       * to the placeholder numbers and the card was placed with a guessed size
       * and guessed height. A layout effect always sees real metrics. */
      useLayoutEffect(() => {
        if (!tipShown) return;
        positionTip();
        const tip = tipRef.current;
        const settle = () => positionTip();
        const popup = popupRef.current;
        popup?.addEventListener('transitionend', settle);
        window.addEventListener('resize', settle);
        document.addEventListener('scroll', settle, true);
        return () => {
          window.removeEventListener('resize', settle);
          if (tip?.hidePopover && tip.matches(':popover-open')) tip.hidePopover();
          popup?.removeEventListener('transitionend', settle);
          document.removeEventListener('scroll', settle, true);
        };
      }, [tipShown, tipOn, goalLabel, fast]);

      /* the tooltip must never outlive the state that anchors it */
      useEffect(() => { if (!open) setTipOn(false); }, [open]);
      useEffect(() => { if (pane !== 'effort') setTipOn(false); }, [pane]);

      /* ARRIVAL BLOOM — fires on the transition INTO the far-right stop while
       * the popover is open. A drag, a track click, `End`, or the reset button
       * all funnel through `index`, so every route to the end blooms exactly
       * once. Opening the popover already parked at the end must NOT bloom,
       * which is why the first observed index of each open is only recorded. */
      useEffect(() => {
        if (!open) { seenIndexRef.current = null; setBloom(0); return; }
        if (seenIndexRef.current === null) { seenIndexRef.current = index; return; }
        const arrived = index === efforts.length - 1 && seenIndexRef.current !== index;
        seenIndexRef.current = index;
        if (arrived && !showGoal) setBloom(n => n + 1);
        else if (showGoal || index !== efforts.length - 1) setBloom(0);
      }, [index, open, efforts.length, showGoal]);

      /* THE GESTURE IS OWNED BY THE DOCUMENT, not by the rail.
       *
       * Pointer capture alone is not a reliable owner: it is dropped whenever
       * the capturing element is replaced, the press starts a native drag or a
       * text selection, the pointer leaves the window, or the browser decides to
       * take the gesture away (all of which fire `pointercancel` /
       * `lostpointercapture`). When that happens the rail simply stops hearing
       * `pointermove` and the drag freezes mid-way — reported as "按住拖到一半
       * 就变成无法选中".
       *
       * So while a drag is live we listen on the DOCUMENT in the capture phase.
       * Capture-phase listeners on the document see every pointer event
       * regardless of capture retargeting, so the drag keeps tracking the
       * pointer even if the rail itself never receives the event. The rail's own
       * handler becomes hover-only (the drag branch returns early), so each
       * pointermove is applied exactly once. */
      useEffect(() => {
        if (!dragging) return;
        const owns = e => pointerRef.current === null || e.pointerId === pointerRef.current;
        const move = e => {
          if (!owns(e) || !dragRef.current) return;
          if (dockGrabRef.current && !dockMovedRef.current) {
            if (Math.abs(e.clientX - dockStartXRef.current) <= 3) return;
            dockMovedRef.current = true;
          }
          setMoving(true);
          applyPointer(e.clientX);
        };
        const up = e => { if (owns(e) && dragRef.current) finish(e); };
        const cancel = e => { if (owns(e) && dragRef.current) cancelDrag(); };
        /* A release outside the window never reaches the document; focus loss is
         * the only signal we get, and the gesture must not stay latched. */
        const blur = () => { if (dragRef.current) finish(); };
        document.addEventListener('pointermove', move, true);
        document.addEventListener('pointerup', up, true);
        document.addEventListener('pointercancel', cancel, true);
        window.addEventListener('blur', blur);
        return () => {
          document.removeEventListener('pointermove', move, true);
          document.removeEventListener('pointerup', up, true);
          document.removeEventListener('pointercancel', cancel, true);
          window.removeEventListener('blur', blur);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [dragging]);

      // Follow the CSS spring through a release, including scaled popovers.
      useLayoutEffect(() => {
        const rail = railRef.current, path = joinRef.current;
        const knob = rail?.querySelector('.cmes-knob');
        const button = goalBtnRef.current;
        if (!open || !path || !knob || !button || (!dragging && !settlingRef.current)) return;
        settlingRef.current = dragging;
        const start = performance.now();
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let frame;
        function clear() {
          rail.classList.remove('joined');
          path.removeAttribute('d');
        }
        function draw(now) {
          const k = knob.getBoundingClientRect(), p = button.getBoundingClientRect();
          const scale = rail.getBoundingClientRect().width / rail.offsetWidth;
          const d = scale ? (p.left + p.width / 2 - k.left - k.width / 2) / scale : Infinity;
          if (d < 37.9 && (dragging || goalView)) {
            const progress = Math.max(0, Math.min(1, (now - start) / 300));
            const pulse = dragging || reduced ? 0 : 4.6 * Math.sin(Math.PI * progress) ** 3;
            const r = 15 + Math.max(0, k.width / scale / 2 - 15) * Math.min(1, Math.max(0, d) / 12);
            path.setAttribute('d', dockOutline(d, r + pulse, 15 + pulse));
            rail.classList.add('joined');
          } else if (rail.classList.contains('joined')) clear();
          if (dragging || (!reduced && now - start < 400)) frame = requestAnimationFrame(draw);
          else clear();
        }
        draw(start);
        return () => { cancelAnimationFrame(frame); clear(); };
      }, [dragging, open, goalEnabled, goalView, efforts.length]);

      /* The dock latch is released by DATA, never by the pointerup itself: a
       * release that creates Persistent keeps the knob parked on the puck
       * while the goal request is in flight, and the committed state takes
       * over the moment it lands. If the request fails (or the model has no
       * such tier) the latch drops and the knob returns to the stop it still
       * holds — the same rollback as a cancelled drag. */
      useEffect(() => {
        if (!dock || dragging || goalBusy) return;
        setDockState(false);
      }, [dock, dragging, goalBusy, persistent]);

      /* peak-entry flourish: show the warning, then settle */
      function enterPeak() {
        timersRef.current.forEach(clearTimeout);
        setMessage(true);
        timersRef.current = [setTimeout(() => { if (mountedRef.current) setMessage(false); }, 1800)];
      }
      function showEffort(id) {
        previewRef.current = id;
        setPreview(id);
        if (!isPeakId(id)) {
          timersRef.current.forEach(clearTimeout);
          setMessage(false);
        }
      }

      async function commit(next) {
        if (disabled || !next) return;
        /* BUG FIX (issue 6, deeper cause): a second commit while one was in
         * flight was silently DROPPED (`if busyRef.current return`), so a fast
         * drag-then-release could leave the UI showing a level that was never
         * submitted. Instead we coalesce: remember the newest intent and run it
         * once the current request settles, so the last choice always wins. */
        pendingRef.current = next;
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        setError('');
        try {
          while (pendingRef.current) {
            const want = pendingRef.current;
            pendingRef.current = null;
            const result = await select(want);
            if (result && !result.ok) throw new Error(result.error?.message || t('failed'));
            if (result === undefined) throw new Error(t('unavailable'));
          }
        } catch (cause) {
          pendingRef.current = null;
          if (mountedRef.current) setError(cause?.message || t('failed'));
        } finally {
          busyRef.current = false;
          if (mountedRef.current) {
            setBusy(false);
            if (!dragRef.current) {
              setPreview(null);
              previewRef.current = null;
            }
          }
        }
      }

      useLayoutEffect(() => {
        setGoalBusy(false);
        return () => {
          goalRequest.current?.abort();
          goalRequest.current = null;
        };
      }, [sessionId]);

      async function toggleGoal(afterChange) {
        if (disabled || !goalEnabled || goalRequest.current || goalMode === 'checking') return;
        const request = new AbortController();
        goalRequest.current = request;
        setGoalBusy(true);
        setTipOn(false);
        setMessage(false);
        setError('');
        try {
          const ok = await goal.change(goalMode, request.signal);
          if (!ok) throw new Error('Cannot change /goal in this draft');
          if (!request.signal.aborted) afterChange?.();
        } catch (cause) {
          if (!request.signal.aborted) {
            setError(cause?.message || 'Goal change failed');
            setPreview(null);
            previewRef.current = null;
            snapLive(Math.max(0, efforts.findIndex(e => e.id === savedEffort)));
          }
        } finally {
          if (!request.signal.aborted) {
            goalRequest.current = null;
            setGoalBusy(false);
          }
        }
      }

      function chooseEffort(id) {
        if (!selection || disabled || !efforts.some(e => e.id === id)) return;
        if (persistent) {
          void toggleGoal(() => applyEffort(id));
          return;
        }
        applyEffort(id);
      }

      function applyEffort(id) {
        // Start on release so holding the knob cannot exhaust the notice timer.
        if (isPeakId(id) && (!isPeakId(savedEffort) || persistent)) enterPeak();
        stopMemoRef.current[`${selection.provider ?? ''}|${selection.model ?? ''}`] = id;
        showEffort(id);
        if (id !== savedEffort) void commit({ ...selection, reasoningEffort: dispatchOf(efforts, id) });
        else { previewRef.current = null; setPreview(null); }
      }

      /* What "重置为默认" should land on.
       *
       * `defaultEffort` is OPTIONAL in the host's catalog projection: the
       * session controller only emits it when the provider resolves one
       * (`...(resolved.reasoning.defaultEffort === undefined ? {} : …)`), and
       * the Trae adapter only forwards it when the UPSTREAM model advertises
       * `default_reasoning_effort` — most models advertise their level list but
       * no default. So `model.reasoning` can exist with `efforts` but WITHOUT
       * `defaultEffort`.
       *
       * The reset button used to call `chooseEffort(defaultEffort)`
       * unconditionally, and `chooseEffort` refuses an id that is not a
       * declared stop — so with no default the click was a silent no-op that
       * read as "重置默认只有 DeepSeek 那个组好用，其他组点了没反应".
       *
       * One definition of "default" for the whole plugin: the provider's
       * declared default when it is a real declared stop, otherwise the middle
       * stop — the same rule `chooseModel` already applies when landing on a
       * model with no history. That also covers a provider whose declared
       * default is not among the stops it advertises.
       */
      function defaultStopId() {
        if (!efforts.length) return undefined;
        const declared = model?.reasoning?.defaultEffort;
        if (declared !== undefined) {
          const stop = stopIdForReal(efforts, declared);
          if (stop) return stop;
        }
        return efforts[Math.floor(efforts.length / 2)].id;
      }

      function resetToDefault() {
        if (disabled) return;
        /* "Reset to the model's default effort" must not silently disable a
         * host capability: ⚡ only resets here when it is the visual fallback. */
        if (!team.available) setFast(false);
        const id = defaultStopId();
        if (id === undefined) {
          if (persistent) void toggleGoal();
          return;
        }
        chooseEffort(id);
      }

      function chooseModel(providerId, nextModel) {
        if (disabled || busyRef.current) return;
        const same = selection?.provider === providerId && selection?.model === nextModel.id;
        /* Middle level on switch (reference rule): floor(n/2). A model with no
         * declared levels gets a payload with NO `reasoningEffort` key at all —
         * absent means "no opinion", which is not the same as an explicit null. */
        const levels = officialLadder(nextModel.reasoning?.efforts);
        const mid = levels.length ? levels[Math.floor(levels.length / 2)].id : undefined;
        const id = same ? savedEffort : mid;
        setPane('effort');
        setView(1);
        setSubProvider(null);
        setQuery('');
        timersRef.current.forEach(clearTimeout);
        setMessage(false);
        setPreview(null);
        previewRef.current = null;
        void commit({
          provider: providerId, model: nextModel.id,
          ...(id === undefined ? {} : { reasoningEffort: dispatchOf(levels, id) })
        });
      }

      function close() {
        cancelDrag();
        setDockState(false);
        setOpen(false);
        setMessage(false);
        setHovered(-1);
        setQuery('');
        /* BUG FIX (issue 2): the pane must be reset on close. The popover's
         * height is driven by `--${P}-height`, which is 104px for the effort
         * pane but the (taller) list height for the model pane. Leaving
         * `pane === 'models'` meant reopening animated the height from the list
         * height back down to 104px — the visible "panel retracts from above"
         * flicker. Resetting here also matches the original app, which always
         * opens on the effort pane. The drill-down state resets with it. */
        setPane('effort');
        setView(1);
        setSubProvider(null);
        setHighlight(0);
        triggerRef.current?.focus({ preventScroll: true });
      }

      /* ---------- positioning + outside click + Escape ---------- */
      useLayoutEffect(() => {
        if (!open) return;
        let frame = 0;
        function outside(event) {
          if (!rootRef.current?.contains(event.target)) close();
        }
        function escape(event) {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          /* Escape backs out one layer at a time, matching the reference:
           * page 2 -> page 1 -> effort pane -> closed. */
          if (latest.current.pane === 'models') {
            if (latest.current.view === 2) { goBack(); }
            else { setPane('effort'); setQuery(''); }
          } else close();
        }
        function align() {
          const trigger = triggerRef.current?.getBoundingClientRect();
          const popup = popupRef.current;
          const root = rootRef.current;
          if (!trigger || !popup || !root) return;
          /* An ancestor can apply CSS `zoom` (the DSH desktop scales the whole app
           * to the display DPI, and a UI-scale setting does the same). Inside that
           * zoomed subtree `left`/`bottom` are read in LAYOUT px, while every
           * getBoundingClientRect() reports RENDERED px — feeding a rendered value
           * straight back into the stylesheet multiplies the offset by the zoom
           * factor and throws the panel past the right edge of the window. Measure
           * the ratio, divide, then verify against the final rect instead of
           * trusting the arithmetic. */
          /* Measure the zoom on the ROOT, not on the popover: the popover carries
           * its own closed-state scale, which would corrupt the ratio. */
          const layoutWidth = root.offsetWidth || 0;
          const scale = layoutWidth > 0 ? root.getBoundingClientRect().width / layoutWidth : 1;
          const safeScale = scale > 0 ? scale : 1;
          const margin = 12;
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          /* The panel is `position:fixed` inside the (possibly zoomed) subtree, so the
           * only trustworthy goal is where it must land in WINDOW px: centred on the
           * trigger and inside the window. Solve for it instead of trusting either the
           * zoom ratio or a single arithmetic pass — measure, correct, repeat. */
          // Measure in viewport coordinates before converting to layout units.
          // The corrected CSS bottom can be relative to a transformed ancestor.
          // Keep both rows accessible when a short window leaves too little room.
          const wantBottom = Math.max(margin, Math.min(vh - trigger.top + 8 * safeScale, vh - margin - 104 * safeScale));
          const roomAbove = Math.max(1, (vh - wantBottom - margin) / safeScale);
          root.style.setProperty(`--${P}-room`, `${roomAbove}px`);
          const desiredWidth = Math.min(272 * safeScale, vw - margin * 2);
          const centerX = (trigger.left + trigger.right) / 2;
          const wantLeft = Math.max(margin, Math.min(centerX - desiredWidth / 2, vw - desiredWidth - margin));
          root.style.setProperty(`--${P}-w`, `${desiredWidth / safeScale}px`);
          let leftVar = wantLeft / safeScale;
          let bottomVarWrite = wantBottom / safeScale;
          root.style.setProperty(`--${P}-left`, `${leftVar}px`);
          root.style.setProperty(`--${P}-bottom`, `${bottomVarWrite}px`);
          for (let i = 0; i < 3; i += 1) {
            const r = popup.getBoundingClientRect();
            /* Re-anchor on the width actually rendered: the zoom guess may be off. */
            const target = Math.max(margin, Math.min(centerX - r.width / 2, vw - r.width - margin));
            const dx = target - r.left;
            const dy = (vh - wantBottom) - r.bottom;
            if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) break;
            leftVar += dx / safeScale;
            bottomVarWrite -= dy / safeScale;
            root.style.setProperty(`--${P}-left`, `${leftVar}px`);
            root.style.setProperty(`--${P}-bottom`, `${bottomVarWrite}px`);
          }
        }
        function resized() {
          cancelAnimationFrame(frame);
          const until = performance.now() + 500;
          const settle = () => { align(); if (performance.now() < until) frame = requestAnimationFrame(settle); };
          frame = requestAnimationFrame(settle);
        }
        document.addEventListener('pointerdown', outside);
        document.addEventListener('keydown', escape, true);
        window.addEventListener('resize', resized);
        document.addEventListener('scroll', align, true);
        align();
        return () => {
          document.removeEventListener('pointerdown', outside);
          document.removeEventListener('keydown', escape, true);
          window.removeEventListener('resize', resized);
          document.removeEventListener('scroll', align, true);
          cancelAnimationFrame(frame);
        };
      }, [open]);

      /* Focus only controls on the visible page. */
      useLayoutEffect(() => {
        if (!open || pane !== 'models') return;
        const target = view === 2 ? searchRef.current : popupRef.current?.querySelector('.cmes-row');
        target?.focus({ preventScroll: true });
      }, [open, pane, view]);

      /* ---------- rail pointer math (shared by knob / fill / dots) ---------- */
      /* The knob centre travels over [15, width-15], so a pointer maps to a
       * 0..1 fraction over that same inset span — and, UNCLAMPED above 1, to
       * the dock travel beyond the shortened track (the ∞ puck). Clamping the
       * top at 1 here is what used to make the knob teleport when the pointer
       * crossed onto the puck; callers that select a track stop clamp it
       * themselves via the Math.min(1, …) below. */
      function fractionAt(clientX) {
        const rail = railRef.current;
        const box = rail?.getBoundingClientRect();
        if (!box || rail.offsetWidth <= 30 || !box.width) return 0;
        const x = (clientX - box.left) * rail.offsetWidth / box.width;
        const raw = Math.max(0, (x - 15) / (rail.offsetWidth - 30));
        if (raw <= 1) return raw;
        const end = dockFraction();
        return dockGrabRef.current ? Math.min(end, raw) : stretchDock(raw, end);
      }
      function nearestIndex(clientX) {
        if (efforts.length < 2) return 0;
        /* A missing/non-numeric coordinate can only mean "no pointer position";
         * resolving it to the CURRENT stop keeps every caller on the ladder. */
        if (!Number.isFinite(clientX)) return Math.max(0, index);
        return Math.round(Math.min(1, fractionAt(clientX)) * (efforts.length - 1));
      }
      /* During a drag the knob tracks the pointer continuously (no snapping);
       * the value snaps only on release. Both the knob and the fill derive from
       * ONE unitless variable, `--${P}-pos` (0..1), which is also what React
       * writes on every render.
       *
       * IMPORTANT (issue 3): `paintLive` writes a RAW fraction. If the release
       * lands on the same level that was already previewed, React BAILS OUT of
       * re-rendering (same state), so nothing rewrites the variable and the knob
       * would stay parked wherever the pointer stopped. `snapLive` therefore
       * always writes the snapped fraction back before we commit, so the knob
       * provably settles on a stop even when React has nothing new to render. */
      const liveRef = useRef(null);

      function paintLive(frac) {
        const rail = railRef.current;
        if (!rail) return;
        rail.style.setProperty(`--${P}-pos`, String(frac));
      }

      /** Fraction of a given stop index (the value the ladder snaps to). */
      function stopFraction(i) {
        return efforts.length > 1 ? i / (efforts.length - 1) : 0;
      }

      /** Force the knob onto a stop, bypassing React's bail-out. */
      function snapLive(i) {
        const rail = railRef.current;
        if (!rail) return;
        rail.style.setProperty(`--${P}-pos`, String(stopFraction(i)));
      }

      /* ---------- the ∞ dock ----------
       * The track is shortened by 50px whenever ∞ is mounted, and the puck
       * lives in that gap. Its centre is BEYOND the 0..1 span the knob maps
       * onto, so no pointer position on the track can express it: the tier
       * used to be click-only. The dock gives that gap the same meaning the
       * track has — pointer on the puck => Persistent — and the release
       * applies it through the very same toggle the click uses. */
      function dockHit(clientX) {
        if (!goalEnabled || goalMode === 'checking' || disabled || goalBusy) return false;
        if (!Number.isFinite(clientX)) return false;
        const box = goalBtnRef.current?.getBoundingClientRect();
        if (!box || !box.width) return false;
        /* 1px of grace so resting on the puck's left edge still counts */
        return clientX >= box.left - 1;
      }
      function setDockState(on) {
        if (dockRef.current === on) return;
        dockRef.current = on;
        setDock(on);
      }
      /* The fraction at which the knob is parked ON the ∞ puck: its centre has
       * travelled from the track's last stop to the puck's centre. This is both
       * the upper clamp of the drag travel and the --pos the docked knob is
       * painted at. With no puck mounted the dock does not exist => 1. */
      function dockFraction() {
        const rail = railRef.current;
        const btn = goalBtnRef.current;
        const box = rail?.getBoundingClientRect();
        const b = btn?.getBoundingClientRect();
        if (!box || !b || !box.width || !b.width || rail.offsetWidth <= 30) return 1;
        const centre = (b.left + b.width / 2 - box.left) * rail.offsetWidth / box.width;
        return Math.max(1, (centre - 15) / (rail.offsetWidth - 30));
      }

      /* ONE place applies a pointer position to the rail. Called by the press
       * and by the document-level move listener below, so both routes produce
       * exactly the same value (continuous, no snapping while down). */
      function applyPointer(clientX) {
        /* The knob follows the pointer continuously across the gap and onto
         * the ∞ puck, exactly as it follows the stops on the track: the raw
         * fraction is not clamped at 1, so entering the dock is a slide, never
         * a teleport. Being on the puck decides only the PREVIEW (dock state);
         * the value itself is committed on release (see finish). */
        const onDock = dockHit(clientX);
        const frac = fractionAt(clientX);
        liveRef.current = frac;
        paintLive(frac);
        setDockState(onDock);
        if (onDock) return;
        const i = Math.round(Math.min(1, frac) * (efforts.length - 1));
        const id = efforts[i]?.id;
        if (id && id !== previewRef.current) showEffort(id);
      }

      function pointerDown(event) {
        /* Deliberately NOT gated on `busyRef`. An in-flight commit must never
         * make the rail ungrabbable — that was a large part of the "sometimes
         * I cannot grab it" symptom. Commits coalesce, so a drag started during
         * one simply supersedes it. Only a genuinely non-interactive rail
         * (disabled session / single level) refuses the gesture. */
        if (event.button !== 0 || dragRef.current || disabled || goalBusy || efforts.length < 2) return;
        dockGrabRef.current = false;
        dockMovedRef.current = false;
        /* Suppress the browser's own press-drag defaults (text selection, native
         * drag-and-drop). Those default actions are what fire `pointercancel`
         * and silently kill a drag mid-gesture — the "拖动中途变成无法选中" bug. */
        event.preventDefault();
        railRef.current?.focus({ preventScroll: true });
        /* Pointer capture is a convenience, NOT the mechanism: the gesture is
         * owned by the document listener below, so losing capture (or never
         * being granted it) can no longer strand a drag. */
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* non-fatal */ }
        dragRef.current = true;
        pointerRef.current = event.pointerId;
        setMoving(false);
        setDragging(true);
        setHovered(-1);
        applyPointer(event.clientX);
      }

      /* PULLING THE KNOB BACK OUT OF A COMMITTED Persistent.
       * Once Persistent is on, the knob is parked on the ∞ puck and painted
       * underneath it, so the puck doubles as the knob's grab handle. Pressing
       * it used to be a click-only button: there was no way to drag the knob
       * back onto the track. Now a press that travels starts the same drag as
       * the rail does; a press that does not travel still toggles the goal in
       * finish() (and the trailing synthetic click is swallowed). */
      function dockPointerDown(event) {
        /* a fresh press on the puck always starts with a clean click gate */
        suppressDockClickRef.current = false;
        if (event.button !== 0 || dragRef.current || disabled || goalBusy) return;
        if (!persistent || goalMode === 'checking' || efforts.length < 2) return;
        /* Stop the native press-drag defaults (selection) without relying on
         * a synthetic click: the click is resolved explicitly in finish(). */
        event.preventDefault();
        railRef.current?.focus({ preventScroll: true });
        dockGrabRef.current = true;
        dockMovedRef.current = false;
        dockStartXRef.current = event.clientX;
        suppressDockClickRef.current = true;
        dragRef.current = true;
        pointerRef.current = event.pointerId;
        setMoving(false);
        setDragging(true);
        setHovered(-1);
        /* The latch keeps the Persistent paint (docked) until the gesture
         * actually leaves the puck in applyPointer. */
        setDockState(true);
        liveRef.current = dockFraction();
        paintLive(liveRef.current);
      }

      /* Hover feedback only. The drag branch lives in the document listener, so
       * a moved pointer is applied exactly once per event. */
      function pointerMove(event) {
        if (dragRef.current) return;
        /* BUG FIX: this used to pass the EVENT OBJECT where a clientX was
         * expected, so the mapping was NaN and the "you are near this tick"
         * highlight never fired at all. Pass the coordinate. */
        const i = nearestIndex(event.clientX);
        if (!railRef.current) return;
        const distance = Math.abs(Math.min(1, fractionAt(event.clientX)) - stopFraction(i)) * (railRef.current.offsetWidth - 30);
        setHovered(distance < 13 ? i : -1);
      }

      function finish(event) {
        if (!dragRef.current) return;
        dragRef.current = false;
        pointerRef.current = null;
        const fromDock = dockGrabRef.current;
        const dockMoved = dockMovedRef.current;
        dockGrabRef.current = false;
        dockMovedRef.current = false;
        setDragging(false);
        liveRef.current = null;
        /* Issue 3: snap the knob onto the nearest stop. Writing the snapped
         * fraction here is what guarantees the knob SETTLES — relying on
         * React's next render is not enough, because releasing on the level
         * that was already previewed produces identical state and React bails
         * out without rewriting the variable. The CSS transition animates it.
         *
         * A pointerup WITHOUT coordinates (a synthesised release, a lost
         * capture, a programmatic settle) must resolve to the stop the knob is
         * already on. `nearestIndex(NaN)` would return NaN and `snapLive(NaN)`
         * would write `--${P}-pos: NaN`, which makes the knob's `left:calc(...)`
         * invalid and throws the knob across the track. */
        const known = event != null && Number.isFinite(event.clientX);
        /* A release ON the ∞ puck selects the Persistent tier. It must mean
         * the same as clicking the puck, so it goes through the same goal
         * toggle; the latch above keeps the knob parked while that settles. */
        const click = fromDock && !dockMoved && known && Math.abs(event.clientX - dockStartXRef.current) <= 3;
        const onDock = click || (known ? dockHit(event.clientX) : dockRef.current);
        if (onDock) {
          /* A press that stayed on the puck is the ∞ CLICK: toggle the goal
           * (pause / remove / create). A travel back onto the puck is a drag
           * that returns to where it started: nothing to change. */
          // The level crossed en route was only a preview. Restore the
          // saved level beneath Persistent so toggling it off reveals it.
          previewRef.current = null;
          setPreview(null);
          snapLive(Math.max(0, efforts.findIndex(e => e.id === latest.current.savedEffort)));
          if (click || !persistent) void toggleGoal();
          return;
        }
        setDockState(false);
        const i = known ? nearestIndex(event.clientX) : latest.current.index;
        snapLive(i);
        const target = efforts[i] ?? efforts[index];
        if (target) chooseEffort(target.id);
      }

      /* A cancelled drag rolls back to the last COMMITTED level (not a commit).
       * The knob must land on that stop too, for the same bail-out reason. */
      function cancelDrag() {
        if (!dragRef.current) return;
        dragRef.current = false;
        pointerRef.current = null;
        dockGrabRef.current = false;
        dockMovedRef.current = false;
        setDragging(false);
        setDockState(false);
        liveRef.current = null;
        previewRef.current = null;
        setPreview(null);
        timersRef.current.forEach(clearTimeout);
        setMessage(false);
        snapLive(Math.max(0, efforts.findIndex(e => e.id === savedEffort)));
      }

      function keyDown(event) {
        if (goalBusy || disabled) return;
        let next = index;
        if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next++;
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next--;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = efforts.length - 1;
        else return;
        event.preventDefault();
        const i = Math.max(0, Math.min(efforts.length - 1, next));
        /* Keyboard moves already land on a stop, but snap explicitly so the
         * same bail-out cannot leave a stale position behind. */
        snapLive(i);
        const target = efforts[i];
        if (target) chooseEffort(target.id);
      }

      /* ---------- model pane: two-level drill-down ---------- */
      const modelCount = groups.reduce((n, g) => n + g.models.length, 0);

      /* The provider whose models page 2 is showing (null on page 1). */
      const activeProvider = subProvider === null
        ? null
        : groups.find(g => g.id === subProvider) ?? null;

      /* Page 2's rows, filtered by the query. Matching is the same
       * case-insensitive ordered-subsequence rule the shipped selector uses. */
      const providerModels = useMemo(() => {
        if (!activeProvider) return [];
        const q = query.trim().toLowerCase();
        if (!q) return activeProvider.models;
        return activeProvider.models.filter(m => {
          const name = (m.name || m.id).toLowerCase();
          if (name.includes(q)) return true;
          let i = 0;
          for (const ch of name) if (ch === q[i]) i++;
          return i === q.length;
        });
      }, [activeProvider, query]);

      /* Page 1 is a plain provider list; nothing to filter there. */
      const flatModels = useMemo(
        () => (activeProvider
          ? providerModels.map(m => ({ group: activeProvider, model: m }))
          : []),
        [activeProvider, providerModels]
      );

      function enterProvider(gid) {
        setSubProvider(gid);
        setQuery('');
        setHighlight(0);
        setView(2);
      }
      function goBack() {
        setView(1);
        setSubProvider(null);
        setQuery('');
        setHighlight(0);
      }

      useEffect(() => { setHighlight(0); }, [query, pane, view]);

      function modelKeyDown(event) {
        if (event.isComposing || event.nativeEvent?.isComposing) return;
        if (view === 1) {
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
          const rows = Array.from(event.currentTarget.querySelectorAll('.cmes-row'));
          if (!rows.length) return;
          event.preventDefault();
          const step = event.key === 'ArrowDown' ? 1 : -1;
          const index = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1
            : (rows.indexOf(event.target) + step + rows.length) % rows.length;
          rows[index].focus();
          return;
        }
        if (event.target !== searchRef.current) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (!flatModels.length) return;
          const delta = event.key === 'ArrowDown' ? 1 : -1;
          setHighlight(prev => (prev + delta + flatModels.length) % flatModels.length);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          const entry = flatModels[highlight];
          if (entry) chooseModel(entry.group.id, entry.model);
        } else if (event.key === 'Home') {
          event.preventDefault(); setHighlight(0);
        } else if (event.key === 'End') {
          event.preventDefault(); setHighlight(flatModels.length - 1);
        }
      }

      /* ---------- render ---------- */
      const currentLabel = efforts.length
        ? (effortLabel(efforts[index], t) || t('effort'))
        : '';
      const header = goalView ? 'Persistent' : currentLabel || t('choose');
      const status = error || (state.status === 'error' ? t('failed') : '');

      /* Height is computed from the rows actually rendered, so the popover fits
       * its content and shrinks while searching. Constants mirror the CSS
       * (provider row 41, model row 39, list cap 252, page-2 head 36, search 40,
       * empty block 48) — the reference implementation learned the hard way that
       * a stale row height clips the last row with no way to scroll back. */
      const ROW_H = 41, MODEL_H = 39, LIST_MAX_H = 252, LIST_PAD_B = 4;
      const HEAD_H = 36, SEARCH_H = 40, EMPTY_H = 48, SEC_H = 30, PAD = 20;
      const noticeRows = (state.failures?.length ?? 0);
      const noticeH = noticeRows > 0
        ? Math.min(noticeRows, 4) * 30 + (groups.length === 0 ? 8 : 4)
        : (groups.length === 0 ? EMPTY_H : 0);

      let menuHeight;
      if (view !== 2 || !activeProvider) {
        menuHeight = PAD + Math.max(44, SEC_H + groups.length * ROW_H + noticeH);
      } else {
        const n = providerModels.length;
        const listH = n === 0
          ? EMPTY_H + LIST_PAD_B
          : Math.min(n * MODEL_H + LIST_PAD_B, LIST_MAX_H);
        menuHeight = PAD + Math.max(44, HEAD_H + SEARCH_H + listH);
      }



      const classes = [
        `${P}-popover`,
        !open ? 'closed' : '',
        peak && !goalView ? 'peak' : '',
        goalEnabled ? 'has-goal' : '',
        goalView ? 'persistent' : '',
        docked && dragging ? 'docking' : ''
      ].filter(Boolean).join(' ');

      /* --- model pane: page 1 (providers) + page 2 (that provider's models) --- */
      const providerNodes = groups.map(g => {
        const isCurrent = selection?.provider === g.id;
        return h('button', {
          key: `p-${g.id}`,
          className: `${P}-row`,
          type: 'button',
          'aria-expanded': view === 2 && subProvider === g.id,
          onClick: () => enterProvider(g.id)
        },
          /* Issue 1: blue dot marks the provider that owns the current model.
           * It sits at the RIGHT end of the row (just before the chevron), so
           * it lands where the eye scans for row status. The provider's
           * currently selected model name used to sit there too; it is
           * deliberately gone (the second level already shows it), leaving
           * name + dot + chevron. */
          h('span', { className: `${P}-rowName` }, g.name),
          h('span', { className: `${P}-rowDot`, hidden: !isCurrent, 'aria-hidden': true }),
          icon('chevron', `${P}-rowChev`));
      });

      /* Failures are surfaced, not swallowed: after taking over the seat, the
       * shipped selector's per-provider failure list is ours to report too. */
      const noticeNodes = [];
      if (noticeRows > 0) {
        (state.failures || []).slice(0, 4).forEach((f, i) => {
          noticeNodes.push(h('div', {
            key: `f-${i}`, className: `${P}-failure`,
            title: f.message
          }, `${f.name} 加载失败：${f.message}`));
        });
      } else if (groups.length === 0) {
        noticeNodes.push(h('div', { key: 'empty', className: `${P}-empty` },
          state.status === 'loading' ? t('loading') : t('empty')));
      }

      const modelNodes = providerModels.map(m => {
        const entry = flatModels.findIndex(x => x.model.id === m.id);
        const selected = selection?.provider === activeProvider?.id && selection?.model === m.id;
        const levelCount = officialLadder(m.reasoning?.efforts).length;
        return h('button', {
          key: `m-${m.id}`,
          className: `${P}-model${selected ? ' sel' : ''}${levelCount ? '' : ' na'}${entry === highlight ? ' hovered' : ''}`,
          type: 'button',
          role: 'menuitemradio',
          'aria-checked': selected,
          disabled: busy,
          title: levelCount ? `${levelCount} 档` : '该模型不支持推理等级',
          onMouseEnter: () => setHighlight(entry),
          onClick: () => chooseModel(activeProvider.id, m)
        },
          h('span', { className: `${P}-modelName` },
            /* The catalog model name, rendered directly. We do NOT route this
             * through `renderSlot('conversation.input.model.label', …)`: that
             * child slot is declared by the shipped model-selection entry, and
             * claiming it here is what made the official selector disappear
             * when this plugin was switched off (incident 20). */
            h('span', null, m.name || m.id),
            h('span', { className: `${P}-cnt` }, levelCount ? `${levelCount} 档` : '不支持')),
          icon('check', `${P}-ck`));
      });
      if (activeProvider && !modelNodes.length) {
        modelNodes.push(h('div', { key: 'empty', className: `${P}-empty` }, t('noMatch')));
      }

      const modelsView = h('div', {
        className: `${P}-pane ${P}-models${pane !== 'models' ? ' hidden' : ''}`,
        role: 'menu', 'aria-label': t('model'),
        inert: pane !== 'models' ? true : undefined,
        onKeyDown: modelKeyDown
      },
        h('div', {
          className: `${P}-viewport${view === 2 ? ' view2' : ''}`,
          'aria-hidden': false
        },
          /* page 1 — providers (own scroller so a long list is reachable) */
          h('div', { className: `${P}-page slot1`, inert: view !== 1 ? true : undefined },
            h('div', { className: `${P}-sec` }, t('model')),
            h('div', { className: `${P}-rows` }, ...providerNodes, ...noticeNodes)),

          /* page 2 — models of the chosen provider */
          h('div', {
            className: `${P}-page slot2`,
            inert: view !== 2 ? true : undefined
          },
            h('div', { className: `${P}-head` },
              h('button', {
                type: 'button', className: `${P}-back`,
                'aria-label': t('back'), title: t('back'),
                onClick: goBack
              }, icon('chevron', `${P}-iconSmall`)),
              h('span', { className: `${P}-title` },
                activeProvider ? activeProvider.name : '')),
            h('label', { className: `${P}-search` },
              icon('search', `${P}-iconSmall`),
              h('input', {
                ref: searchRef, type: 'text', value: query,
                placeholder: t('search'), 'aria-label': t('search'),
                spellCheck: false,
                onChange: e => setQuery(e.target.value)
              })),
            h('div', { className: `${P}-list` }, ...modelNodes))));

      /* --- effort pane --- */
      const notifying = message && peak && !goalView && !dragging && pane === 'effort';
      const sky = h(RailSky, {
        open: open && pane === 'effort',
        fast: fast && (showGoal || index >= 2),
        peak: peak && !goalView,
        goal: goalView
      });
      const effortView = h('div', {
        className: `${P}-pane ${P}-main${pane !== 'effort' ? ' hidden' : ''}`,
        inert: pane !== 'effort' ? true : undefined
      },

        h('button', {
          className: `${P}-tool ${P}-fast${fast ? ' active' : ''}`,
          ref: fastBtnRef,
          title: tipShown && tipOn === true && tipRef.current?.showPopover ? undefined : t('fast'),
          'aria-label': t('fast'), 'aria-pressed': fast,
          /* while the host is saving a Team selection the button is inert;
           * the seat itself stays usable */
          disabled, 'aria-disabled': teamBusy || undefined,
          'aria-busy': teamBusy || undefined,
          'aria-describedby': tipOn === true ? 'cmes-fast-tip' : undefined,
          /* The tooltip CANNOT be a child of this button: the popover's
           * backdrop-filter would make itself the containing block for a fixed
           * descendant and clip it away. It is rendered at the root (see the
           * return value) and revealed through `tipOn`. */
          onPointerEnter: () => setTipOn(true),
          onPointerMove: () => { if (!tipOn) setTipOn(true); },
          onPointerLeave: () => setTipOn(false),
          onFocus: () => setTipOn(true),
          onBlur: event => { if (!event.currentTarget.matches(':hover')) setTipOn(false); },
          onClick: () => setFast(v => !v)
        },
          h('svg', { viewBox: '0 0 24 24', 'aria-hidden': true, style: { width: 15, height: 17, fill: fast ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: fast ? 0.7 : 1.5, strokeLinejoin: 'round' } },
            h('path', { d: ICON.bolt }))),

        h('button', {
          className: `${P}-modelLink`, onClick: () => setPane('models'),
          'aria-label': t('model'), title: modelName
        },
          h('span', { className: `${P}-heading` }, h('span', { key: header }, header)),
          h('span', { className: `${P}-modelName` },
            h('span', { className: `${P}-nameText` }, modelName), icon('chevron'))),

        h('button', {
          className: `${P}-tool ${P}-reset`,
          /* disabled only when there is genuinely nothing to reset to: the old
           * `!model?.reasoning` test left the button enabled-but-inert for the
           * common "efforts but no declared default" provider */
          disabled: busy || goalBusy || (!persistent && efforts.length === 0),
          ref: resetBtnRef, 'aria-label': t('reset'),
          onPointerEnter: () => setTipOn('reset'), onPointerLeave: () => setTipOn(false),
          onFocus: () => setTipOn('reset'), onBlur: () => setTipOn(false),
          onClick: resetToDefault
        }, icon('reset')),

        h('div', { className: `${P}-controls${notifying ? ' notifying' : ''}` },
        efforts.length
          ? h('div', {
              className: `${P}-rail${dragging ? ' dragging' : ''}${dragging && moving ? ' moving' : ''}${hovered === index && !showGoal ? ' over-knob' : ''}`,
              ref: railRef,
              /* Per-level colouring (issue 3): the fill, the un-filled track
               * tint, the heading ink and the dots all derive from the CURRENT
               * level, so every stop reads as its own colour instead of only
               * Ultra being special. */
              style: {
                [`--${P}-fill`]: fillFor(displayed, dark),
                [`--${P}-track`]: trackFor(fillFor(displayed, dark), dark),
                [`--${P}-ink`]: inkFor(displayed, dark),
                [`--${P}-dot`]: 'var(--dsw-alias-label-caption,#b6b6b8)',
                /* the bloom's motes are the CURRENT level's colour lifted
                 * toward white — for Ultra that lands on the measured
                 * #ceb0fa-ish violet without a second hard-coded table */
                [`--${P}-mote`]: mixHex(fillFor(displayed, dark), '#ffffff', dark ? 0.30 : 0.42),
                /* one unitless fraction drives both knob and fill */
                [`--${P}-pos`]: liveRef.current ?? fraction
              },
              role: 'slider', tabIndex: 0,
              'aria-label': t('effort'),
              'aria-valuemin': 0, 'aria-valuemax': efforts.length - 1,
              'aria-valuenow': index, 'aria-valuetext': currentLabel,
              'aria-disabled': goalBusy || disabled,
              onPointerDown: pointerDown, onPointerMove: pointerMove,
              onPointerUp: e => { if (e.pointerId === pointerRef.current) finish(e); },
              onPointerCancel: e => { if (e.pointerId === pointerRef.current) cancelDrag(); },
              onLostPointerCapture: () => { /* capture loss is not a cancel */ },
              onPointerLeave: () => setHovered(-1),
              onKeyDown: keyDown
            },
              h('div', { className: `${P}-fill` }, sky),
              ...efforts.map((effort, i) => h('i', {
                key: effort.id,
                className: `${P}-dot${i <= index ? ' passed' : ''}${hovered === i ? ' hovered' : ''}`,
                style: { [`--${P}-tick`]: efforts.length > 1 ? i / (efforts.length - 1) : 0 }
              })),
              /* the arrival bloom: keyed on the arrival counter, so mounting a
               * new key restarts every mote's animation from 0% */
              bloom && peak && !goalView
                ? h('div', {
                    key: `bloom-${bloom}`, className: `${P}-bloom`, 'aria-hidden': true
                  },
                    h('i', { className: `${P}-halo` }),
                    ...bloomMotes.map(m => h('i', {
                      key: m.key, className: `${P}-bp`,
                      style: {
                        [`--x0`]: m.x0, [`--y0`]: m.y0,
                        [`--x1`]: m.x1, [`--y1`]: m.y1,
                        [`--sz`]: m.sz, [`--bmax`]: m.bmax,
                        [`--bd`]: m.bd, [`--bdel`]: m.bdel
                      }
                    })))
                : null,
              h('div', { className: `${P}-knob` }),
              goalEnabled ? h('svg', { className: `${P}-join`, viewBox: '-15 -15 30 30', 'aria-hidden': true },
                h('path', { ref: joinRef })) : null)
          : showGoal ? h('div', { className: `${P}-persistentBar` }, sky)
            : h('div', { className: `${P}-noeffort` }, t('unsupported')),
        goalEnabled ? h('button', {
          className: `${P}-infinity${docked && dragging ? ' armed' : ''}`, type: 'button', ref: goalBtnRef,
          'aria-label': goalLabel, 'aria-pressed': persistent,
          /* NOT disabled while dragging: the docked knob is grabbed through
           * this puck, and a click without travel must still toggle the goal
           * (a disabled button would swallow that click). */
          disabled: disabled || goalBusy || goalMode === 'checking' || notifying,
          onPointerDown: dockPointerDown,
          onPointerEnter: () => setTipOn('goal'), onPointerLeave: () => setTipOn(false),
          onFocus: () => setTipOn('goal'), onBlur: () => setTipOn(false),
          onClick: event => {
            /* a gesture that started on the puck already resolved itself in
             * finish(); its trailing synthetic click must not toggle twice */
            const duplicate = suppressDockClickRef.current && event.detail !== 0;
            suppressDockClickRef.current = false;
            if (duplicate) return;
            toggleGoal();
          }
        }, icon('infinity')) : null),
        notifying ? h('div', { className: `${P}-warning`, role: 'status' },
          h('span', null, t('warning'))) : null);

      return h('div', { className: `${P}-root`, ref: rootRef },
        h('style', null, CSS),

        h('button', {
          /* LOCAL PATCH: 折叠态也按「模型自己的最高档」上色，不再只认 max/ultra */
          className: `${P}-trigger${isPeakId(savedEffort) || (efforts.length > 1 && efforts[efforts.length - 1].id === savedEffort) ? ' peak' : ''}${fast ? ' fast' : ''}`,
          ref: triggerRef, disabled,
          'aria-label': `${modelName} ${triggerLabel}`.trim(),
          'aria-expanded': open, 'aria-haspopup': 'dialog', 'aria-busy': busy,
          /* the collapsed seat also shows the level colour (issue 3) */
          style: { [`--${P}-ink`]: persistent ? 'var(--cmes-goalInk,#573387)' : inkFor(savedEffort, dark) },
          onClick: () => {
            if (open) close();
            else { setPane(model ? 'effort' : 'models'); setOpen(true); load(); }
          }
        },
          fast ? h('svg', { className: `${P}-bolt`, viewBox: '0 0 24 24', 'aria-hidden': true }, h('path', { d: ICON.bolt })) : null,
          h('span', { className: `${P}-compact` }, icon('model')),
          /* The model name and the effort are SEPARATE flex children on purpose.
           * They used to share one truncating box, so a long model name — and
           * turning Fast on costs another ~21px of width for the ⚡ — pushed the
           * level label past the ellipsis and it vanished entirely. Splitting
           * them lets the NAME be the part that truncates while the level stays
           * legible: it is two characters, and it is the thing the user came to
           * read. `--dsh-composer-model-text-display` still hides both together
           * in the host's icon-only compact mode. */
          h('span', { className: `${P}-caption` },
            /* The catalog model name, rendered directly.
             *
             * This used to go through `renderSlot('conversation.input.model.label', …)`
             * so the shipped "1017" badge would decorate it. That child slot is
             * declared by the SHIPPED model-selection entry, and a child slot may
             * be declared by only ONE entry — declaring it here as well is what
             * threw the official registration away and made the model selector
             * vanish from the composer when this plugin was switched off
             * (incident 20). The badge is decoration; the selector itself is
             * the feature, so the selector wins. */
            modelName),
          triggerLabel
            ? h('span', { className: `${P}-triggerEffort` }, triggerLabel)
            : null,
          icon('down', `${P}-chev`)),

        h('section', {
          className: classes, ref: popupRef, role: 'dialog',
          'aria-label': pane === 'models' ? t('model') : t('effort'),
          'aria-hidden': !open, inert: !open ? true : undefined,
          style: {
            [`--${P}-height`]: `${pane === 'models' ? menuHeight : 104}px`,
            /* the heading ink is stamped here so the effort pane's title picks
             * up the current level's colour */
            [`--${P}-ink`]: goalView ? 'var(--cmes-goalInk,#573387)' : inkFor(displayed, dark)
          }
        },
          modelsView,
          effortView,
          busy ? h('div', { className: `${P}-sr`, role: 'status' }, t('busy')) : null,
          status ? h('div', { className: `${P}-status`, role: 'alert' },
            h('span', null, status)) : null),

        /* Keep the tooltip next to the panel in React and show it in the browser top layer. */
        h('span', {
          role: 'tooltip', id: 'cmes-fast-tip',
          className: `${P}-tip${tipShown ? ' show' : ''}`,
          ref: tipRef, 'aria-hidden': tipShown ? undefined : 'true'
        },
          tipOn === 'goal' ? h('span', { className: `${P}-tipTitle` }, goalLabel)
            : tipOn === 'reset' ? h('span', { className: `${P}-tipTitle` }, t('reset'))
              : h('span', { className: `${P}-tipTitle` }, t('fast'))));
    }

    /* ================================================================== *
     * Plugin
     * ================================================================== */
    return {
      /* `remote` / `remote.session` are NOT optional here, and they are not
       * "already provided by modelDirectories".
       *
       * `ctx.modelDirectories.directoryFor(sessionId)` is implemented by the
       * shipped `ModelDirectoryResolver`, whose `directoryFor()` reaches for
       * `this.ctx.remote.session`. Cordis validates that access against the
       * CALLER's inject list, not the service's own — so calling directoryFor()
       * from a plugin that has not itself injected `remote.session` throws:
       *
       *   slot entry crashed in 'conversation.input.model':
       *   Error: cannot get property "remote.session" without inject
       *
       * The throw happens inside the seat's `inject(sessionId)`, i.e. on every
       * render of the composer seat, which takes the entry down and leaves the
       * popover unopenable. The shipped selector declares exactly these two, so
       * we mirror its contract. */
      inject: ['slots', 'modelDirectories', 'sessions', 'locale', 'remote', 'remote.session'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }));
        ctx.slots.inject('conversation.input.model', () => ctx.slots.register({
          name: 'conversation.input.model',
          locale: NS,
          /* NO `children` HERE — AND THAT IS DELIBERATE. See incident 20.
           *
           * `conversation.input.model.label` is a CHILD SLOT, and a child slot
           * may be declared by exactly ONE entry: the registry throws
           * `slot "..." is already declared (by ...)` for the second declarer
           * (SlotCore.register, shipped in dsh-web-frontend's bundle).
           *
           * The shipped `@deepseek-ai/dsh-client-ui-model-selection` declares
           * that child. So does this plugin — and whoever registers SECOND
           * throws. We register first (this package is a dynamic bundle with
           * `immediately: true`), which means the SHIPPED entry's registration
           * threw and it never reached the ledger. The seat was therefore held
           * by this plugin alone, and when the plugin was switched off the
           * seat became EMPTY: the model selector vanished from the composer
           * and the official one could not come back, because it had never
           * been registered in the first place.
           *
           * Declaring the child is also what made the renderer hand us a
           * `renderSlot` binding (the renderer only builds it when the entry
           * declares children, and it authorizes only keys in THIS entry's own
           * children table). We do not own that child — the shipped entry owns
           * it — so we must not declare it, and we must not call `renderSlot`
           * for it. We render the catalog model name directly instead.
           *
           * The cost is the shipped "1017" badge, which decorates the model
           * name: while this plugin holds the seat, the badge is not drawn.
           * That is a cosmetic loss, and it is the only outcome that keeps the
           * official selector alive across an uninstall. */
          priority: -1,
          inject(sessionId) {
            const directory = ctx.modelDirectories.directoryFor(sessionId);
            const available = ctx.sessions.subagentAddress(sessionId) === undefined;
            let goal = noGoal;
            if (available) {
              try { goal = goalControl(ctx, sessionId); }
              catch { /* Older clients may lack the goal or command services. */ }
            }
            return {
              available,
              goal,
              /* Agent Teams is root-session only and optional: a missing
               * service or a subagent session both degrade to `noTeam`. */
              team: available ? teamControl(ctx, sessionId) : noTeam,
              /* the seat is session-scoped, so the Fast preference has to be
               * keyed by this id to survive a conversation switch */
              sessionId,
              directory: directory.store,
              load: () => { if (available) directory.load().catch(() => {}); },
              select: sel => (available ? directory.select(sel) : Promise.resolve(undefined))
            };
          }
        }, props => h(Selector, { ...props, key: props.sessionId })));
      }
    };
  }
});
