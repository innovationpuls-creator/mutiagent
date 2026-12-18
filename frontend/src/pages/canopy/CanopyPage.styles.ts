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
  .course-node .node-shell,
  .course-node .node-core {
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

  .course-node-locked .node-glow {
    fill: oklch(80% 0.02 240 / 0.18);
    opacity: 0.34;
  }

  .course-node-completed .node-shell {
    fill: oklch(75% 0.09 135);
    stroke: oklch(66% 0.09 135);
  }

  .course-node-in_progress .node-shell {
    fill: var(--color-primary);
    stroke: var(--color-primary-hover);
  }

  .course-node-locked .node-shell {
    fill: oklch(90% 0.01 240);
    stroke: oklch(80% 0.02 240);
  }

  .node-shell {
    stroke-width: 2;
  }

  .node-core {
    fill: var(--color-surface-raised);
    opacity: 0.84;
  }

  .course-node.is-hovered .node-glow,
  .course-node:focus-visible .node-glow {
    transform: scale(1.22);
    opacity: 1;
  }

  .course-node.is-hovered .node-shell,
  .course-node:focus-visible .node-shell {
    transform: scale(1.12);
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
    padding-block: calc(var(--space-80) + var(--space-24)) var(--space-48);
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
    .course-node .node-core {
      animation: none;
      transition: opacity var(--duration-instant) ease;
      transform: none;
    }
  }
`;
