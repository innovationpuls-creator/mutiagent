import styled from "styled-components";

export const PageWrapper = styled.section`
  position: relative;
  min-block-size: 100svh;
  overflow-x: hidden;
  padding-block: calc(var(--space-80) + var(--space-48)) var(--ai-widget-safe-area);
  padding-inline: var(--space-64);
  color: var(--color-text-primary);

  .canopy-layout {
    position: relative;
    z-index: 10;
    display: grid;
    grid-template-columns: minmax(0, 1.72fr) minmax(calc(var(--space-80) * 4), 0.88fr);
    grid-template-areas:
      "graph stats"
      "report report"
      "timeline timeline";
    align-items: stretch;
    /* 与其它页面同宽，右侧留给 AI 浮球，避免遮挡统计数值 */
    inline-size: min(var(--container-wide), 100%);
    margin-inline: auto;
    /* 整页是一个工作台：只有外层一个表面，图谱 / 成长树 / 报告 / 里程用分割线分区 */
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    box-shadow: var(--shadow-sm);
  }

  .canopy-layout > .growth-report {
    border: none;
    border-block-start: 1px solid var(--color-border);
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }

  .graph-section {
    grid-area: graph;
    display: flex;
    flex-direction: column;
    gap: var(--gap-md);
    padding: var(--space-40);
    min-block-size: min(760px, calc(100svh - var(--space-120)));
    border-inline-end: 1px solid var(--color-border);
  }

  .section-header,
  .card-header {
    display: grid;
    gap: var(--space-8);
  }

  .section-header h2,
  .card-header h3 {
    margin: 0;
    color: var(--color-secondary);
    font-weight: var(--font-weight-medium);
    letter-spacing: 0;
  }

  .section-header h2 {
    font-size: var(--text-h2);
    line-height: 1.3;
  }

  .section-header p,
  .card-header p {
    margin: 0;
    color: var(--color-text-secondary);
    font-size: var(--text-body-sm);
    line-height: 1.6;
    text-wrap: pretty;
  }

  .network-container {
    flex: 1;
    position: relative;
    width: 100%;
    /* 与 SVG viewBox 同比例，图谱铺满容器，不留上下空带 */
    aspect-ratio: 3 / 2;
    border-block-start: 1px solid var(--color-border);
    overflow: hidden;
  }

  .network-svg {
    width: 100%;
    height: 100%;
  }

  /* 连线：没走过的是点线，两头都学完的是实线（同繁枝小路） */
  .network-link {
    stroke: var(--cn-road);
    stroke-width: 3;
    stroke-linecap: round;
    stroke-dasharray: 0.1 10;
  }

  .network-link.is-completed {
    stroke: var(--cn-road-walked);
    stroke-dasharray: none;
  }

  .network-link.is-highlighted {
    stroke: var(--color-primary);
  }

  .course-node {
    cursor: pointer;
    outline: none;
  }

  .course-node .node-glow,
  .course-node .node-shell {
    transform-box: fill-box;
    transform-origin: center;
    transition:
      transform var(--duration-lazy-hover) var(--ease-lazy),
      opacity var(--duration-lazy-hover) var(--ease-lazy);
  }

  /* 悬停 / 聚焦时才出现的一圈细线，平时没有光晕 */
  .course-node .node-glow {
    fill: none;
    stroke: var(--cn-hover-ring);
    stroke-width: 2;
    opacity: 0;
  }

  .course-node .node-shell {
    fill: var(--matte-tint);
    stroke: var(--matte-edge);
    stroke-width: 1;
  }

  .course-node-completed .node-shell {
    stroke: var(--cn-road-walked);
    stroke-width: 2;
  }

  .course-node-in_progress .node-shell {
    stroke: var(--cn-current);
    stroke-width: 2.5;
  }

  .course-node-locked .node-shell {
    fill: var(--cn-paper);
    stroke: var(--cn-locked-line);
    stroke-width: 1.5;
  }

  /* 学完的课程背后一圈暖光：图谱里“亮着”的就是它们 */
  .course-node .node-lit {
    pointer-events: none;
  }
  /* 学完的小勾：静态图里也一眼认出“点亮” */
  .course-node .node-done {
    pointer-events: none;
  }
  .course-node .node-done circle {
    fill: var(--cn-done-ink);
  }
  .course-node .node-done path {
    fill: none;
    stroke: var(--cn-done-check);
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .cn-lit-stop-in {
    stop-color: var(--cn-lit);
  }
  .cn-lit-stop-out {
    stop-color: var(--cn-lit);
    stop-opacity: 0;
  }

  .course-node .node-icon {
    color: var(--color-text-primary);
    pointer-events: none;
    transform-box: fill-box;
    transform-origin: center;
    transition: transform var(--duration-lazy-hover) var(--ease-lazy);
  }

  .course-node-completed .node-icon {
    color: var(--cn-done-ink);
  }

  .course-node-in_progress .node-icon {
    color: var(--cn-current-ink);
  }

  .course-node-locked .node-icon {
    color: var(--cn-locked-ink);
  }

  .course-node.is-hovered .node-glow,
  .course-node:focus-visible .node-glow {
    opacity: 1;
  }

  .course-node.is-hovered .node-shell,
  .course-node:focus-visible .node-shell,
  .course-node.is-hovered .node-icon,
  .course-node:focus-visible .node-icon {
    transform: scale(1.06);
  }

  .node-text,
  .node-meta {
    fill: var(--color-text-primary);
    font-family: var(--font-body);
    letter-spacing: 0;
    pointer-events: none;
    transition: opacity var(--duration-lazy-hover) var(--ease-lazy);
  }

  /* SVG 里的字号是 viewBox 单位：图谱约按 0.75 倍缩放显示，这里放大到
     显示出来约 14px / 11px，课程名能读清。 */
  /* 课程名描一圈和背景同色的边：从上方进来的连线停在字外，不从字上穿过（同繁枝课程名的磨砂底） */
  .node-text {
    paint-order: stroke;
    stroke: var(--cn-label-halo);
    stroke-width: 6px;
    stroke-linejoin: round;
    font-size: 19px;
    font-weight: var(--font-weight-medium);
    opacity: 0.92;
  }

  .node-meta {
    font-size: 15px;
    fill: var(--color-text-muted);
  }

  .course-node.is-hovered .node-text,
  .course-node:focus-visible .node-text,
  .course-node.is-hovered .node-meta,
  .course-node:focus-visible .node-meta {
    opacity: 1;
  }

  .network-container .canopy-feedback {
    min-block-size: inherit;
    align-content: center;
  }

  .stats-section {
    grid-area: stats;
    display: flex;
    flex-direction: column;
    gap: var(--gap-md);
    padding: var(--space-40) var(--space-32);
  }

  .growth-tree-panel {
    position: relative;
    display: grid;
    place-items: center;
    inline-size: min(100%, calc(var(--space-120) * 3.2));
    margin-inline: auto;
    aspect-ratio: 1;
    overflow: hidden;
  }

  .timeline-card {
    grid-area: timeline;
    display: grid;
    gap: var(--gap-md);
    padding: var(--space-32) var(--space-40) var(--space-40);
    border-block-start: 1px solid var(--color-border);
  }

  @keyframes canopy-breathe {
    from {
      transform: scale(0.98);
      opacity: 0.72;
    }
    to {
      transform: scale(1.03);
      opacity: 0.9;
    }
  }

  @media (max-width: 960px) {
    .canopy-layout {
      grid-template-columns: 1fr;
      grid-template-areas:
        "graph"
        "stats"
        "report"
        "timeline";
    }

    .graph-section {
      min-block-size: auto;
      border-inline-end: none;
      border-block-end: 1px solid var(--color-border);
    }

    .network-container {
      min-block-size: auto;
      aspect-ratio: 3 / 2;
    }

  }

  /* 1023 以下顶栏不浮在内容上（外壳已经让出它的高度），和其他页一样只留 32 */
  @media (max-width: 1023px) {
    padding-block-start: var(--space-32);
  }

  @media (max-width: 767px) {
    /* 窄屏顶栏不浮在内容上（外壳已经让出它的高度），和其他页一样只留 32 */
    padding-block: var(--space-32) var(--space-48);
    padding-inline: var(--space-24);

    .graph-section,
    .stats-section,
    .timeline-card {
      padding: var(--space-24);
    }

    /* 手机上整张图谱缩到屏宽，课程名只剩五六个像素高；保持可读的尺寸，横向滑动查看。 */
    .graph-section {
      min-inline-size: 0;
    }

    .network-container {
      aspect-ratio: auto;
      overflow-x: auto;
      overscroll-behavior-inline: contain;
    }

    .network-svg {
      display: block;
      min-inline-size: calc(var(--space-120) * 6);
      block-size: auto;
      aspect-ratio: 3 / 2;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .course-node .node-glow,
    .course-node .node-shell,
    .course-node .node-icon {
      animation: none;
      transition: opacity var(--duration-instant) ease;
      transform: none;
    }
  }
  /* ── 去卡片化（借鉴 Apple 健身摘要）：不再是一整块大面板。
   * 顶部是标题 + 成长环 + 三个大数字，直接落在背景上；图谱没有外框；
   * 只有成长报告是深色主任务卡。 */
  --cn-ring-stage: oklch(72% 0.14 42);
  --cn-ring-track: oklch(55% 0.04 55 / 0.12);
  /* 图例数字用同色相的深一档，浅底上读得清 */
  --cn-rule: oklch(55% 0.04 55 / 0.16);
  --cn-label-halo: oklch(96.5% 0.022 78);
  --cn-paper: oklch(96.5% 0.022 78);
  --cn-road: oklch(55% 0.04 55 / 0.35);
  --cn-road-walked: oklch(74% 0.09 145);
  --cn-locked-line: oklch(80% 0.015 70);
  --cn-locked-ink: oklch(60% 0.01 75);
  --cn-current: oklch(72% 0.14 42);
  --cn-current-ink: oklch(52% 0.13 40);
  --cn-done-ink: oklch(48% 0.09 150);
  --cn-done-check: oklch(99% 0.01 80);
  --cn-lit: oklch(86% 0.1 70 / 0.55);
  --cn-hover-ring: oklch(55% 0.04 55 / 0.35);

  .canopy-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      "stats"
      "graph"
      "report"
      "timeline";
    gap: var(--space-48);
    border: 0;
    border-radius: 0;
    background: none;
    box-shadow: none;
  }

  .stats-section {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      "hero badge"
      "facts facts";
    align-items: center;
    gap: var(--space-32) var(--space-48);
    padding: 0;
  }
  .canopy-hero {
    grid-area: hero;
  }
  .canopy-hero h1 {
    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--type-page-title);
    font-weight: var(--font-weight-medium);
    letter-spacing: -0.02em;
    line-height: 1.05;
  }
  .growth-badge {
    grid-area: badge;
    display: grid;
    justify-items: center;
    gap: var(--space-12);
    inline-size: 11rem;
    margin: 0;
  }
  .growth-ring {
    --ring-size: 8.5rem;
    --ring-track: var(--cn-ring-track);
    --ring-fill: var(--cn-ring-stage);
  }
  .growth-tree-panel {
    display: grid;
    place-items: center;
    /* 树画在 240 见方的画布中间、只占一小块：画布和环一样大，小树才有分量 */
    inline-size: calc(var(--ring-size) * 1.15);
    aspect-ratio: 1;
    transform: translateY(calc(var(--space-12) * -1));
  }
  .canopy-kicker {
    margin: 0;
    color: var(--color-text-secondary);
    font-size: var(--text-body-sm);
    letter-spacing: 0.02em;
    white-space: nowrap;
  }
  /* 图谱铺满整行时课程名被放得太大：限制宽度，居中 */
  /* 图谱小标题和页面其他分区同一级：深色 display 字，不再用蓝灰 */
  .graph-section .section-header {
    align-items: end;
    margin-block-end: var(--space-24);
  }
  .graph-section .section-header h2 {
    color: var(--color-text-primary);
    font-family: var(--font-heading);
    font-size: var(--type-section-title);
    letter-spacing: -0.02em;
    line-height: 1.15;
  }
  .graph-section .network-container {
    border-block-start: 0;
    inline-size: min(100%, 58rem);
    margin-inline: auto;
  }
  .canopy-facts {
    grid-area: facts;
    padding-block: 0;
    gap: var(--space-24) var(--space-48);
  }
  .graph-section {
    min-block-size: 0;
    padding: 0;
    border: 0;
  }
  .timeline-card {
    padding: 0;
    border: 0;
  }
  /* 成长报告（样板链路 R2）：还没生成时是这一页唯一的深墨块——“现在要做的那一件事”；
     生成之后正文要长读，回到哑光纸面。 */
  .canopy-layout > .growth-report {
    border: 0;
    border-radius: var(--radius-xl);
    background: var(--matte-tint);
    outline: 1px solid var(--matte-edge);
    outline-offset: -1px;
    box-shadow: none;
  }
  .canopy-layout > .growth-report[data-has-report="false"] {
    position: relative;
    overflow: hidden;
    padding: var(--space-48);
    outline: 0;
    background:
      radial-gradient(48% 80% at 106% 110%, var(--ink-ember), var(--ink-ember-0) 72%),
      var(--gradient-night);
    box-shadow: var(--shadow-xl);
    color: var(--ink-text);
    --color-text-primary: var(--dark-text-primary);
    --color-text-secondary: var(--dark-text-secondary);
    --color-text-muted: var(--dark-text-muted);
    --color-border: var(--dark-border);
  }
  .growth-report[data-has-report="false"] .growth-report-header {
    grid-template-columns: minmax(0, 1fr) minmax(14rem, 20rem);
    align-items: end;
  }
  .growth-report-preview {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--dark-text-secondary);
    font-size: var(--text-body-sm);
  }
  .growth-report-preview li {
    padding-block: var(--space-12);
    border-block-start: 1px solid var(--dark-border);
  }
  .growth-report-preview li:last-child {
    border-block-end: 1px solid var(--dark-border);
  }
  .growth-report[data-has-report="false"] .growth-report-eyebrow {
    color: var(--ink-kicker);
  }
  .growth-report[data-has-report="false"] h2 {
    color: var(--ink-text);
    font-family: var(--font-heading);
    font-size: var(--type-section-title);
    letter-spacing: -0.02em;
  }
  .growth-report[data-has-report="false"] .growth-report-muted {
    color: var(--dark-text-secondary);
  }

  @media (max-width: 960px) {
    .canopy-layout {
      grid-template-areas:
        "stats"
        "graph"
        "report"
        "timeline";
    }
    .graph-section {
      border: 0;
    }
    .stats-section {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        "hero"
        "badge"
        "facts";
      justify-items: start;
    }
  }
  @media (max-width: 767px) {
    .graph-section,
    .stats-section,
    .timeline-card {
      padding: 0;
    }
    .growth-ring {
      --ring-size: 7rem;
    }
    .canopy-layout > .growth-report[data-has-report="false"] {
      padding: var(--space-32) var(--space-24);
    }
    .growth-report[data-has-report="false"] .growth-report-header {
      grid-template-columns: minmax(0, 1fr);
    }
    /* 窄屏只留标题、说明和按钮，深墨块不拉成一整屏 */
    .growth-report-preview {
      display: none;
    }
    .stats-section .canopy-facts {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-16) var(--space-32);
    }
  }
`;
