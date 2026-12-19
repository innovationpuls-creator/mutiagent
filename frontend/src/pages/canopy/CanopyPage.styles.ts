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
  .card-header p,
  .milestone-item p {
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

  .network-link {
    stroke: oklch(42% 0.035 235 / 0.18);
    stroke-width: 2.25;
    opacity: 0.72;
  }

  .network-link.is-completed {
    stroke: oklch(75% 0.09 135 / 0.48);
  }

  .network-link.is-highlighted {
    stroke: var(--color-primary);
    opacity: 1;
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

  .course-node .node-glow {
    opacity: 0;
  }

  .course-node-completed .node-glow {
    fill: url(#completed-glow);
    opacity: 0.9;
  }

  .course-node-in_progress .node-glow {
    fill: url(#inprogress-glow);
    opacity: 0.9;
    animation: canopy-breathe var(--duration-breathe) var(--ease-breathe) infinite alternate;
  }

  .course-node[data-offscreen] .node-glow {
    animation-play-state: paused;
  }

  .course-node-locked .node-glow {
    fill: oklch(80% 0.02 240 / 0.18);
    opacity: 0.34;
  }

  /* 圆盘配色和繁枝关卡一致：学完浅绿、正在学白底珊瑚描边、没解锁灰 */
  .course-node-completed .node-shell {
    fill: oklch(93% 0.05 145);
    stroke: oklch(80% 0.07 145);
  }

  .course-node-in_progress .node-shell {
    fill: oklch(99.5% 0.008 80);
    stroke: var(--color-primary);
    stroke-width: 3;
  }

  .course-node-locked .node-shell {
    fill: oklch(92% 0.01 75);
    stroke: oklch(86% 0.01 75);
  }

  .node-shell {
    stroke-width: 1.5;
  }

  .course-node .node-icon {
    pointer-events: none;
    transform-box: fill-box;
    transform-origin: center;
    transition: transform var(--duration-lazy-hover) var(--ease-lazy);
  }

  .course-node-locked .node-icon {
    filter: grayscale(0.9);
    opacity: 0.5;
  }

  .course-node.is-hovered .node-glow,
  .course-node:focus-visible .node-glow {
    transform: scale(1.22);
    opacity: 1;
  }

  .course-node.is-hovered .node-shell,
  .course-node:focus-visible .node-shell,
  .course-node.is-hovered .node-icon,
  .course-node:focus-visible .node-icon {
    transform: scale(1.1);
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
  .node-text {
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

  .canopy-facts {
    display: grid;
    margin: 0;
  }

  .canopy-facts div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-12);
    padding-block: var(--space-12);
    border-block-start: 1px solid var(--color-border);
  }

  .canopy-facts dt {
    color: var(--color-text-secondary);
    font-size: var(--text-body-sm);
  }

  .canopy-facts dd {
    margin: 0;
    color: var(--color-secondary);
    font-size: var(--text-h5);
    font-weight: var(--font-weight-medium);
    white-space: nowrap;
  }

  .timeline-card {
    grid-area: timeline;
    display: grid;
    gap: var(--gap-md);
    padding: var(--space-32) var(--space-40) var(--space-40);
    border-block-start: 1px solid var(--color-border);
  }

  .milestones-list {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: var(--gap-md);
  }

  .milestone-item {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-8);
    align-items: flex-start;
    align-content: start;
  }

  .milestone-item::before {
    content: '';
    position: absolute;
    /* 与圆点中心对齐：圆点半径 */
    inset-block-start: var(--space-12);
    inset-inline-start: var(--space-24);
    inset-inline-end: calc(var(--gap-md) * -1);
    border-block-start: 1px solid var(--color-border);
  }

  .milestone-item:last-child::before {
    display: none;
  }

  .milestone-dot {
    inline-size: var(--space-24);
    block-size: var(--space-24);
    border-radius: var(--radius-full);
    background: var(--color-surface-inset);
    border: 1px solid var(--color-border);
  }

  .milestone-reached .milestone-dot,
  .milestone-active .milestone-dot {
    background: var(--color-accent-sage);
    border-color: var(--color-accent-sage);
  }

  .milestone-active .milestone-dot {
    box-shadow: var(--shadow-glow);
  }

  .milestone-locked {
    opacity: 0.58;
  }

  .milestone-item .date {
    grid-column: 1;
    width: fit-content;
    font-size: var(--text-caption);
    color: var(--color-text-muted);
    font-family: var(--font-mono);
    white-space: nowrap;
  }

  .milestone-item .details strong {
    display: block;
    margin-block-end: var(--space-4);
    color: var(--color-text-primary);
    font-size: var(--text-body-sm);
    font-weight: var(--font-weight-medium);
    line-height: 1.5;
  }

  .milestone-item .details {
    grid-column: 1;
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

    .milestones-list {
      grid-template-columns: 1fr;
    }

    .milestone-item {
      grid-template-columns: var(--space-24) auto 1fr;
      gap: var(--space-12);
    }

    .milestone-item::before {
      inset-block-start: var(--space-24);
      inset-block-end: calc(var(--space-16) * -1);
      inset-inline-start: var(--space-12);
      inset-inline-end: auto;
      transform: translateX(-50%);
      border-block-start: none;
      border-inline-start: 1px solid var(--color-border);
    }

    .milestone-item .date,
    .milestone-item .details {
      grid-column: auto;
    }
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
  --cn-ring-rate: oklch(70% 0.12 150);
  --cn-ring-score: oklch(68% 0.1 240);
  --cn-ring-track: oklch(55% 0.04 55 / 0.12);
  /* 图例数字用同色相的深一档，浅底上读得清 */
  --cn-ring-stage-ink: oklch(55% 0.15 40);
  --cn-ring-rate-ink: oklch(50% 0.12 150);
  --cn-ring-score-ink: oklch(48% 0.11 240);
  --cn-rule: oklch(55% 0.04 55 / 0.16);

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
    grid-template-columns: minmax(0, 1fr) auto auto;
    grid-template-areas:
      "hero rings tree"
      "facts facts facts";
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
    font-size: clamp(2.6rem, 5vw, 4.5rem);
    font-weight: var(--font-weight-medium);
    letter-spacing: -0.02em;
    line-height: 1.05;
  }
  .canopy-kicker {
    color: var(--color-primary-text);
    font-size: var(--text-body-sm);
    letter-spacing: 0.04em;
  }
  .growth-rings-block {
    grid-area: rings;
    display: flex;
    align-items: center;
    gap: var(--space-24);
  }
  .growth-rings {
    inline-size: 11rem;
    block-size: 11rem;
    transform: rotate(-90deg);
  }
  .growth-ring-track,
  .growth-ring-fill {
    fill: none;
    stroke-width: 10;
    stroke-linecap: round;
  }
  .growth-ring-track {
    stroke: var(--cn-ring-track);
  }
  [data-ring="stage"] .growth-ring-fill {
    stroke: var(--cn-ring-stage);
  }
  [data-ring="rate"] .growth-ring-fill {
    stroke: var(--cn-ring-rate);
  }
  [data-ring="score"] .growth-ring-fill {
    stroke: var(--cn-ring-score);
  }
  .growth-rings-legend {
    display: grid;
    gap: var(--space-8);
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--color-text-secondary);
    font-size: var(--text-caption);
  }
  /* 图例像 Apple 健身的摘要：圆点 + 名字一行，下面一行彩色大数字 */
  .growth-rings-legend {
    gap: var(--space-12);
  }
  .growth-rings-legend li {
    display: grid;
    grid-template-columns: auto auto;
    justify-content: start;
    align-items: center;
    gap: 0 var(--space-8);
    white-space: nowrap;
  }
  .growth-rings-legend strong {
    grid-column: 2;
    color: var(--cn-ring-stage-ink);
    font-family: var(--font-heading);
    font-size: var(--text-h4);
    font-weight: var(--font-weight-medium);
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }
  .growth-rings-legend [data-ring="rate"] strong {
    color: var(--cn-ring-rate-ink);
  }
  .growth-rings-legend [data-ring="score"] strong {
    color: var(--cn-ring-score-ink);
  }
  .growth-rings-legend li::before {
    content: "";
    inline-size: var(--space-8);
    block-size: var(--space-8);
    border-radius: var(--radius-full);
    background: var(--cn-ring-stage);
  }
  .growth-rings-legend [data-ring="rate"]::before {
    background: var(--cn-ring-rate);
  }
  .growth-rings-legend [data-ring="score"]::before {
    background: var(--cn-ring-score);
  }
  .growth-tree-panel {
    grid-area: tree;
    inline-size: 12rem;
    margin: 0;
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
    font-size: clamp(1.9rem, 3vw, 2.75rem);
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
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border-block: 1px solid var(--cn-rule);
  }
  .canopy-facts div {
    flex-direction: column-reverse;
    align-items: flex-start;
    gap: var(--space-4);
    padding: var(--space-20) 0;
    border: 0;
  }
  .canopy-facts div + div {
    padding-inline-start: var(--space-32);
    border-inline-start: 1px solid var(--cn-rule);
  }
  .canopy-facts dd {
    color: var(--color-text-primary);
    font-size: clamp(2rem, 3.2vw, 2.75rem);
    line-height: 1.1;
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
  /* 成长报告是页面上唯一的一张卡片 */
  .canopy-layout > .growth-report {
    border: 0;
    border-radius: var(--radius-xl);
    background: var(--color-surface);
    box-shadow: var(--shadow-md);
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
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas:
        "hero hero"
        "rings tree"
        "facts facts";
    }
  }
  @media (max-width: 767px) {
    .graph-section,
    .stats-section,
    .timeline-card {
      padding: 0;
    }
    .growth-rings {
      inline-size: 8rem;
      block-size: 8rem;
    }
    .growth-tree-panel {
      inline-size: 6rem;
    }
    .canopy-facts div + div {
      padding-inline-start: var(--space-16);
    }
  }
`;
