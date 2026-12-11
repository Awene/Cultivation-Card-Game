(function () {
  const DEBUG = true;
  const SCRIPT_ID = typeof getScriptId === 'function' ? getScriptId() : 'reasoning_regex_styler';
  const STYLE_ID = `reasoning-style-${SCRIPT_ID}`;
  const FIXED_REASONING_TITLE = '命定之诗';

  // 1. 配置注入：通过获取酒馆 Context 强行修改原生解析器配置
  function injectConfig() {
    const context = getST()?.getContext?.();
    const config = context?.powerUserSettings?.reasoning;
    if (config) {
      config.auto_parse = true;
      config.prefix = '<recorder_thinking>';
      config.suffix = '</recorder_thinking>';
      config.add_to_prompts = false;
      log('Config injected to ST via Context API');
    } else {
      log('Failed to inject config: Context or powerUserSettings not found');
    }
  }

  function getReasoningConfig() {
    const context = getST()?.getContext?.();
    const config = context?.powerUserSettings?.reasoning;
    if (config) {
      return {
        prefix: config.prefix || '<recorder_thinking>',
        suffix: config.suffix || '</recorder_thinking>',
        auto_expand: config.auto_expand
      };
    }
    return { prefix: '<recorder_thinking>', suffix: '</recorder_thinking>', auto_expand: true };
  }

  const REASONING_CSS = String.raw`
:root,
#chat {
    --qqz-gold-1: rgba(92, 70, 34, 0.24);
    --qqz-gold-2: rgba(112, 86, 42, 0.3);
    --qqz-gold-3: rgba(158, 124, 58, 0.68);
    --qqz-gold-4: rgba(198, 178, 134, 0.76);
    --qqz-gold-soft: rgba(112, 86, 42, 0.055);
    --qqz-gold-glow: rgba(158, 124, 58, 0.08);
    --qqz-bg-1: #050709;
    --qqz-bg-2: #090c10;
    --qqz-bg-3: #07090d;
    --qqz-text-main: #DDD2B7;
    --qqz-text-sec: rgba(181, 154, 98, 0.64);
    --qqz-text-dim: rgba(214, 201, 172, 0.54);
}

.mes_reasoning_details {
    position: relative !important;
    margin: 6px 0 9px !important;
    width: 100% !important;
    background:
        radial-gradient(ellipse at 18% 12%, rgba(76, 55, 30, 0.09) 0%, transparent 38%),
        radial-gradient(ellipse at 78% 86%, rgba(54, 40, 25, 0.1) 0%, transparent 42%),
        radial-gradient(circle at 42% 62%, rgba(255, 255, 255, 0.018) 0 1px, transparent 1px 4px),
        linear-gradient(153deg, rgba(255, 255, 255, 0.012) 0%, transparent 24%, rgba(0, 0, 0, 0.12) 68%, transparent 100%),
        linear-gradient(180deg, #07080a 0%, #0b0c10 48%, #07080a 100%) !important;
    border: 2px solid rgba(44, 35, 23, 0.95) !important;
    border-top-color: rgba(76, 58, 34, 0.7) !important;
    border-right-color: rgba(32, 25, 18, 0.95) !important;
    border-bottom-color: rgba(22, 18, 14, 0.98) !important;
    border-left-color: rgba(70, 52, 31, 0.72) !important;
    border-radius: 3px !important;
    overflow: hidden !important;
    box-shadow:
        0 2px 14px rgba(0, 0, 0, 0.46),
        0 0 0 1px rgba(36, 25, 12, 0.68),
        inset 0 1px 0 rgba(176, 148, 100, 0.035),
        inset 0 0 0 1px rgba(92, 70, 34, 0.055),
        inset 0 18px 24px rgba(255, 244, 214, 0.01),
        inset 0 -22px 34px rgba(0, 0, 0, 0.3) !important;
}

.mes_reasoning_details::before,
.mes_reasoning_details::after {
    content: "" !important;
    position: absolute !important;
    pointer-events: none !important;
    z-index: 1 !important;
}

.mes_reasoning_details::before {
    inset: 6px !important;
    opacity: 0.12 !important;
    background:
        radial-gradient(circle at 16% 18%, rgba(132, 104, 58, 0.5) 0 1px, transparent 2px),
        radial-gradient(circle at 83% 22%, rgba(104, 84, 52, 0.45) 0 1px, transparent 2px),
        radial-gradient(circle at 72% 78%, rgba(92, 72, 44, 0.45) 0 1px, transparent 2px) !important;
    background-size: 37px 29px, 53px 41px, 47px 61px !important;
}

.mes_reasoning_details::after {
    top: 8px !important;
    right: 14px !important;
    width: 54px !important;
    height: 54px !important;
    opacity: 0.1 !important;
    background: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64' fill='none' stroke='%23836a43' stroke-width='1.25' stroke-linecap='round' stroke-linejoin='round'><path d='M32 7c8 7 15 7 22 7-1 19-8 32-22 43C18 46 11 33 10 14c7 0 14 0 22-7Z'/><path d='M32 16v31'/><path d='M20 26c8 2 16 2 24 0'/><path d='M22 37c7 3 13 3 20 0'/></svg>") no-repeat center / contain !important;
}

.mes_reasoning_details[data-state="thinking"] {
    animation: qqz-codex-breathe 4.2s ease-in-out infinite !important;
}

.mes_reasoning_summary {
    position: relative !important;
    margin: 0 !important;
    padding: 10px 18px 10px 18px !important;
    background:
        radial-gradient(ellipse at 4% 44%, rgba(89, 65, 35, 0.06) 0%, transparent 24%),
        radial-gradient(ellipse at 78% 22%, rgba(255, 255, 255, 0.012) 0%, transparent 34%),
        linear-gradient(151deg, rgba(255, 255, 255, 0.01) 0%, transparent 34%, rgba(0, 0, 0, 0.09) 76%, transparent 100%),
        linear-gradient(180deg, rgba(76, 54, 28, 0.045) 0%, rgba(76, 54, 28, 0.014) 62%, rgba(0, 0, 0, 0.02) 100%) !important;
    border: none !important;
    cursor: pointer !important;
    display: grid !important;
    grid-template-columns: minmax(0, 1fr) auto !important;
    align-items: start !important;
    column-gap: 5px !important;
    width: 100% !important;
    outline: none !important;
    list-style: none !important;
    user-select: none !important;
    transition: background 0.2s ease, border-color 0.2s ease !important;
    box-shadow: inset 0 -1px 0 rgba(43, 30, 14, 0.36) !important;
}

.mes_reasoning_summary::-webkit-details-marker,
.mes_reasoning_summary::marker {
    display: none !important;
}

.mes_reasoning_summary:hover {
    background:
        radial-gradient(ellipse at 4% 44%, rgba(89, 65, 35, 0.075) 0%, transparent 24%),
        radial-gradient(ellipse at 78% 22%, rgba(255, 255, 255, 0.016) 0%, transparent 34%),
        linear-gradient(151deg, rgba(255, 255, 255, 0.012) 0%, transparent 34%, rgba(0, 0, 0, 0.09) 76%, transparent 100%),
        linear-gradient(180deg, rgba(76, 54, 28, 0.052) 0%, rgba(76, 54, 28, 0.016) 62%, rgba(0, 0, 0, 0.02) 100%) !important;
}

.mes_reasoning_details[open] > .mes_reasoning_summary {
    box-shadow: inset 0 -1px 0 rgba(104, 79, 31, 0.18) !important;
}

.mes_reasoning_header_block {
    position: relative !important;
    display: flex !important;
    align-items: center !important;
    justify-content: flex-start !important;
    grid-column: 1 !important;
    width: auto !important;
    min-height: 34px !important;
    padding: 0 124px 0 6px !important;
    background: transparent !important;
}

.mes_reasoning_header {
    position: relative !important;
    z-index: 1 !important;
    display: flex !important;
    flex-direction: column !important;
    align-items: flex-start !important;
    justify-content: center !important;
    width: min(78%, 680px) !important;
    min-width: 0 !important;
    min-height: 34px !important;
    margin: 0 !important;
    gap: 3px !important;
    padding: 0 !important;
    background: transparent !important;
    border: none !important;
    box-shadow: none !important;
}

.mes_reasoning_header .thinking-icon,
.mes_reasoning_header .icon-svg,
.mes_reasoning_arrow {
    display: none !important;
}

.mes_reasoning_header::before {
    content: none !important;
    display: none !important;
}

.mes_reasoning_header_title {
    display: block !important;
    font-size: 0 !important;
    color: transparent !important;
    font-weight: 400 !important;
    margin: 0 !important;
    background: transparent !important;
    position: relative !important;
    transition: opacity 0.35s ease, transform 0.35s ease, filter 0.35s ease !important;
}

.mes_reasoning_header_title::before {
    content: attr(data-custom-title) !important;
    display: block !important;
    width: 100% !important;
    max-width: 100% !important;
    white-space: nowrap !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    text-align: left !important;
    vertical-align: bottom !important;
    font-family: "Palatino Linotype", "Book Antiqua", Palatino, "Kaiti SC", "STKaiti", "KaiTi", "SimSun", serif !important;
    font-size: 0.96rem !important;
    font-weight: 600 !important;
    letter-spacing: 0.12em !important;
    padding-left: 0.12em !important;
    color: rgba(181, 144, 73, 0.78) !important;
    text-shadow: none !important;
}

.mes_reasoning_header_title::after {
    content: "" !important;
    position: absolute !important;
    left: -9px !important;
    top: 50% !important;
    width: 34px !important;
    height: 34px !important;
    transform: translateY(-50%) !important;
    background: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48' fill='none' stroke='%23745c37' stroke-width='1.2' stroke-linecap='round' stroke-linejoin='round'><path d='M24 6c5 7 11 10 18 10-2 13-7 21-18 28C13 37 8 29 6 16c7 0 13-3 18-10Z'/><path d='M24 14v20'/><path d='M16 21c5 2 11 2 16 0'/><path d='M18 29c4 2 8 2 12 0'/></svg>") no-repeat center / contain !important;
    opacity: 0.16 !important;
    pointer-events: none !important;
    z-index: -1 !important;
}

.mes[data-reasoning-state="thinking"] .mes_reasoning_header_title::before {
    background-image: linear-gradient(90deg, rgba(168, 133, 66, 0.76) 0%, rgba(208, 188, 140, 0.88) 50%, rgba(168, 133, 66, 0.76) 100%) !important;
    background-size: 170% 100% !important;
    background-clip: text !important;
    -webkit-background-clip: text !important;
    color: transparent !important;
    -webkit-text-fill-color: transparent !important;
    animation: qqz-gold-shimmer 3.6s linear infinite, qqz-title-pulse 3.2s ease-in-out infinite !important;
}

.mes[data-reasoning-state="thinking"] .mes_reasoning_header_title::after {
    opacity: 0.18 !important;
    animation: qqz-line-breathe 2.8s ease-in-out infinite !important;
}

.mes[data-reasoning-state="done"] .mes_reasoning_header_title::before {
    background: none !important;
    color: rgba(176, 140, 72, 0.74) !important;
    -webkit-text-fill-color: initial !important;
    text-shadow: none !important;
}

.mes_reasoning_header_title[data-animating="true"] {
    opacity: 0 !important;
    transform: translateY(4px) !important;
    filter: blur(4px) !important;
}

.qqz_reasoning_tp_meta {
    position: relative !important;
    display: flex !important;
    flex-direction: column !important;
    align-items: flex-start !important;
    gap: 3px !important;
    width: min(72vw, 760px) !important;
    max-width: 100% !important;
    margin-top: 5px !important;
    padding: 4px 10px 4px 18px !important;
    background:
        radial-gradient(ellipse at 8% 22%, rgba(86, 64, 36, 0.042) 0%, transparent 34%),
        radial-gradient(ellipse at 34% 76%, rgba(255, 255, 255, 0.008) 0%, transparent 26%),
        linear-gradient(137deg, rgba(255, 255, 255, 0.008) 0%, transparent 34%, rgba(0, 0, 0, 0.035) 100%) !important;
}

.qqz_reasoning_tp_meta::before {
    content: "" !important;
    position: absolute !important;
    left: 2px !important;
    top: 4px !important;
    bottom: 4px !important;
    width: 11px !important;
    opacity: 0.34 !important;
    background: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 18 92' fill='none' stroke='%235d5347' stroke-width='1.1' stroke-linecap='round' stroke-linejoin='round'><path d='M9 5c1.6 9-1.6 16 0 25 1.6 9-1.6 16 0 25 1.6 9-1.6 16 0 31'/><path d='M9 25c-2 2-3.5 4-4 7'/><path d='M9 50c2 2 3.5 4 4 7'/><path d='M9 73c-2 2-3.5 4-4 7'/></svg>") no-repeat center / contain !important;
    pointer-events: none !important;
}

.qqz_reasoning_tp_meta[hidden] {
    display: none !important;
}

.qqz_reasoning_tp_line {
    position: relative !important;
    display: grid !important;
    grid-template-columns: 4.5em minmax(0, 1fr) !important;
    align-items: center !important;
    column-gap: 10px !important;
    width: 100% !important;
    min-width: 0 !important;
    padding: 3px 0 !important;
    line-height: 1.34 !important;
    color: var(--qqz-text-dim) !important;
    font-family: "Noto Serif SC", "Source Han Serif SC", "STSong", "SimSun", serif !important;
    font-size: 0.68rem !important;
    letter-spacing: 0.02em !important;
    opacity: 0.96 !important;
}

.qqz_reasoning_tp_line::after {
    content: none !important;
    display: none !important;
}

.qqz_reasoning_tp_line:last-child::after {
    display: none !important;
}

.qqz_reasoning_tp_line[hidden] {
    display: none !important;
}

.qqz_reasoning_tp_label {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: flex-start !important;
    gap: 0.4em !important;
    min-width: 3.8em !important;
    color: rgba(160, 163, 169, 0.62) !important;
    font-size: 0.64rem !important;
    letter-spacing: 0.08em !important;
    white-space: nowrap !important;
}

.qqz_reasoning_tp_label::before {
    content: "" !important;
    display: inline-block !important;
    width: 11px !important;
    height: 11px !important;
    flex: none !important;
    background-color: rgba(154, 158, 166, 0.66) !important;
    background-repeat: no-repeat !important;
    background-position: center !important;
    background-size: contain !important;
}

.qqz_reasoning_tp_line--time .qqz_reasoning_tp_label::before {
    -webkit-mask-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><circle cx='8' cy='8' r='5.25'/><path d='M8 4.8v3.5l2.4 1.4'/></svg>") !important;
    mask-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><circle cx='8' cy='8' r='5.25'/><path d='M8 4.8v3.5l2.4 1.4'/></svg>") !important;
}

.qqz_reasoning_tp_line--location .qqz_reasoning_tp_label::before {
    -webkit-mask-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><path d='M8 13.2s-3.4-3.55-3.4-6.2A3.4 3.4 0 0 1 8 3.6 3.4 3.4 0 0 1 11.4 7c0 2.65-3.4 6.2-3.4 6.2Z'/><circle cx='8' cy='7' r='1.2'/></svg>") !important;
    mask-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><path d='M8 13.2s-3.4-3.55-3.4-6.2A3.4 3.4 0 0 1 8 3.6 3.4 3.4 0 0 1 11.4 7c0 2.65-3.4 6.2-3.4 6.2Z'/><circle cx='8' cy='7' r='1.2'/></svg>") !important;
    background-color: rgba(146, 158, 168, 0.64) !important;
}

.qqz_reasoning_tp_line--weather .qqz_reasoning_tp_label::before {
    -webkit-mask-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><path d='M4.6 11.2h6.15a2.15 2.15 0 0 0 .2-4.3 3.35 3.35 0 0 0-6.24-.95A2.42 2.42 0 0 0 4.6 11.2Z'/></svg>") !important;
    mask-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><path d='M4.6 11.2h6.15a2.15 2.15 0 0 0 .2-4.3 3.35 3.35 0 0 0-6.24-.95A2.42 2.42 0 0 0 4.6 11.2Z'/></svg>") !important;
    background-color: rgba(168, 156, 136, 0.58) !important;
}

.qqz_reasoning_tp_value {
    display: block !important;
    min-width: 0 !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    white-space: nowrap !important;
    color: rgba(214, 202, 176, 0.75) !important;
}

@media (max-width: 760px) {
    .mes_reasoning_header_block {
        padding-right: 82px !important;
    }

    .mes_reasoning_header {
        width: 100% !important;
    }

    .qqz_reasoning_tp_meta {
        width: calc(100% + 74px) !important;
        max-width: none !important;
        margin-right: -74px !important;
        padding: 5px 8px 5px 16px !important;
        gap: 4px !important;
    }

    .qqz_reasoning_tp_line {
        grid-template-columns: 4em minmax(0, 1fr) !important;
        align-items: start !important;
        column-gap: 8px !important;
        line-height: 1.42 !important;
    }

    .qqz_reasoning_tp_label {
        padding-top: 0.08em !important;
    }

    .qqz_reasoning_tp_value {
        overflow: visible !important;
        text-overflow: clip !important;
        white-space: normal !important;
        overflow-wrap: anywhere !important;
        word-break: break-word !important;
        line-height: 1.46 !important;
    }

    .mes_reasoning_actions {
        top: 14px !important;
        transform: translateX(10px) !important;
    }

    .mes_reasoning_summary:hover .mes_reasoning_actions {
        transform: translateX(0) !important;
    }
}

.qqz_reasoning_tp_line--time .qqz_reasoning_tp_value {
    color: rgba(208, 197, 174, 0.78) !important;
}

.qqz_reasoning_tp_line--location .qqz_reasoning_tp_value {
    color: rgba(189, 191, 196, 0.72) !important;
}

.qqz_reasoning_tp_line--weather .qqz_reasoning_tp_value {
    color: rgba(188, 181, 168, 0.68) !important;
}

.mes_reasoning_actions {
    position: absolute !important;
    right: 4px !important;
    top: 50% !important;
    display: flex !important;
    flex-direction: row !important;
    flex-wrap: nowrap !important;
    gap: 8px !important;
    width: auto !important;
    flex: none !important;
    opacity: 0 !important;
    transform: translateY(-50%) translateX(10px) !important;
    transition: opacity 0.25s ease, transform 0.25s ease !important;
    pointer-events: none !important;
    background: transparent !important;
    z-index: 2 !important;
}

.mes_reasoning_summary:hover .mes_reasoning_actions {
    opacity: 1 !important;
    transform: translateY(-50%) translateX(0) !important;
    pointer-events: auto !important;
}

.mes_reasoning_actions button {
    color: var(--qqz-text-sec) !important;
    background: rgba(120, 92, 36, 0.026) !important;
    border: 1px solid rgba(120, 92, 36, 0.11) !important;
    border-radius: 2px !important;
    opacity: 0.82 !important;
    transition: all 0.28s ease !important;
    font-size: 0.79rem !important;
    cursor: pointer !important;
    padding: 2px 7px !important;
    box-shadow: none !important;
}

.mes_reasoning_actions button:hover {
    opacity: 0.96 !important;
    color: rgba(200, 181, 140, 0.82) !important;
    background: rgba(120, 92, 36, 0.05) !important;
    border-color: rgba(167, 132, 67, 0.18) !important;
    transform: translateY(-1px) !important;
    box-shadow: none !important;
}

.mes_reasoning,
.qqz_reasoning_stream {
    margin: 0 !important;
    padding: 13px 20px 15px !important;
    border-top: 1px solid rgba(77, 57, 29, 0.26) !important;
    border-left: 1px solid rgba(93, 68, 35, 0.18) !important;
    color: var(--qqz-text-main) !important;
    font-family: "Noto Serif SC", "Source Han Serif SC", "STSong", "SimSun", serif !important;
    font-size: 0.93em !important;
    line-height: 1.92 !important;
    letter-spacing: 0.035em !important;
    background:
        radial-gradient(ellipse at 91% 18%, rgba(82, 61, 34, 0.03) 0%, transparent 28%),
        radial-gradient(circle at 33% 72%, rgba(255, 255, 255, 0.008) 0 1px, transparent 1px 5px),
        linear-gradient(147deg, rgba(255, 255, 255, 0.007) 0%, transparent 32%, rgba(0, 0, 0, 0.08) 76%, transparent 100%),
        linear-gradient(180deg, rgba(255, 255, 255, 0.006) 0%, rgba(255, 255, 255, 0.002) 100%) !important;
    box-shadow: inset 0 12px 18px rgba(255, 244, 214, 0.008), inset 0 -18px 24px rgba(0, 0, 0, 0.18) !important;
    max-height: 400px;
    overflow-y: auto;
    text-align: justify !important;
    scrollbar-gutter: stable !important;
    scrollbar-width: thin;
    scrollbar-color: rgba(120, 92, 36, 0.22) rgba(255, 255, 255, 0.012);
}

.mes_reasoning::-webkit-scrollbar,
.qqz_reasoning_stream::-webkit-scrollbar {
    width: 8px;
}

.mes_reasoning::-webkit-scrollbar-track,
.qqz_reasoning_stream::-webkit-scrollbar-track {
    background: rgba(255, 255, 255, 0.03);
}

.mes_reasoning::-webkit-scrollbar-thumb,
.qqz_reasoning_stream::-webkit-scrollbar-thumb {
    background: rgba(185, 145, 60, 0.32);
    border-radius: 999px;
}

.mes_reasoning_details[open] .mes_reasoning,
.mes_reasoning_details[open] .qqz_reasoning_stream {
    animation: qqz-codex-reveal 0.32s cubic-bezier(0.16, 1, 0.3, 1) forwards !important;
    transform-origin: top !important;
}

.mes[data-is-thinking="true"] .mes_reasoning_details[open] .mes_reasoning,
.mes[data-is-thinking="true"] .mes_reasoning_details[open] .qqz_reasoning_stream,
.mes_reasoning_details[data-state="thinking"][open] .mes_reasoning,
.mes_reasoning_details[data-state="thinking"][open] .qqz_reasoning_stream {
    animation: none !important;
    transform: none !important;
    filter: none !important;
}

.mes[data-is-thinking="true"] .mes_text {
    display: none !important;
}

body .mes[data-qqz-reasoning-streaming="true"] .mes_reasoning_details {
    display: block !important;
}

.mes[data-qqz-reasoning-streaming="true"] .mes_reasoning {
    display: none !important;
}

.qqz_reasoning_stream {
    white-space: pre-wrap !important;
    overflow-wrap: anywhere !important;
    word-break: break-word !important;
}

.mes_reasoning ul,
.mes_reasoning ol {
    padding-left: 1.8em !important;
    margin-top: 0.8em !important;
    margin-bottom: 0.8em !important;
}

.mes_reasoning li {
    margin-bottom: 0.6em !important;
}

.mes_reasoning blockquote {
    margin: 0.9em 0 !important;
    padding: 0.45em 0 0.45em 1em !important;
    border-left: 1px solid rgba(128, 98, 38, 0.32) !important;
    background: rgba(150, 116, 46, 0.03) !important;
    color: var(--qqz-text-main) !important;
}

.mes_reasoning p {
    margin-top: 0.8em !important;
    margin-bottom: 0.8em !important;
}

.mes_reasoning > *:first-child {
    margin-top: 0 !important;
}

.mes_reasoning > *:last-child {
    margin-bottom: 0 !important;
}

@keyframes qqz-codex-breathe {
    0%, 100% {
        box-shadow:
            0 1px 8px rgba(0, 0, 0, 0.42),
            0 0 0 1px rgba(128, 98, 38, 0.05),
            inset 0 1px 0 rgba(255, 244, 214, 0.02);
    }
    50% {
        box-shadow:
            0 1px 10px rgba(0, 0, 0, 0.48),
            0 0 0 1px rgba(150, 116, 46, 0.1),
            inset 0 1px 0 rgba(255, 244, 214, 0.035);
    }
}

@keyframes qqz-gold-shimmer {
    0% { background-position: 100% 0; }
    100% { background-position: -100% 0; }
}

@keyframes qqz-title-pulse {
    0%, 100% { opacity: 0.9; }
    50% { opacity: 1; }
}

@keyframes qqz-line-breathe {
    0%, 100% { opacity: 0.58; transform: scaleX(0.96); }
    50% { opacity: 1; transform: scaleX(1); }
}

@keyframes qqz-codex-reveal {
    0% { opacity: 0; transform: translateY(-10px); filter: blur(2px); }
    100% { opacity: 1; transform: translateY(0); filter: blur(0); }
}
`;

  /*
   * 视觉覆盖层与解析逻辑分离：保留成熟的原生 DOM/流式兼容规则，
   * 仅在层叠末端更新主题、响应式布局和低成本动效。
   */
  const REASONING_THEME_CSS = String.raw`
:root,
#chat {
    --qqz-night-0: #070a0f;
    --qqz-night-1: #0b0f16;
    --qqz-gold: #b99559;
    --qqz-gold-bright: #d3bb8a;
    --qqz-gold-line: rgba(185, 149, 89, 0.28);
    --qqz-text-main: #ded7c8;
    --qqz-text-soft: #b9b1a2;
    --qqz-text-muted: #8f8b84;
    --qqz-display-font: "Palatino Linotype", "Book Antiqua", Palatino, "Kaiti SC", "STKaiti", "KaiTi", serif;
    --qqz-reading-font: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif;
}

.mes_reasoning_details {
    position: relative !important;
    isolation: isolate !important;
    box-sizing: border-box !important;
    width: 100% !important;
    min-width: 0 !important;
    margin: 8px 0 10px !important;
    overflow: hidden !important;
    color-scheme: dark !important;
    color: var(--qqz-text-main) !important;
    background-color: var(--qqz-night-0) !important;
    background-image:
        radial-gradient(120% 150% at 0% 0%, rgba(117, 92, 51, 0.11) 0%, transparent 46%),
        linear-gradient(148deg, var(--qqz-night-1) 0%, var(--qqz-night-0) 58%, #090c12 100%) !important;
    border: 1px solid rgba(157, 126, 74, 0.32) !important;
    border-radius: 10px !important;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 244, 218, 0.035) !important;
    animation: none !important;
    transition: border-color 0.22s ease !important;
}

.mes_reasoning_details::before,
.mes_reasoning_details::after {
    content: "" !important;
    position: absolute !important;
    pointer-events: none !important;
}

.mes_reasoning_details::before {
    z-index: 0 !important;
    inset: auto !important;
    top: 0 !important;
    left: 18px !important;
    width: min(32%, 180px) !important;
    height: 1px !important;
    opacity: 1 !important;
    background: linear-gradient(90deg, transparent, rgba(215, 183, 121, 0.58), transparent) !important;
}

.mes_reasoning_details::after {
    z-index: 0 !important;
    inset: auto 13px 10px auto !important;
    width: 48px !important;
    height: 48px !important;
    opacity: 0.055 !important;
    background: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64' fill='none' stroke='%23c5a46a' stroke-width='1.15' stroke-linecap='round' stroke-linejoin='round'><circle cx='32' cy='32' r='22'/><path d='M32 5v10M32 49v10M5 32h10M49 32h10'/><path d='m32 17 5 10 10 5-10 5-5 10-5-10-10-5 10-5 5-10Z'/><circle cx='32' cy='32' r='3'/></svg>") no-repeat center / contain !important;
}

.mes_reasoning_details[data-state="thinking"] {
    border-color: rgba(187, 149, 83, 0.42) !important;
    animation: none !important;
}

.mes_reasoning_summary {
    position: relative !important;
    z-index: 2 !important;
    display: grid !important;
    grid-template-columns: minmax(0, 1fr) auto 32px !important;
    align-items: start !important;
    column-gap: 5px !important;
    box-sizing: border-box !important;
    width: 100% !important;
    min-width: 0 !important;
    min-height: 54px !important;
    margin: 0 !important;
    padding: 11px 14px !important;
    cursor: pointer !important;
    list-style: none !important;
    user-select: none !important;
    -webkit-user-select: none !important;
    -webkit-tap-highlight-color: transparent !important;
    touch-action: manipulation !important;
    color: inherit !important;
    background-color: rgba(255, 255, 255, 0.012) !important;
    background-image: linear-gradient(90deg, rgba(185, 149, 89, 0.035), transparent 48%) !important;
    border: 0 !important;
    box-shadow: inset 0 -1px 0 rgba(185, 149, 89, 0.16) !important;
    outline: none !important;
    transition: background-color 0.18s ease, box-shadow 0.18s ease !important;
}

.mes_reasoning_summary::-webkit-details-marker,
.mes_reasoning_summary::marker {
    display: none !important;
    content: "" !important;
}

.mes_reasoning_summary:focus {
    outline: 2px solid rgba(211, 187, 138, 0.72) !important;
    outline-offset: -3px !important;
}

.mes_reasoning_summary:focus:not(:focus-visible) {
    outline: none !important;
}

.mes_reasoning_summary:focus-visible {
    outline: 2px solid rgba(211, 187, 138, 0.72) !important;
    outline-offset: -3px !important;
}

.mes_reasoning_details[open] > .mes_reasoning_summary {
    background-color: rgba(185, 149, 89, 0.026) !important;
    box-shadow: inset 0 -1px 0 rgba(185, 149, 89, 0.24) !important;
}

.mes_reasoning_header_block {
    position: relative !important;
    display: contents !important;
    box-sizing: border-box !important;
    grid-column: 1 !important;
    width: auto !important;
    min-width: 0 !important;
    min-height: 32px !important;
    margin: 0 !important;
    padding: 0 !important;
    background: transparent !important;
}

.mes_reasoning_header {
    position: relative !important;
    z-index: 1 !important;
    display: contents !important;
    grid-template-columns: minmax(0, 1fr) 26px !important;
    align-items: center !important;
    gap: 0 8px !important;
    box-sizing: border-box !important;
    width: 100% !important;
    min-width: 0 !important;
    min-height: 32px !important;
    margin: 0 !important;
    padding: 0 !important;
    background: transparent !important;
    border: 0 !important;
    box-shadow: none !important;
}

.mes_reasoning_header .thinking-icon,
.mes_reasoning_header .icon-svg {
    display: none !important;
}

.mes_reasoning_header_title {
    position: relative !important;
    display: block !important;
    grid-column: 1 !important;
    grid-row: 1 !important;
    align-self: center !important;
    min-width: 0 !important;
    margin: 0 !important;
    color: transparent !important;
    background: transparent !important;
    font-size: 0 !important;
    font-weight: 400 !important;
    filter: none !important;
    transition: opacity 0.2s ease, transform 0.2s ease !important;
}

.mes_reasoning_header_title::before {
    content: attr(data-custom-title) !important;
    display: block !important;
    box-sizing: border-box !important;
    width: 100% !important;
    max-width: 100% !important;
    overflow: hidden !important;
    padding-left: 29px !important;
    color: var(--qqz-gold) !important;
    -webkit-text-fill-color: currentColor !important;
    background: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23b99559' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'><path d='M19.5 3.5c-5.6.4-10 3.2-12.3 7.5-1.1 2.1-1.5 4.3-1.6 6.5 2.2-.2 4.4-.8 6.4-2 4.2-2.4 6.8-6.6 7.5-12Z'/><path d='M5 20c2.5-4.2 5.8-7.5 10.1-10.1'/><path d='M7.8 15.8H4.6M11.4 11.8H8.1'/></svg>") no-repeat left center / 19px 19px !important;
    font-family: var(--qqz-display-font) !important;
    font-size: 0.97rem !important;
    font-weight: 600 !important;
    line-height: 1.55 !important;
    letter-spacing: 0.14em !important;
    text-align: left !important;
    text-overflow: ellipsis !important;
    text-shadow: 0 1px 10px rgba(185, 149, 89, 0.08) !important;
    white-space: nowrap !important;
    animation: none !important;
}

.mes_reasoning_header_title::after {
    content: none !important;
    display: none !important;
}

.mes[data-reasoning-state="thinking"] .mes_reasoning_header_title::before,
.mes[data-reasoning-state="done"] .mes_reasoning_header_title::before {
    color: var(--qqz-gold-bright) !important;
    background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23d3bb8a' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'><path d='M19.5 3.5c-5.6.4-10 3.2-12.3 7.5-1.1 2.1-1.5 4.3-1.6 6.5 2.2-.2 4.4-.8 6.4-2 4.2-2.4 6.8-6.6 7.5-12Z'/><path d='M5 20c2.5-4.2 5.8-7.5 10.1-10.1'/><path d='M7.8 15.8H4.6M11.4 11.8H8.1'/></svg>") !important;
    background-repeat: no-repeat !important;
    background-position: left center !important;
    background-size: 20px 20px !important;
    -webkit-text-fill-color: currentColor !important;
    animation: none !important;
}

.mes[data-reasoning-state="done"] .mes_reasoning_header_title::before {
    color: var(--qqz-gold) !important;
}

.mes[data-reasoning-state="thinking"] .mes_reasoning_header_title::after {
    animation: qqz-status-pulse 2.4s ease-in-out infinite !important;
}

.mes_reasoning_header_title[data-animating="true"] {
    opacity: 0 !important;
    transform: translateY(3px) !important;
    filter: none !important;
}

.mes_reasoning_arrow {
    /* Clear the host's absolute vertical centering before joining the title row. */
    position: static !important;
    inset: auto !important;
    display: grid !important;
    grid-column: 3 !important;
    grid-row: 1 !important;
    align-self: center !important;
    place-items: center !important;
    box-sizing: border-box !important;
    width: 32px !important;
    height: 32px !important;
    margin: 0 !important;
    padding: 0 !important;
    color: rgba(205, 181, 135, 0.68) !important;
    background: transparent !important;
    border: 0 !important;
    border-radius: 6px !important;
    font-size: 0.66rem !important;
    line-height: 1 !important;
    opacity: 0.88 !important;
    transform: rotate(180deg) !important;
    transition: transform 0.2s ease, color 0.18s ease, background-color 0.18s ease !important;
}

.mes_reasoning_details[open] .mes_reasoning_arrow {
    color: var(--qqz-gold-bright) !important;
    background-color: rgba(185, 149, 89, 0.075) !important;
    transform: rotate(0deg) !important;
}
.qqz_reasoning_tp_meta {
    position: relative !important;
    display: flex !important;
    grid-column: 1 / -1 !important;
    grid-row: 2 !important;
    flex-direction: column !important;
    align-items: stretch !important;
    gap: 1px !important;
    box-sizing: border-box !important;
    width: 100% !important;
    max-width: 100% !important;
    min-width: 0 !important;
    margin: 7px 0 0 !important;
    padding: 6px 10px 6px 13px !important;
    overflow: hidden !important;
    background: rgba(255, 255, 255, 0.012) !important;
    border: 1px solid rgba(185, 149, 89, 0.09) !important;
    border-left-color: rgba(185, 149, 89, 0.36) !important;
    border-radius: 0 6px 6px 0 !important;
}

.qqz_reasoning_tp_meta::before {
    content: none !important;
    display: none !important;
}

.qqz_reasoning_tp_meta[hidden],
.qqz_reasoning_tp_line[hidden] {
    display: none !important;
}

.qqz_reasoning_tp_line {
    position: relative !important;
    display: grid !important;
    grid-template-columns: 4.8em minmax(0, 1fr) !important;
    align-items: start !important;
    column-gap: 10px !important;
    box-sizing: border-box !important;
    width: 100% !important;
    min-width: 0 !important;
    padding: 2px 0 !important;
    color: var(--qqz-text-muted) !important;
    font-family: var(--qqz-reading-font) !important;
    font-size: 0.69rem !important;
    line-height: 1.48 !important;
    letter-spacing: 0.025em !important;
    opacity: 1 !important;
}

.qqz_reasoning_tp_line::after {
    content: none !important;
    display: none !important;
}

.qqz_reasoning_tp_label {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: flex-start !important;
    gap: 0.55em !important;
    min-width: 0 !important;
    padding-top: 0.02em !important;
    color: rgba(164, 166, 169, 0.72) !important;
    font-size: 0.64rem !important;
    letter-spacing: 0.1em !important;
    white-space: nowrap !important;
}

.qqz_reasoning_tp_label::before {
    content: "" !important;
    display: inline-block !important;
    flex: none !important;
    box-sizing: border-box !important;
    width: 8px !important;
    height: 8px !important;
    background: transparent !important;
    border: 1px solid rgba(174, 160, 137, 0.68) !important;
    transform: rotate(45deg) !important;
}

@supports ((mask-image: linear-gradient(#000, #000)) or (-webkit-mask-image: linear-gradient(#000, #000))) {
    .qqz_reasoning_tp_label::before {
        width: 12px !important;
        height: 12px !important;
        border: 0 !important;
        background-color: rgba(174, 160, 137, 0.72) !important;
        transform: none !important;
    }

    .qqz_reasoning_tp_line--time .qqz_reasoning_tp_label::before {
        -webkit-mask: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.45' stroke-linecap='round' stroke-linejoin='round'><circle cx='8' cy='8' r='5.25'/><path d='M8 4.8v3.5l2.4 1.4'/></svg>") no-repeat center / contain !important;
        mask: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.45' stroke-linecap='round' stroke-linejoin='round'><circle cx='8' cy='8' r='5.25'/><path d='M8 4.8v3.5l2.4 1.4'/></svg>") no-repeat center / contain !important;
    }

    .qqz_reasoning_tp_line--location .qqz_reasoning_tp_label::before {
        -webkit-mask: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.45' stroke-linecap='round' stroke-linejoin='round'><path d='M8 13.2s-3.4-3.55-3.4-6.2A3.4 3.4 0 0 1 8 3.6 3.4 3.4 0 0 1 11.4 7c0 2.65-3.4 6.2-3.4 6.2Z'/><circle cx='8' cy='7' r='1.2'/></svg>") no-repeat center / contain !important;
        mask: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.45' stroke-linecap='round' stroke-linejoin='round'><path d='M8 13.2s-3.4-3.55-3.4-6.2A3.4 3.4 0 0 1 8 3.6 3.4 3.4 0 0 1 11.4 7c0 2.65-3.4 6.2-3.4 6.2Z'/><circle cx='8' cy='7' r='1.2'/></svg>") no-repeat center / contain !important;
        background-color: rgba(157, 169, 181, 0.72) !important;
    }

    .qqz_reasoning_tp_line--weather .qqz_reasoning_tp_label::before {
        -webkit-mask: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.45' stroke-linecap='round' stroke-linejoin='round'><path d='M4.6 11.2h6.15a2.15 2.15 0 0 0 .2-4.3 3.35 3.35 0 0 0-6.24-.95A2.42 2.42 0 0 0 4.6 11.2Z'/></svg>") no-repeat center / contain !important;
        mask: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.45' stroke-linecap='round' stroke-linejoin='round'><path d='M4.6 11.2h6.15a2.15 2.15 0 0 0 .2-4.3 3.35 3.35 0 0 0-6.24-.95A2.42 2.42 0 0 0 4.6 11.2Z'/></svg>") no-repeat center / contain !important;
        background-color: rgba(178, 168, 148, 0.7) !important;
    }
}

.qqz_reasoning_tp_value {
    display: block !important;
    min-width: 0 !important;
    overflow: visible !important;
    color: rgba(218, 209, 190, 0.8) !important;
    line-height: 1.48 !important;
    overflow-wrap: anywhere !important;
    text-overflow: clip !important;
    white-space: normal !important;
    word-break: break-word !important;
}

.qqz_reasoning_tp_line--location .qqz_reasoning_tp_value {
    color: rgba(195, 202, 211, 0.8) !important;
}

.qqz_reasoning_tp_line--weather .qqz_reasoning_tp_value {
    color: rgba(202, 196, 184, 0.76) !important;
}

.mes_reasoning_actions,
.mes_reasoning_summary:hover .mes_reasoning_actions {
    position: relative !important;
    z-index: 3 !important;
    top: auto !important;
    right: auto !important;
    grid-column: 2 !important;
    grid-row: 1 !important;
    align-self: center !important;
    display: flex !important;
    flex: none !important;
    flex-flow: row nowrap !important;
    align-items: center !important;
    gap: 4px !important;
    width: auto !important;
    margin: 0 !important;
    padding: 0 !important;
    opacity: 0.7 !important;
    pointer-events: auto !important;
    transform: none !important;
    background: transparent !important;
    transition: opacity 0.18s ease, transform 0.18s ease !important;
}

.mes_reasoning_actions > .mes_reasoning_close_all {
    display: none !important;
}

.mes_reasoning_actions > .mes_button,
.mes_reasoning_actions > .menu_button,
.mes_reasoning_actions button {
    box-sizing: border-box !important;
    width: 26px !important;
    min-width: 26px !important;
    height: 26px !important;
    min-height: 26px !important;
    margin: 0 !important;
    padding: 0 !important;
    color: rgba(199, 181, 146, 0.72) !important;
    background-color: rgba(185, 149, 89, 0.035) !important;
    border: 1px solid rgba(185, 149, 89, 0.14) !important;
    border-radius: 6px !important;
    box-shadow: none !important;
    font-size: 0.75rem !important;
    line-height: 24px !important;
    text-align: center !important;
    opacity: 1 !important;
    cursor: pointer !important;
    transition: color 0.16s ease, background-color 0.16s ease, border-color 0.16s ease, transform 0.16s ease !important;
}

.mes_reasoning_actions > .mes_button:hover,
.mes_reasoning_actions > .menu_button:hover,
.mes_reasoning_actions button:hover {
    color: var(--qqz-gold-bright) !important;
    background-color: rgba(185, 149, 89, 0.09) !important;
    border-color: rgba(185, 149, 89, 0.3) !important;
    transform: translateY(-1px) !important;
}

.mes_reasoning,
.qqz_reasoning_stream {
    position: relative !important;
    z-index: 1 !important;
    box-sizing: border-box !important;
    width: 100% !important;
    min-width: 0 !important;
    max-height: 420px !important;
    max-height: min(46vh, 420px) !important;
    margin: 0 !important;
    padding: 16px 20px 18px !important;
    overflow-x: hidden !important;
    overflow-y: auto !important;
    -webkit-overflow-scrolling: touch !important;
    overflow-anchor: none !important;
    color: var(--qqz-text-main) !important;
    background-color: rgba(5, 8, 13, 0.36) !important;
    background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.008), transparent 42%) !important;
    border: 0 !important;
    border-top: 0 !important;
    border-left: 0 !important;
    box-shadow: none !important;
    font-family: var(--qqz-reading-font) !important;
    font-size: 0.93em !important;
    font-weight: 400 !important;
    line-height: 1.82 !important;
    letter-spacing: 0.025em !important;
    text-align: left !important;
    scrollbar-color: rgba(185, 149, 89, 0.48) rgba(255, 255, 255, 0.025) !important;
    scrollbar-gutter: stable !important;
    scrollbar-width: thin !important;
}

.mes_reasoning::-webkit-scrollbar,
.qqz_reasoning_stream::-webkit-scrollbar {
    width: 10px !important;
    height: 10px !important;
}

.mes_reasoning::-webkit-scrollbar-track,
.qqz_reasoning_stream::-webkit-scrollbar-track {
    background: rgba(255, 255, 255, 0.018) !important;
}

.mes_reasoning::-webkit-scrollbar-thumb,
.qqz_reasoning_stream::-webkit-scrollbar-thumb {
    min-height: 32px !important;
    background: rgba(185, 149, 89, 0.42) !important;
    background-clip: padding-box !important;
    border: 2px solid transparent !important;
    border-radius: 999px !important;
}

.mes_reasoning::-webkit-scrollbar-thumb:hover,
.qqz_reasoning_stream::-webkit-scrollbar-thumb:hover {
    background: rgba(211, 187, 138, 0.58) !important;
    background-clip: padding-box !important;
}

.mes_reasoning_details[open] .mes_reasoning,
.mes_reasoning_details[open] .qqz_reasoning_stream {
    animation: qqz-content-reveal 0.24s cubic-bezier(0.2, 0.8, 0.2, 1) both !important;
    transform-origin: top !important;
}

.mes[data-is-thinking="true"] .mes_reasoning_details[open] .mes_reasoning,
.mes[data-is-thinking="true"] .mes_reasoning_details[open] .qqz_reasoning_stream,
.mes_reasoning_details[data-state="thinking"][open] .mes_reasoning,
.mes_reasoning_details[data-state="thinking"][open] .qqz_reasoning_stream {
    animation: none !important;
    transform: none !important;
    filter: none !important;
}

.mes[data-is-thinking="true"] .mes_text {
    display: none !important;
}

body .mes[data-qqz-reasoning-streaming="true"] .mes_reasoning_details {
    display: block !important;
}

.mes[data-qqz-reasoning-streaming="true"] .mes_reasoning {
    display: none !important;
}

.qqz_reasoning_stream {
    white-space: pre-wrap !important;
    overflow-wrap: anywhere !important;
    word-break: break-word !important;
}
.mes_reasoning p,
.qqz_reasoning_stream p {
    margin: 0.72em 0 !important;
}

.mes_reasoning h1,
.mes_reasoning h2,
.mes_reasoning h3,
.mes_reasoning h4,
.qqz_reasoning_stream h1,
.qqz_reasoning_stream h2,
.qqz_reasoning_stream h3,
.qqz_reasoning_stream h4 {
    margin: 1.15em 0 0.55em !important;
    color: var(--qqz-gold-bright) !important;
    font-family: var(--qqz-display-font) !important;
    font-weight: 600 !important;
    line-height: 1.45 !important;
    letter-spacing: 0.045em !important;
}

.mes_reasoning h1,
.qqz_reasoning_stream h1 {
    font-size: 1.16em !important;
}

.mes_reasoning h2,
.qqz_reasoning_stream h2 {
    font-size: 1.1em !important;
}

.mes_reasoning h3,
.mes_reasoning h4,
.qqz_reasoning_stream h3,
.qqz_reasoning_stream h4 {
    font-size: 1.02em !important;
}

.mes_reasoning ul,
.mes_reasoning ol,
.qqz_reasoning_stream ul,
.qqz_reasoning_stream ol {
    margin: 0.72em 0 !important;
    padding-left: 1.65em !important;
}

.mes_reasoning li,
.qqz_reasoning_stream li {
    margin: 0.34em 0 !important;
    padding-left: 0.15em !important;
}

.mes_reasoning li::marker,
.qqz_reasoning_stream li::marker {
    color: rgba(185, 149, 89, 0.76) !important;
}

.mes_reasoning blockquote,
.qqz_reasoning_stream blockquote {
    margin: 0.9em 0 !important;
    padding: 0.55em 0.85em !important;
    color: var(--qqz-text-soft) !important;
    background: rgba(185, 149, 89, 0.035) !important;
    border: 0 !important;
    border-left: 2px solid rgba(185, 149, 89, 0.46) !important;
}

.mes_reasoning strong,
.qqz_reasoning_stream strong {
    color: #ebe2ce !important;
    font-weight: 650 !important;
}

.mes_reasoning a,
.qqz_reasoning_stream a {
    color: var(--qqz-gold-bright) !important;
    text-decoration-color: rgba(211, 187, 138, 0.42) !important;
    text-underline-offset: 0.18em !important;
}

.mes_reasoning code,
.qqz_reasoning_stream code {
    padding: 0.12em 0.36em !important;
    color: #d8c6a3 !important;
    background: rgba(185, 149, 89, 0.065) !important;
    border: 1px solid rgba(185, 149, 89, 0.12) !important;
    border-radius: 4px !important;
    font-family: "Noto Sans Mono", Consolas, monospace !important;
    font-size: 0.9em !important;
}

.mes_reasoning pre,
.qqz_reasoning_stream pre {
    max-width: 100% !important;
    margin: 0.85em 0 !important;
    padding: 0.8em 0.9em !important;
    overflow-x: auto !important;
    color: #d8d1c3 !important;
    background: rgba(0, 0, 0, 0.24) !important;
    border: 1px solid rgba(185, 149, 89, 0.12) !important;
    border-radius: 6px !important;
}

.mes_reasoning pre code,
.qqz_reasoning_stream pre code {
    padding: 0 !important;
    background: transparent !important;
    border: 0 !important;
}

.mes_reasoning hr,
.qqz_reasoning_stream hr {
    height: 1px !important;
    margin: 1em 0 !important;
    background: linear-gradient(90deg, transparent, rgba(185, 149, 89, 0.3), transparent) !important;
    border: 0 !important;
}

.mes_reasoning > *:first-child,
.qqz_reasoning_stream > *:first-child {
    margin-top: 0 !important;
}

.mes_reasoning > *:last-child,
.qqz_reasoning_stream > *:last-child {
    margin-bottom: 0 !important;
}

.mes_reasoning_details .reasoning_edit_textarea {
    position: relative !important;
    z-index: 2 !important;
    box-sizing: border-box !important;
    width: calc(100% - 24px) !important;
    min-height: 160px !important;
    max-height: 520px !important;
    max-height: min(52vh, 520px) !important;
    margin: 12px !important;
    padding: 12px 14px !important;
    resize: vertical !important;
    color: var(--qqz-text-main) !important;
    caret-color: var(--qqz-gold-bright) !important;
    background: #080b10 !important;
    border: 1px solid rgba(185, 149, 89, 0.3) !important;
    border-radius: 7px !important;
    outline: none !important;
    font-family: var(--qqz-reading-font) !important;
    font-size: 0.9em !important;
    line-height: 1.7 !important;
    scrollbar-color: rgba(185, 149, 89, 0.46) rgba(255, 255, 255, 0.02) !important;
}

.mes_reasoning_details .reasoning_edit_textarea:focus {
    border-color: rgba(211, 187, 138, 0.64) !important;
    box-shadow: 0 0 0 2px rgba(185, 149, 89, 0.08) !important;
}

@media (hover: hover) and (pointer: fine) {
    .mes_reasoning_summary:hover {
        background-color: rgba(185, 149, 89, 0.045) !important;
    }

    .mes_reasoning_actions {
        opacity: 0.7 !important;
        pointer-events: auto !important;
        transform: none !important;
    }

    .mes_reasoning_summary:hover .mes_reasoning_actions,
    .mes_reasoning_summary:focus-within .mes_reasoning_actions {
        opacity: 1 !important;
        pointer-events: auto !important;
        transform: none !important;
    }
}

@media (max-width: 760px) {
    .mes_reasoning_details {
        margin: 7px 0 9px !important;
        border-radius: 9px !important;
        box-shadow: 0 5px 18px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 244, 218, 0.03) !important;
    }

    .mes_reasoning_summary {
        min-height: 52px !important;
        padding: 10px 11px !important;
    }

    .mes_reasoning_header_block {
        padding-right: 0 !important;
    }

    .qqz_reasoning_tp_meta {
        width: 100% !important;
        margin-right: 0 !important;
        padding: 6px 8px 6px 11px !important;
    }

    .qqz_reasoning_tp_line {
        grid-template-columns: 4.35em minmax(0, 1fr) !important;
        column-gap: 8px !important;
        font-size: 0.68rem !important;
        line-height: 1.5 !important;
    }

    .mes_reasoning_actions {
        top: auto !important;
        right: auto !important;
        gap: 4px !important;
    }

    .mes_reasoning_actions > .mes_button,
    .mes_reasoning_actions > .menu_button,
    .mes_reasoning_actions button {
        width: 26px !important;
        min-width: 26px !important;
        height: 26px !important;
        min-height: 26px !important;
        line-height: 24px !important;
    }

    .mes_reasoning,
    .qqz_reasoning_stream {
        max-height: 380px !important;
        max-height: min(44vh, 380px) !important;
        padding: 14px 15px 16px !important;
        font-size: 0.91em !important;
        line-height: 1.76 !important;
        letter-spacing: 0.018em !important;
    }
}

@media (max-width: 420px) {
    .mes_reasoning_header_block {
        padding-right: 0 !important;
    }

    .mes_reasoning_header_title::before {
        padding-left: 26px !important;
        background-size: 18px 18px !important;
        font-size: 0.92rem !important;
    }

    .mes_reasoning_header_title::after {
        left: 14px !important;
    }

    .qqz_reasoning_tp_meta {
        width: 100% !important;
        margin-right: 0 !important;
    }

    .qqz_reasoning_tp_line {
        grid-template-columns: 4.05em minmax(0, 1fr) !important;
        column-gap: 7px !important;
    }

    .mes_reasoning,
    .qqz_reasoning_stream {
        max-height: 340px !important;
        max-height: min(42vh, 340px) !important;
        padding: 13px 13px 15px !important;
    }
}

@media (max-height: 560px) {
    .mes_reasoning,
    .qqz_reasoning_stream {
        max-height: 42vh !important;
    }
}

@media (prefers-reduced-motion: reduce), (update: slow) {
    .mes_reasoning_details,
    .mes_reasoning_summary,
    .mes_reasoning_header_title,
    .mes_reasoning_header_title::after,
    .mes_reasoning_arrow,
    .mes_reasoning_actions,
    .mes_reasoning_actions > .mes_button,
    .mes_reasoning_actions > .menu_button,
    .mes_reasoning_actions button,
    .mes_reasoning_details[open] .mes_reasoning,
    .mes_reasoning_details[open] .qqz_reasoning_stream {
        animation: none !important;
        transition-duration: 0.01ms !important;
    }
}

@media (forced-colors: active) {
    .mes_reasoning_details,
    .mes_reasoning_summary,
    .mes_reasoning,
    .qqz_reasoning_stream,
    .qqz_reasoning_tp_meta,
    .mes_reasoning_details .reasoning_edit_textarea {
        color: CanvasText !important;
        background: Canvas !important;
        border-color: CanvasText !important;
        box-shadow: none !important;
    }

    .mes_reasoning_details::before,
    .mes_reasoning_details::after,
    .mes_reasoning_header_title::after,
    .qqz_reasoning_tp_label::before {
        display: none !important;
    }

    .mes_reasoning_header_title::before,
    .mes_reasoning_arrow,
    .mes_reasoning_actions > .mes_button,
    .mes_reasoning_actions > .menu_button,
    .mes_reasoning_actions button {
        color: ButtonText !important;
        background: ButtonFace !important;
        border-color: ButtonText !important;
    }
}

@keyframes qqz-status-pulse {
    0%, 100% { opacity: 0.45; transform: scale(0.85); }
    50% { opacity: 1; transform: scale(1.22); }
}

@keyframes qqz-content-reveal {
    from { opacity: 0; transform: translateY(-5px); }
    to { opacity: 1; transform: translateY(0); }
}
`;

  function log(...args) {
    if (!DEBUG) return;
    console.log('[ReasoningRegexStyler]', ...args);
  }

  function getTopDocument() {
    try {
      return window.top?.document || document;
    } catch {
      return document;
    }
  }

  /**
   * Run UI work on the visible top window. Firefox suspends requestAnimationFrame
   * inside Tavern Helper's display:none script iframe, so keep a timer fallback.
   */
  function scheduleUiFrame(callback) {
    let completed = false;
    const runOnce = () => {
      if (completed) return;
      completed = true;
      callback();
    };
    const fallbackId = setTimeout(runOnce, 50);

    try {
      const uiWindow = getTopDocument()?.defaultView;
      if (uiWindow && typeof uiWindow.requestAnimationFrame === 'function') {
        return uiWindow.requestAnimationFrame(() => {
          clearTimeout(fallbackId);
          runOnce();
        });
      }
    } catch (error) {
      log('Top-window animation frame unavailable; using timer fallback', error);
    }

    return fallbackId;
  }

  function getST() {
    if (typeof SillyTavern !== 'undefined') return SillyTavern;
    return null;
  }

  function getChatArray() {
    const st = getST();
    if (st && Array.isArray(st.chat)) return st.chat;
    if (Array.isArray(window.chat)) return window.chat;
    return null;
  }

  function updateBlock(messageId, message) {
    const st = getST();
    if (st && typeof st.updateMessageBlock === 'function') {
      st.updateMessageBlock(messageId, message);
      return;
    }
    if (typeof window.updateMessageBlock === 'function') {
      window.updateMessageBlock(messageId, message);
    }
  }

  function formatMessageForDom(messageId, message, text, isReasoning) {
    try {
      const st = getST();
      if (st && typeof st.messageFormatting === 'function') {
        return st.messageFormatting(
          text,
          String(message?.name || ''),
          Boolean(message?.is_system),
          false,
          messageId,
          undefined,
          isReasoning
        );
      }
    } catch (error) {
      log('Streaming message formatting failed; using plain text', error);
    }
    return null;
  }

  function syncReasoningStateDom(messageDom, state) {
    if (!messageDom) return;
    messageDom.classList.toggle('reasoning', state !== 'none');
    if (state === 'thinking') {
      messageDom.setAttribute('data-reasoning-state', 'thinking');
      messageDom.setAttribute('data-is-thinking', 'true');
    } else if (state === 'done') {
      messageDom.setAttribute('data-reasoning-state', 'done');
      messageDom.removeAttribute('data-is-thinking');
    } else {
      messageDom.removeAttribute('data-reasoning-state');
      messageDom.removeAttribute('data-is-thinking');
    }
  }

  const reasoningEditToggleGuardListeners = new Map();

  function syncReasoningContentDom(details, message) {
    if (!details) return;
    // 1.19 的标题点击和控件显隐读取此标记，不能仅依赖原生节点的非空占位。
    // 依据实际思维内容同步；旧版忽略此属性，仍沿用下方的非空占位逻辑。
    if (String(message?.extra?.reasoning ?? '').trim()) {
      details.setAttribute('data-has-content', 'true');
    } else {
      details.removeAttribute('data-has-content');
    }
  }

  /**
   * 酒馆用 document 级委托处理思维标题：消息编辑态下，每次标题点击都可能再次
   * 触发思维编辑按钮。消息节点又会在编辑/重绘时被替换，所以保护必须装在文档
   * 捕获阶段，不能依赖某一个旧 header 节点上的一次性监听器。
   */
  function bindReasoningEditToggleGuard(doc) {
    if (!doc?.addEventListener || reasoningEditToggleGuardListeners.has(doc)) return;

    const onClickCapture = (event) => {
      const target = event.target;
      if (typeof target?.closest !== 'function') return;

      const ownerMessage = target.closest('.mes');
      if (!ownerMessage?.querySelector?.('#curEditTextarea')) return;

      const editors = [...ownerMessage.querySelectorAll('.reasoning_edit_textarea')];
      const activeEditor = editors.find((editor) => editor === doc.activeElement) || editors.at(-1);
      if (editors.length > 1) {
        for (const editor of editors) {
          if (editor !== activeEditor) editor.remove();
        }
      }

      // 原生编辑按钮没有防重；已有编辑框时也拦住连续点击。
      if (target.closest('.mes_reasoning_edit') && activeEditor) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }

      const header = target.closest('.mes_reasoning_header');
      if (!header || !ownerMessage.contains(header)) return;
      const details = header.closest('.mes_reasoning_details');
      if (!details) return;

      // 首次从关闭态展开时保留酒馆原生行为：展开并创建唯一的思维编辑框。
      if (!activeEditor && !details.open) return;

      // 其余点击只切换当前 details，不再交给酒馆的委托编辑逻辑。
      event.preventDefault();
      event.stopImmediatePropagation();
      details.open = !details.open;
    };

    doc.addEventListener('click', onClickCapture, true);
    reasoningEditToggleGuardListeners.set(doc, onClickCapture);
  }

  function unbindReasoningEditToggleGuards() {
    for (const [doc, listener] of reasoningEditToggleGuardListeners) {
      doc.removeEventListener?.('click', listener, true);
    }
    reasoningEditToggleGuardListeners.clear();
  }

  /**
   * 流式阶段只更新已经存在的 reasoning 和正文节点，避免 updateMessageBlock
   * 反复重建消息。酒馆的消息模板会预建 reasoning 节点，只需同步显示状态。
   */
  function patchStreamingMessageDom(messageId, message, state) {
    const messageDom = findMessageDom(messageId);
    const reasoningDetailsDom = messageDom?.querySelector?.('.mes_reasoning_details');
    const nativeReasoningDom = reasoningDetailsDom?.querySelector?.('.mes_reasoning');
    if (!messageDom || !reasoningDetailsDom || !nativeReasoningDom) return false;

    messageDom.setAttribute('data-qqz-reasoning-streaming', 'true');
    syncReasoningStateDom(messageDom, state);
    reasoningDetailsDom.setAttribute('data-state', state);
    syncReasoningContentDom(reasoningDetailsDom, message);
    if (state === 'thinking' && getReasoningConfig().auto_expand) reasoningDetailsDom.open = true;

    // 酒馆会阻止打开原生 .mes_reasoning 为空的 details。流式正文显示在下方
    // 稳定节点中，因此给被隐藏的原生节点保留零宽占位，让手动展开/折叠正常工作。
    if (!nativeReasoningDom.hasChildNodes()) nativeReasoningDom.textContent = '\u200B';

    const reasoningTitleDom = messageDom.querySelector('.mes_reasoning_header_title');
    if (reasoningTitleDom) {
      reasoningTitleDom.textContent = FIXED_REASONING_TITLE;
      reasoningTitleDom.setAttribute('data-custom-title', FIXED_REASONING_TITLE);
      reasoningTitleDom.removeAttribute('data-animating');
    }

    let reasoningDom = reasoningDetailsDom.querySelector('.qqz_reasoning_stream');
    if (!reasoningDom) {
      reasoningDom = messageDom.ownerDocument.createElement('div');
      reasoningDom.className = 'qqz_reasoning_stream';
      nativeReasoningDom.insertAdjacentElement('afterend', reasoningDom);
    }

    const reasoning = String(message?.extra?.reasoning || '');
    const renderState = reasoningDom.dataset.qqzRenderState;
    if (reasoningDom.dataset.qqzReasoningRaw !== reasoning || renderState !== state) {
      const previousScrollTop = reasoningDom.scrollTop;
      const wasAtBottom = reasoningDom.scrollHeight <= reasoningDom.clientHeight
        || reasoningDom.scrollHeight - reasoningDom.scrollTop - reasoningDom.clientHeight < 8;

      if (state === 'thinking') {
        let textNode = reasoningDom.firstChild;
        if (!textNode || textNode.nodeType !== 3 || reasoningDom.childNodes.length !== 1) {
          textNode = messageDom.ownerDocument.createTextNode('');
          reasoningDom.replaceChildren(textNode);
        }
        if (textNode.nodeValue !== reasoning) textNode.nodeValue = reasoning;
      } else {
        const formatted = formatMessageForDom(messageId, message, reasoning, true);
        if (typeof formatted === 'string') reasoningDom.innerHTML = formatted;
        else reasoningDom.textContent = reasoning;
      }
      reasoningDom.dataset.qqzReasoningRaw = reasoning;
      reasoningDom.dataset.qqzRenderState = state;

      if (wasAtBottom) reasoningDom.scrollTop = reasoningDom.scrollHeight;
      else reasoningDom.scrollTop = Math.min(previousScrollTop, reasoningDom.scrollHeight);
    }

    if (state === 'done') {
      const messageTextDom = messageDom.querySelector?.('.mes_text');
      if (!messageTextDom) return false;
      const body = String(message?.extra?.display_text ?? message?.mes ?? '');
      if (messageTextDom.dataset.qqzMessageRaw !== body) {
        const formatted = formatMessageForDom(messageId, message, body, false);
        if (typeof formatted === 'string') messageTextDom.innerHTML = formatted;
        else messageTextDom.textContent = body;
        messageTextDom.dataset.qqzMessageRaw = body;
      }
    }

    return true;
  }

  function finalizeStreamingMessageDom(messageId, message) {
    const messageDom = findMessageDom(messageId);
    if (!messageDom) return;

    const reasoningDetailsDom = messageDom.querySelector('.mes_reasoning_details');
    const nativeReasoningDom = reasoningDetailsDom?.querySelector('.mes_reasoning');
    const streamingReasoningDom = reasoningDetailsDom?.querySelector('.qqz_reasoning_stream');
    syncReasoningContentDom(reasoningDetailsDom, message);
    if (nativeReasoningDom && streamingReasoningDom) {
      const reasoning = String(message?.extra?.reasoning || '');
      const formatted = formatMessageForDom(messageId, message, reasoning, true);
      if (typeof formatted === 'string') nativeReasoningDom.innerHTML = formatted;
      else nativeReasoningDom.textContent = reasoning;
      nativeReasoningDom.dataset.qqzReasoningRaw = reasoning;
      streamingReasoningDom.remove();
    }

    messageDom.removeAttribute('data-qqz-reasoning-streaming');
    if (message?.extra?.reasoning) syncReasoningStateDom(messageDom, 'done');
  }

  function injectStyleOnce(doc) {
    if (!doc || !doc.head) return;
    let style = doc.getElementById(STYLE_ID);
    if (!style) {
      style = doc.createElement('style');
      style.id = STYLE_ID;
      doc.head.appendChild(style);
      log('style created', { inTop: doc === getTopDocument() });
    }
    style.textContent = `${REASONING_CSS}\n${REASONING_THEME_CSS}`;
  }

  function injectStyle() {
    injectStyleOnce(document);
    injectStyleOnce(getTopDocument());
    log('style injected', { cssLength: REASONING_CSS.length + REASONING_THEME_CSS.length });
  }

  function removeStyle() {
    for (const doc of [document, getTopDocument()]) {
      const style = doc?.getElementById?.(STYLE_ID);
      if (style) style.remove();
    }
    log('style removed');
  }

  /**
   * 核心：流式兼容的解析逻辑 (无头优先)
   */
  function getReasoningTagPairs() {
    const config = getReasoningConfig();
    const candidates = [
      { prefix: config.prefix, suffix: config.suffix },
      { prefix: '<recorder_thinking>', suffix: '</recorder_thinking>' },
      { prefix: '<thinking>', suffix: '</thinking>' },
      { prefix: '<think>', suffix: '</think>' }
    ];
    const seen = new Set();
    return candidates.filter(({ prefix, suffix }) => {
      if (!prefix || !suffix) return false;
      const key = `${prefix}\u0000${suffix}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function getLeadingRecorderEnvelope(text, limit = text.length) {
    const head = String(text || '').slice(0, Math.max(0, limit));
    return head.match(/^\s*(?:<(?:recorder_output|discussion_record|destined_discussion)(?:\s[^>]*)?>\s*)*/i)?.[0] || '';
  }

  function maskReasoningExamples(text) {
    const blank = value => value.replace(/[^\r\n]/g, ' ');
    return text
      .replace(/^[ \t]{0,3}(`{3,}|~{3,})[^\r\n]*(?:\r?\n|$)[\s\S]*?(?:^[ \t]{0,3}\1[ \t]*(?=\r?\n|$)|(?![\s\S]))/gm, blank)
      .replace(/(`+)[^\r\n]*?(?:\1|(?=\r?\n|$))/g, blank);
  }

  function extractReasoningAndClean(text, isStreaming) {
    if (typeof text !== 'string') return null;
    // Claude 可能先闭合模型原生思维通道；该孤立标签不属于 Recorder 公开裁决。
    text = text.replace(/^\s*(?:<\/(?:think|thinking)>\s*)+/i, '');
    const tagPairs = getReasoningTagPairs();
    const envelope = getLeadingRecorderEnvelope(text);
    const start = text.slice(envelope.length);
    const leadingPair = tagPairs.find(({ prefix }) => start.startsWith(prefix));
    if (!leadingPair && /^(?:[`~>]|<)/.test(start)) return null;

    // 正文起始标签也会出现在结构检查中，不能用它推断思维链已经结束。
    // 只接受闭合标签处的结构转换；代码示例中的标签不作为边界。
    const visible = maskReasoningExamples(text);
    const reasoningStart = envelope.length + (leadingPair?.prefix.length || 0);
    let closed = null;
    for (const pair of leadingPair ? [leadingPair] : tagPairs) {
      let suffixIndex = visible.indexOf(pair.suffix, reasoningStart);
      while (suffixIndex !== -1) {
        const after = visible.slice(suffixIndex + pair.suffix.length);
        const beforeOnLine = visible.slice(visible.lastIndexOf('\n', suffixIndex - 1) + 1, suffixIndex);
        const bodyFollows = /^\s*<(?:recorder_body(?:\s[^>]*)?|tp\b[^>]*|gametxt)>/i.test(after);
        const standalone = /^[\t \r]*$/.test(beforeOnLine) && /^[\t \r]*(?:\n|$)/.test(after);
        const atEnd = !isStreaming && /^\s*(?:<\/(?:recorder_output|discussion_record|destined_discussion)>\s*)*$/i.test(after);
        const inlineExample = !leadingPair && tagPairs.some(({ prefix }) => beforeOnLine.includes(prefix));
        if (!inlineExample && (bodyFollows || (leadingPair && (standalone || atEnd)))) {
          if (!closed || suffixIndex < closed.suffixIndex) closed = { ...pair, suffixIndex };
          break;
        }
        suffixIndex = visible.indexOf(pair.suffix, suffixIndex + pair.suffix.length);
      }
    }

    // 1. 已闭合的显式或无头思维块。无头时保留最外层 recorder_output，避免生成孤立闭合标签。
    if (closed) {
      const envelopePrefix = envelope;
      const reasoningPart = text.slice(reasoningStart, closed.suffixIndex);
      const cleaned = `${envelopePrefix}${text.slice(closed.suffixIndex + closed.suffix.length)}`.trim();
      const title = extractLatestHeaderByPriority(reasoningPart);
      return { reasoning: reasoningPart.trim(), cleaned, state: 'done', title, envelopePrefix };
    }

    // 2. 显式思维块尚未闭合时保留全部内容，包括被引用的正文标签。
    if (leadingPair) {
      const envelopePrefix = envelope;
      const reasoning = text.slice(reasoningStart);
      const title = extractLatestHeaderByPriority(reasoning);
      return { reasoning: reasoning.trim(), cleaned: '', state: 'thinking', title, envelopePrefix };
    }

    // Do not infer a reasoning channel from ordinary text, a Recorder body
    // boundary, or arbitrary XML. A headless prefill remains visible body text
    // until a supported closing tag arrives and is handled by the closed branch.
    return null;
  }

  function normalizeHeaderText(str) {
    return String(str || '')
      .replace(/\s+/g, ' ')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .trim();
  }

  function normalizeTpText(str) {
    return String(str || '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\s*\n\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function extractTpInfo(text) {
    const src = String(text || '');
    if (!src || !src.includes('<tp')) return null;

    const match = src.match(/<tp\b[^>]*>\s*([^@|<]*?)\s*(?:@\s*([^@|<]*?)\s*?)?(?:\|\s*([^<]*?)\s*)?<\/tp>/i);
    if (!match) return null;

    const time = normalizeTpText(match[1]);
    const location = normalizeTpText(match[2]);
    const weather = normalizeTpText(match[3]);

    if (!time && !location && !weather) return null;
    return { time, location, weather };
  }

  function findMessageDom(messageId) {
    const selector = `#chat [mesid="${messageId}"]`;
    const inFrame = document.querySelector(selector);
    if (inFrame) return inFrame;
    const topDoc = getTopDocument();
    return topDoc?.querySelector?.(selector) || null;
  }

  function isMessageStreaming(messageId, message, chat) {
    const topDoc = getTopDocument();
    const bodyGenerating = topDoc?.body?.getAttribute?.('data-generating') === 'true';

    if (bodyGenerating) {
      for (let i = chat.length - 1; i >= 0; i--) {
        if (chat[i] && !chat[i].is_user) return i === messageId;
      }
    }

    return Boolean(message?.gen_started && !message?.gen_finished && message?.swipe_id === undefined);
  }

  function resolveDisplayTitle(state, rawTitle) {
    void rawTitle;
    if (state === 'done' || state === 'thinking') return FIXED_REASONING_TITLE;
    return '';
  }

  function clipTitle(title, maxLen = 42) {
    const t = normalizeHeaderText(title);
    if (!t) return '';
    return t.length > maxLen ? t.slice(0, maxLen) : t;
  }

  function extractLatestHeaderByPriority(text) {
    const src = String(text || '');
    if (!src) return '';

    let best = null;

    const pick = (priority, index, rawTitle) => {
      const title = normalizeHeaderText(rawTitle);
      if (!title || /^[`~!@#$%^&*()_+\-=\[\]{};:'",.<>/?|\\]+$/.test(title)) return;

      if (!best || priority > best.priority || (priority === best.priority && index > best.index)) {
        best = { priority, index, title };
      }
    };

    // 优先级 3: # 标题 / ## 标题
    {
      const re = /^(#{1,2})\s+(.+)$/gm;
      let m;
      while ((m = re.exec(src)) !== null) {
        pick(3, m.index, m[2]);
      }
    }

    // 优先级 2: **标题**（行级）
    {
      const re = /(?:^|\n)\s*\*\*([^*\n][^*\n]*?)\*\*\s*(?=\n|$)/g;
      let m;
      while ((m = re.exec(src)) !== null) {
        pick(2, m.index, m[1]);
      }
    }

    // 优先级 1: - 标题 / • 标题
    {
      const re = /^\s*(?:-|•)\s+(.+)$/gm;
      let m;
      while ((m = re.exec(src)) !== null) {
        pick(1, m.index, m[1]);
      }
    }

    return best?.title || '';
  }

  function recoverBodyFromNativeReasoning(message) {
    if (message.extra?.reasoning_type !== 'model') return false;
    const currentBody = String(message.mes ?? '');
    const onlyPlaceholder = text => /^\s*(?:\.\.\.|<StatusPlaceHolderImpl\s*\/>)?\s*$/i.test(text);
    if (!onlyPlaceholder(currentBody)) return false;
    const displayText = message.extra?.display_text;
    if (displayText != null && !onlyPlaceholder(String(displayText))) return false;

    const parsed = extractReasoningAndClean(String(message.extra.reasoning ?? ''), false);
    if (parsed?.state !== 'done') return false;
    const bodyStart = parsed.cleaned.slice(getLeadingRecorderEnvelope(parsed.cleaned).length);
    if (!/^<recorder_body(?:\s[^>]*)?>/i.test(bodyStart)) return false;

    const suffix = currentBody.trim() === '...' ? '' : currentBody.trim();
    const restored = `${parsed.cleaned}${suffix ? `\n${suffix}` : ''}`;
    message.extra.reasoning = parsed.reasoning;
    message.extra.reasoning_type = 'parsed';
    message.extra.reasoning_state = 'done';
    message.mes = restored;
    if (displayText != null) message.extra.display_text = restored;
    const swipe = Number(message.swipe_id ?? 0);
    if (Array.isArray(message.swipes) && Number.isInteger(swipe) && swipe >= 0 && swipe < message.swipes.length) {
      message.swipes[swipe] = restored;
      const swipeExtra = message.swipe_info?.[swipe]?.extra;
      if (swipeExtra && typeof swipeExtra === 'object') {
        swipeExtra.reasoning = parsed.reasoning;
        swipeExtra.reasoning_type = 'parsed';
        swipeExtra.reasoning_state = 'done';
        if (displayText != null) swipeExtra.display_text = restored;
      }
    }
    return true;
  }

  function applyReasoningToMessage(messageId, generationComplete = false) {
    const id = Number(messageId);
    if (!Number.isInteger(id) || id < 0) return;

    const chat = getChatArray();
    if (!chat) return;

    const message = chat[id];
    if (!message || message.is_user) return;

    const isStreaming = isMessageStreaming(id, message, chat);
    if ((generationComplete || !isStreaming) && recoverBodyFromNativeReasoning(message)) updateBlock(id, message);

    const messageText = String(message.mes ?? '');
    const hasVisibleReasoningMarker = getReasoningTagPairs()
      .some(({ prefix, suffix }) => messageText.includes(prefix) || messageText.includes(suffix));

    // 可见的受控 Recorder 思维链优先于模型原生 reasoning；DS 正文没有该标签，会自然进入原生分支。
    if (hasVisibleReasoningMarker || !message.extra?.reasoning) {
      const parsed = extractReasoningAndClean(messageText, isStreaming);
      if (parsed) {
        message.extra = (message.extra && typeof message.extra === 'object') ? message.extra : {};
        const previousReasoning = String(message.extra.reasoning || '');
        const previousType = message.extra.reasoning_type;
        const previousState = message.extra.reasoning_state;
        const previousTitle = message.extra.reasoning_header_title;
        const previousMessageText = String(message.mes ?? '');
        const savedEnvelopePrefix = String(message.extra.reasoning_envelope_prefix || '');
        if (parsed.state === 'thinking' && parsed.envelopePrefix) {
          message.extra.reasoning_envelope_prefix = parsed.envelopePrefix;
        }

        let cleaned = parsed.cleaned;
        const envelopePrefix = parsed.envelopePrefix || savedEnvelopePrefix;
        if (parsed.state === 'done' && envelopePrefix) {
          const normalizedPrefix = envelopePrefix.trim();
          if (normalizedPrefix && !cleaned.trimStart().startsWith(normalizedPrefix)) {
            cleaned = `${envelopePrefix}${cleaned}`.trim();
          }
          delete message.extra.reasoning_envelope_prefix;
        }

        message.extra.reasoning = parsed.reasoning;
        message.extra.reasoning_type = 'parsed';
        message.extra.reasoning_state = parsed.state;
        message.mes = cleaned;
        const swipe = Number(message.swipe_id ?? 0);
        if (Array.isArray(message.swipes) && Number.isInteger(swipe) && swipe >= 0 && swipe < message.swipes.length) message.swipes[swipe] = cleaned;

        const title = clipTitle(resolveDisplayTitle(parsed.state, parsed.title));
        const tpInfo = extractTpInfo(cleaned);
        message.extra.reasoning_header_title = title;

        const shouldUpdateBlock = previousReasoning !== parsed.reasoning
          || previousType !== 'parsed'
          || previousState !== parsed.state
          || previousTitle !== title
          || previousMessageText !== cleaned;
        if (shouldUpdateBlock) {
          const patchedInPlace = isStreaming && patchStreamingMessageDom(id, message, parsed.state);
          if (!patchedInPlace) updateBlock(id, message);
        }
        updateReasoningUIState(id, parsed.state, title, tpInfo);
        return;
      }
    }

    if (message.extra?.reasoning) {
      const nativeState = message.extra?.reasoning_state;
      const nativeBodyStarted = String(message.mes ?? '').trim().length > 0;
      const nativeReasoningDone = nativeBodyStarted || Boolean(message.extra?.reasoning_duration);
      const state = nativeReasoningDone
        ? 'done'
        : (nativeState === 'thinking' || nativeState === 'done'
            ? nativeState
            : (isStreaming ? 'thinking' : 'done'));

      const tpInfo = extractTpInfo(String(message.mes ?? ''));

      // 只从 reasoning 区块提取标题，避免在正文阶段误抓正文首行
      const titleSource = String(message.extra?.reasoning || '');
      const extracted = extractLatestHeaderByPriority(titleSource);
      const title = clipTitle(resolveDisplayTitle(state, extracted));
      if (message.extra.reasoning_header_title !== title) {
        message.extra.reasoning_header_title = title;
      }

      updateReasoningUIState(id, state, title, tpInfo);
      return;
    }

    updateReasoningUIState(id, 'none', '', null);
  }

  function updateReasoningTpMeta(messageDom, tpInfo) {
    const header = messageDom.querySelector('.mes_reasoning_header');
    if (!header) return;

    let meta = header.querySelector('.qqz_reasoning_tp_meta');
    if (!meta) {
      meta = document.createElement('div');
      meta.className = 'qqz_reasoning_tp_meta';
      meta.innerHTML = [
        '<div class="qqz_reasoning_tp_line qqz_reasoning_tp_line--time"><span class="qqz_reasoning_tp_label">时间</span><span class="qqz_reasoning_tp_value"></span></div>',
        '<div class="qqz_reasoning_tp_line qqz_reasoning_tp_line--location"><span class="qqz_reasoning_tp_label">地点</span><span class="qqz_reasoning_tp_value"></span></div>',
        '<div class="qqz_reasoning_tp_line qqz_reasoning_tp_line--weather"><span class="qqz_reasoning_tp_label">天象</span><span class="qqz_reasoning_tp_value"></span></div>'
      ].join('');
      header.appendChild(meta);
    }

    const rows = {
      time: meta.querySelector('.qqz_reasoning_tp_line--time'),
      location: meta.querySelector('.qqz_reasoning_tp_line--location'),
      weather: meta.querySelector('.qqz_reasoning_tp_line--weather')
    };

    const values = {
      time: rows.time?.querySelector('.qqz_reasoning_tp_value'),
      location: rows.location?.querySelector('.qqz_reasoning_tp_value'),
      weather: rows.weather?.querySelector('.qqz_reasoning_tp_value')
    };

    const fields = {
      time: normalizeTpText(tpInfo?.time),
      location: normalizeTpText(tpInfo?.location),
      weather: normalizeTpText(tpInfo?.weather)
    };

    let visibleCount = 0;
    for (const key of ['time', 'location', 'weather']) {
      const row = rows[key];
      const valueNode = values[key];
      const value = fields[key];
      if (!row || !valueNode) continue;

      if (value) {
        valueNode.textContent = value;
        row.hidden = false;
        visibleCount += 1;
      } else {
        valueNode.textContent = '';
        row.hidden = true;
      }
    }

    meta.hidden = visibleCount === 0;
  }

  /**
   * 强制同步 DOM 状态属性
   */
  function updateReasoningUIState(messageId, state, title, tpInfo) {
    scheduleUiFrame(() => {
      const messageDom = findMessageDom(messageId);
      if (!messageDom) return;
      // 给根节点同步酒馆原生 reasoning 类与自定义状态。
      syncReasoningStateDom(messageDom, state);
      const mesDetails = messageDom.querySelector('.mes_reasoning_details');

      if (mesDetails) {
        syncReasoningContentDom(mesDetails, getChatArray()?.[messageId]);
        if (mesDetails.getAttribute('data-state') !== state) {
          mesDetails.setAttribute('data-state', state);
        }
        const config = getReasoningConfig();
        if (state === 'thinking' && config.auto_expand) {
          if (!mesDetails.open) mesDetails.open = true;
        }
      }
      renderReasoningHeader(messageDom, state, title, tpInfo);
    });
  }

  function renderReasoningHeader(messageDom, state, title, tpInfo) {
    const mesTitle = messageDom.querySelector('.mes_reasoning_header_title');
    if (mesTitle) {
      const finalTitle = clipTitle(resolveDisplayTitle(state, title));
      const prevTitle = mesTitle.getAttribute('data-custom-title') || '';

      if (finalTitle) {
        // Keep real text as a readable fallback if pseudo-element rendering fails.
        mesTitle.textContent = finalTitle;
        if (state === 'thinking') {
          mesTitle.setAttribute('data-custom-title', finalTitle);
          mesTitle.removeAttribute('data-animating');
        } else if (prevTitle !== finalTitle) {
          mesTitle.setAttribute('data-animating', 'true');
          scheduleUiFrame(() => {
            mesTitle.setAttribute('data-custom-title', finalTitle);
            setTimeout(() => mesTitle.removeAttribute('data-animating'), 260);
          });
        }
      } else {
        mesTitle.removeAttribute('data-custom-title');
        mesTitle.removeAttribute('data-animating');
      }
    }

    updateReasoningTpMeta(messageDom, tpInfo);
  }

  function applyReasoningToAllMessages() {
    const chat = getChatArray();
    if (!chat) return;
    for (let i = 0; i < chat.length; i++) applyReasoningToMessage(i);
  }

  const pendingMessageIds = new Set();
  let streamTickScheduled = false;
  const streamingRawText = new Map();
  const streamingObservers = new Map();

  function flushScheduledMessages() {
    streamTickScheduled = false;
    const ids = [...pendingMessageIds];
    pendingMessageIds.clear();
    for (const id of ids) applyReasoningToMessage(id);
  }

  function scheduleApplyMessage(messageId) {
    const id = Number(messageId);
    if (!Number.isInteger(id) || id < 0) return;
    pendingMessageIds.add(id);
    if (streamTickScheduled) return;
    streamTickScheduled = true;
    // 同一轮事件只处理一次，并在浏览器绘制前覆盖酒馆的原始流式文本。
    if (typeof queueMicrotask === 'function') queueMicrotask(flushScheduledMessages);
    else Promise.resolve().then(flushScheduledMessages);
  }

  function stopStreamingObserver(messageId) {
    const record = streamingObservers.get(messageId);
    record?.observer?.disconnect?.();
    streamingObservers.delete(messageId);
    streamingRawText.delete(messageId);
  }

  function stopAllStreamingObservers() {
    for (const messageId of streamingObservers.keys()) stopStreamingObserver(messageId);
    streamingRawText.clear();
  }

  /**
   * STREAM_TOKEN_RECEIVED 发生在酒馆写入 chat 与 .mes_text 之前。
   * 正文清洗仍等待 .mes_text 写入；原生思维链的头部另行在绘制前同步。
   * 不在原生 reasoning 的 DOM 变化时解析正文，此时 chat 可能尚未更新。
   */
  function applyStreamingRawText(messageId, isStreaming = true) {
    const chat = getChatArray();
    const message = chat?.[messageId];
    if (!message || message.is_user) return;

    const streamedRawText = streamingRawText.get(messageId);
    // 收尾阶段（MESSAGE_RECEIVED）若当前正文比流式快照更长，说明有其它扩展
    // （如变量更新脚本）在流式结束后往正文追加了内容（占位标记等）。此时以当前
    // 正文为清洗源，避免用快照覆盖把追加内容一并抹掉；其余情况沿用流式快照，
    // 无快照时仍不处理，行为与原先一致。已清洗过的正文不含标签，会在下方返回 null。
    const currentText = typeof message.mes === 'string' ? message.mes : '';
    const rawText = !isStreaming
      && typeof streamedRawText === 'string'
      && currentText.length > streamedRawText.length
      ? currentText
      : streamedRawText;
    if (typeof rawText !== 'string') return;

    // 原生通道已经有内容时，不将普通正文或半截结构标签猜作无头思维链。
    // 预填充后若缺少起始标签，等闭合标签到达，再从完整流文本提取公开裁决。
    const markerText = rawText.replace(/^\s*(?:<\/(?:think|thinking)>\s*)+/i, '');
    const hasReasoningMarker = getReasoningTagPairs()
      .some(({ prefix, suffix }) => markerText.includes(prefix) || markerText.includes(suffix));
    if (message.extra?.reasoning_type === 'model' && message.extra?.reasoning && !hasReasoningMarker) return;

    const parsed = extractReasoningAndClean(rawText, isStreaming);
    if (!parsed) return;

    message.extra = (message.extra && typeof message.extra === 'object') ? message.extra : {};
    const savedEnvelopePrefix = String(message.extra.reasoning_envelope_prefix || '');
    if (parsed.state === 'thinking' && parsed.envelopePrefix) {
      message.extra.reasoning_envelope_prefix = parsed.envelopePrefix;
    }

    let cleaned = parsed.cleaned;
    const envelopePrefix = parsed.envelopePrefix || savedEnvelopePrefix;
    if (parsed.state === 'done' && envelopePrefix) {
      const normalizedPrefix = envelopePrefix.trim();
      if (normalizedPrefix && !cleaned.trimStart().startsWith(normalizedPrefix)) {
        cleaned = `${envelopePrefix}${cleaned}`.trim();
      }
      delete message.extra.reasoning_envelope_prefix;
    }

    message.extra.reasoning = parsed.reasoning;
    message.extra.reasoning_type = 'parsed';
    message.extra.reasoning_state = parsed.state;
    message.extra.reasoning_header_title = FIXED_REASONING_TITLE;
    message.mes = cleaned;

    // 流式阶段绝不调用 updateMessageBlock：它会让酒馆 StreamingProcessor
    // 缓存的 .mes_text 指向已被替换的旧节点，导致正文直到生成结束才重新出现。
    patchStreamingMessageDom(messageId, message, parsed.state);
    updateReasoningUIState(
      messageId,
      parsed.state,
      FIXED_REASONING_TITLE,
      extractTpInfo(cleaned)
    );
  }

  function scheduleStreamingHeader(messageId) {
    const record = streamingObservers.get(messageId);
    if (!record || record.headerScheduled) return;
    record.headerScheduled = true;
    scheduleUiFrame(() => {
      record.headerScheduled = false;
      if (streamingObservers.get(messageId) !== record || !record.target.isConnected) return;
      const message = getChatArray()?.[messageId];
      if (!message || message !== record.message || message.is_user) return;

      const messageDom = findMessageDom(messageId);
      // 公开裁决的流式面板仍由原来的提取路径管理。
      if (!messageDom || messageDom.hasAttribute('data-qqz-reasoning-streaming')) return;
      const details = messageDom.querySelector('.mes_reasoning_details');
      const hostState = messageDom.getAttribute('data-reasoning-state') || details?.getAttribute('data-state');
      if (hostState === 'hidden') return;
      if (!message.extra?.reasoning && !record.reasoningTarget?.textContent?.trim()) return;

      const state = hostState === 'thinking' || hostState === 'done'
        ? hostState
        : (message.extra?.reasoning_duration || String(message.mes ?? '').trim() ? 'done' : 'thinking');
      // 原生状态与展开/折叠由酒馆管理；这里只刷新标题和元信息。
      renderReasoningHeader(messageDom, state, FIXED_REASONING_TITLE, extractTpInfo(String(message.mes ?? '')));
    });
  }

  function ensureStreamingObserver(messageId) {
    const messageDom = findMessageDom(messageId);
    const messageTextDom = messageDom?.querySelector?.('.mes_text');
    const nativeReasoningDom = messageDom?.querySelector?.('.mes_reasoning');
    if (!messageTextDom || typeof MutationObserver === 'undefined') return;

    const current = streamingObservers.get(messageId);
    const message = getChatArray()?.[messageId];
    if (current?.target === messageTextDom && current?.reasoningTarget === nativeReasoningDom && current?.message === message) return;
    current?.observer?.disconnect?.();

    const observeContent = () => {
      observer.observe(messageTextDom, { childList: true, subtree: true, characterData: true });
      if (nativeReasoningDom) observer.observe(nativeReasoningDom, { childList: true, subtree: true, characterData: true });
    };
    const observer = new MutationObserver((mutations) => {
      // 暂停观察自身对 .mes_text 的清洗写入，防止递归触发。
      observer.disconnect();
      try {
        if (mutations.some(({ target }) => target === messageTextDom || messageTextDom.contains(target))) {
          applyStreamingRawText(messageId);
        }
        scheduleStreamingHeader(messageId);
      } finally {
        if (streamingObservers.get(messageId)?.observer === observer && messageTextDom.isConnected) {
          observeContent();
        }
      }
    });

    observeContent();
    streamingObservers.set(messageId, { observer, target: messageTextDom, reasoningTarget: nativeReasoningDom, message, headerScheduled: false });
  }

  function handleStreamingText(rawText) {
    const chat = getChatArray();
    if (!chat?.length || typeof rawText !== 'string') return;

    for (let i = chat.length - 1; i >= 0; i--) {
      if (!chat[i] || chat[i].is_user) continue;
      streamingRawText.set(i, rawText);
      ensureStreamingObserver(i);
      scheduleStreamingHeader(i);
      return;
    }
  }

  function bindEvents() {
    if (typeof eventOn === 'function' && typeof tavern_events !== 'undefined') {
      eventOn(tavern_events.MESSAGE_UPDATED, (messageId) => {
        scheduleApplyMessage(messageId);
      });

      eventOn(tavern_events.MESSAGE_RECEIVED, (messageId) => {
        const id = Number(messageId);
        applyStreamingRawText(id, false);
        stopStreamingObserver(id);
        pendingMessageIds.delete(id);
        applyReasoningToMessage(id, true);
        finalizeStreamingMessageDom(id, getChatArray()?.[id]);
      });


      eventOn(tavern_events.CHAT_CHANGED, () => {
        stopAllStreamingObservers();
        streamTickScheduled = false;
        pendingMessageIds.clear();
        injectConfig(); // 切换聊天时再次确保配置注入
        setTimeout(applyReasoningToAllMessages, 50);
      });

      eventOn(tavern_events.CHARACTER_MESSAGE_RENDERED, (messageId) => {
        applyReasoningToMessage(messageId);
      });

      // 参数是当前完整流文本，且事件早于酒馆本轮 DOM 写入。
      eventOn(tavern_events.STREAM_TOKEN_RECEIVED, (rawText) => {
        handleStreamingText(rawText);
      });
    } else {
      log('eventOn/tavern_events not available');
    }
  }

  function init() {
    injectConfig();
    injectStyle();
    bindReasoningEditToggleGuard(document);
    bindReasoningEditToggleGuard(getTopDocument());
    bindEvents();

    setTimeout(applyReasoningToAllMessages, 100);
    setTimeout(applyReasoningToAllMessages, 800);

    $(window).on('pagehide', () => {
      stopAllStreamingObservers();
      unbindReasoningEditToggleGuards();
      removeStyle();
    });
    log('loaded', { scriptId: SCRIPT_ID, debug: DEBUG });
  }

  $(() => init());
})();
