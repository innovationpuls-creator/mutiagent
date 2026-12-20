import styled from "styled-components";

export const StyledWrapper = styled.div`
  perspective: 1000px;
  display: flex;
  align-items: center;
  justify-content: center;

  .card {
    max-inline-size: calc(100vw - var(--space-32));
    max-block-size: calc(100dvh - var(--space-32));
    transform-style: preserve-3d;
    will-change: transform;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-lg);
    background: var(--color-surface-raised);
    box-shadow: var(--shadow-md);
    overflow: hidden;
  }

  /* 收起时与首页的 AI 角色同一块玻璃：圆角方块（边长的 0.32）、亮边、左上暖光右下鼠尾草 */
  .card.initial,
  .card.WIDGET {
    border-radius: calc(var(--space-80) * 0.32);
    outline: 1px solid var(--glass-border);
    outline-offset: -1px;
    background:
      radial-gradient(circle at 24% 24%, oklch(84% 0.12 63 / 0.36), transparent 36%),
      radial-gradient(circle at 78% 70%, oklch(75% 0.09 135 / 0.24), transparent 34%),
      var(--glass-bg);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
  }

  .card.initial:hover,
  .card.WIDGET:hover {
    transform: translateY(calc(var(--space-4) * -1)) scale(1.01);
    box-shadow: var(--shadow-lg);
  }

  .widget-shell {
    border: 0; background: transparent; cursor: pointer; color: var(--color-text-primary);
    inline-size: 100%;
    block-size: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    transform: translateZ(var(--space-40));
  }

  .widget-shell .eyes[data-hover-face] { display: none; }

  .card:hover .widget-shell .eyes:not([data-hover-face]) { display: none; }
  .card:hover .widget-shell .eyes[data-hover-face] { display: flex; }

  .session-panel {
    inline-size: 100%;
    block-size: 100%;
    display: flex;
    flex-direction: column;
    padding: var(--space-12) var(--space-16) var(--space-16);
    gap: var(--space-8);
    background:
      radial-gradient(circle at 12% 0%, oklch(84% 0.12 63 / 0.16), transparent 32%),
      var(--color-surface-raised);
  }

  /* 头部只占一行：身份、画像进度、执行详情、收起。进度文案交给读屏，不再占第二行。 */
  .session-header {
    display: flex;
    align-items: center;
    gap: var(--space-12);
    min-block-size: var(--space-40);
    border-block-end: 1px solid var(--color-border);
    padding-block-end: var(--space-8);
    flex-shrink: 0;
  }

  .session-title-cluster {
    min-inline-size: 0;
    display: flex;
    align-items: center;
    gap: var(--gap-sm);
  }

  .agent-face {
    position: relative;
    display: grid;
    place-items: center;
    inline-size: var(--space-40);
    min-inline-size: var(--space-40);
    block-size: var(--space-40);
    border-radius: var(--radius-md);
    background: var(--glass-bg);
    border: 1px solid var(--glass-border);
    box-shadow: var(--shadow-sm);
    overflow: hidden;
    --eyes-m: var(--space-40);
  }

  .agent-face-glow {
    position: absolute;
    inset: calc(var(--space-12) * -1);
    border-radius: var(--radius-full);
    background: var(--effect-peach-glow);
    filter: var(--effect-blur-soft);
    opacity: 0.5;
    animation: agent-breathe var(--duration-breathe) var(--ease-breathe) infinite alternate;
  }

  .agent-face[data-ai-state='thinking'] .agent-face-glow,
  .agent-face[data-ai-state='running'] .agent-face-glow {
    background: var(--effect-sage-glow);
    opacity: 0.66;
  }

  .session-title-copy {
    min-inline-size: 0;
  }

  .session-title {
    color: var(--color-text-primary);
    font-size: var(--text-body-sm);
    font-weight: var(--font-weight-medium);
    line-height: 1.4;
    white-space: nowrap;
  }

  /* 画像进度：四格横排，占满标题与按钮之间的空位。 */
  .profile-stepper {
    flex: 1;
    min-inline-size: 0;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-8);
  }

  .profile-stepper ol {
    display: flex;
    align-items: center;
    gap: var(--space-16);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .profile-stepper-count {
    display: none;
    color: var(--color-text-muted);
    font-size: var(--text-caption);
    white-space: nowrap;
  }

  .profile-stepper li {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    color: var(--color-text-muted);
    font-size: var(--text-caption);
    white-space: nowrap;
  }

  .profile-stepper-dot {
    inline-size: var(--space-8);
    block-size: var(--space-8);
    border-radius: var(--radius-full);
    border: 1.5px solid currentColor;
  }

  .profile-stepper li[data-status='completed'] { color: var(--color-success); }
  .profile-stepper li[data-status='completed'] .profile-stepper-dot { background: currentColor; }
  .profile-stepper li[data-status='active'] {
    color: var(--color-primary);
    font-weight: var(--font-weight-medium);
  }
  .profile-stepper li[data-status='active'] .profile-stepper-dot {
    background: currentColor;
    box-shadow: 0 0 0 3px var(--color-primary-soft);
  }

  .session-header .collapse-button { margin-inline-start: 0; }

  .session-icon-button {
    flex-shrink: 0;
    display: grid;
    place-items: center;
    inline-size: var(--space-40);
    block-size: var(--space-40);
    border: none;
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--color-text-secondary);
    cursor: pointer;
    transition: background-color var(--duration-lazy-hover) var(--ease-lazy);
  }

  .session-icon-button:hover,
  .session-icon-button[data-active] {
    background: var(--color-surface-inset);
    color: var(--color-text-primary);
  }

  .session-title-cluster + .session-icon-button { margin-inline-start: auto; }

  .global-error {
    display: flex;
    align-items: center;
    gap: var(--space-12);
    padding: var(--space-8) var(--space-16);
    border-radius: var(--radius-md);
    background: var(--color-error-bg);
    color: var(--color-error);
    font-size: var(--text-caption);
    flex-shrink: 0;
    animation: globalErrorShake 0.4s ease both;

    button {
      margin-left: auto;
      background: none;
      border: none;
      color: var(--color-error);
      font-size: var(--text-h4);
      cursor: pointer;
      padding: 0 var(--space-4);
      line-height: 1;
    }
  }

  @keyframes globalErrorShake {
    0% { transform: translateX(0); }
    20% { transform: translateX(-4px); }
    40% { transform: translateX(4px); }
    60% { transform: translateX(-4px); }
    80% { transform: translateX(4px); }
    100% { transform: translateX(0); }
  }

  .session-workbench {
    position: relative;
    flex: 1;
    min-block-size: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: var(--gap-md);
    align-items: stretch;
    overflow: hidden;
  }

  @media (min-width: 1024px) {
    .session-workbench[data-details] {
      grid-template-columns: minmax(0, 1fr) minmax(280px, 30%);
    }
  }

  .chat-column {
    min-inline-size: 0;
    min-block-size: 0;
    display: flex;
    flex-direction: column;
    position: relative;
  }

  .submit-button {
    min-inline-size: 44px;
    min-block-size: 44px;
    border: none;
    border-radius: var(--radius-full);
    font-family: var(--font-body);
    font-size: var(--text-button);
    font-weight: var(--font-weight-medium);
    cursor: pointer;
    transition:
      transform var(--duration-lazy-hover) var(--ease-lazy),
      opacity var(--duration-lazy-hover) var(--ease-lazy);
  }

  .submit-button {
    background: var(--gradient-coral);
    color: var(--color-text-inverse);
    box-shadow: var(--shadow-sm);
  }

  .submit-button:hover {
    transform: translateY(calc(var(--space-4) * -1));
  }

  .chat-flow {
    flex: 1;
    min-block-size: 0;
    inline-size: 100%;
    padding: var(--space-8) var(--space-4) var(--space-16);
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--gap-md);
  }

  /* 历史很长时，屏幕外的消息不参与渲染，滚动更顺 */
  .chat-flow > * {
    content-visibility: auto;
    contain-intrinsic-size: auto 160px;
  }

  .knowledge-notice-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-16);
    border-radius: var(--radius-md);
    background: var(--color-warning-bg);
    padding: var(--space-16);
    box-shadow: var(--shadow-sm);
  }

  .knowledge-notice-banner h3 {
    margin: 0 0 var(--space-4);
    font-size: var(--text-h5);
    color: var(--color-text-primary);
  }

  .knowledge-notice-banner p {
    margin: 0;
    color: var(--color-text-secondary);
    font-size: var(--text-body-sm);
    line-height: 1.8;
  }












  .chat-empty-state {
    width: fit-content;
    max-inline-size: min(100%, var(--container-narrow));
    border-radius: var(--radius-md);
    padding: var(--space-16) var(--space-24);
    font-family: var(--font-body);
    line-height: 1.8;
    background: var(--color-surface-inset);
    color: var(--color-text-secondary);
  }

  .chat-empty-state p {
    margin: 0;
  }

  /* 开场建议：点了只填进输入框，不直接发送 */
  .chat-suggestions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
    margin: var(--space-12) 0 0;
    padding: 0;
    list-style: none;
  }

  .chat-suggestions button {
    padding: var(--space-4) var(--space-12);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full);
    background: var(--color-surface-raised);
    color: var(--color-text-primary);
    font: inherit;
    font-size: var(--text-body-sm);
    line-height: 1.6;
    cursor: pointer;
    transition: border-color var(--duration-fast) var(--ease-lazy);
  }

  .chat-suggestions button:hover {
    border-color: var(--color-primary);
  }

  .chat-suggestions button:focus-visible {
    outline: 2px solid var(--color-focus-ring);
    outline-offset: 2px;
  }

  /* 输入区是对话列底部的固定页脚，不再浮在消息上方：消息滚动区止于分割线 */
  .composer-container {
    position: relative;
    flex: 0 0 auto;
    z-index: 10;
    padding: var(--space-8) 0 0;
    border-block-start: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .composer-completed-hint {
    font-size: var(--text-caption);
    color: var(--color-primary);
    background: var(--color-primary-soft);
    padding: var(--space-8) var(--space-12);
    border-radius: var(--radius-md);
    margin-inline-start: var(--space-12);
    margin-inline-end: var(--space-12);
    text-align: center;
    border: 1px solid oklch(90% 0.04 140 / 0.3);
    animation: fade-in-hint 0.5s var(--ease-editorial);
  }

  @keyframes fade-in-hint {
    from {
      opacity: 0;
      transform: translateY(4px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .image-preview-box {
    position: relative;
    inline-size: fit-content;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    padding: var(--space-4);
    box-shadow: var(--shadow-sm);
    display: flex;
    align-items: center;
    margin-inline-start: var(--space-12);
  }

  .preview-thumbnail {
    max-block-size: 80px;
    max-inline-size: 120px;
    border-radius: var(--radius-sm);
    object-fit: contain;
  }

  .delete-preview-button {
    position: absolute;
    top: calc(var(--space-4) * -1);
    right: calc(var(--space-4) * -1);
    background: var(--color-surface-inset);
    color: var(--color-text-secondary);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full);
    width: 20px;
    height: 20px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    cursor: pointer;
    box-shadow: var(--shadow-sm);
    transition: transform var(--duration-lazy-hover) var(--ease-lazy);
  }

  .delete-preview-button:hover {
    transform: scale(1.1);
    background: var(--color-error-bg);
    color: var(--color-error);
  }


  .chat-composer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
    border-radius: var(--radius-lg);
    padding: var(--space-4);
    background: var(--glass-bg);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--shadow-sm), inset 0 1px 1px oklch(100% 0 0 / 0.4);
    flex-shrink: 0;
  }

  .composer-model {
    flex-shrink: 0;
  }

  .chat-composer textarea {
    flex: 1 1 12rem;
    min-inline-size: 0;
    padding-inline: var(--space-8);
    min-block-size: 0;
    max-block-size: var(--space-64);
    border: none;
    outline: none;
    resize: none;
    background: transparent;
    color: var(--color-text-primary);
    font-family: var(--font-body);
    font-size: var(--text-body);
    line-height: 1.6;
  }

  .pen-button {
    min-inline-size: 32px;
    min-block-size: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: var(--radius-full);
    background: var(--color-surface-inset);
    color: var(--color-text-secondary);
    cursor: pointer;
    transition:
      transform var(--duration-lazy-hover) var(--ease-lazy),
      background-color var(--duration-lazy-hover) var(--ease-lazy);
    align-self: flex-end;
    margin-bottom: var(--space-4);
  }

  .pen-button:hover {
    transform: translateY(calc(var(--space-2) * -1));
    background: var(--color-secondary-soft);
    color: var(--color-secondary);
  }

  .pen-button:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .chat-composer .submit-button {
    min-inline-size: var(--space-32);
    min-block-size: var(--space-32);
  }

  .chat-composer textarea:disabled,
  .submit-button:disabled {
    cursor: not-allowed;
    opacity: 0.64;
  }

  .composer-completed-cta-panel {
    display: flex;
    justify-content: center;
    align-items: center;
    border-radius: var(--radius-full);
    padding: var(--space-4);
    background: var(--glass-bg);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--shadow-sm), inset 0 1px 1px oklch(100% 0 0 / 0.4);
    flex-shrink: 0;
  }

  .composer-path-actions {
    display: flex;
    justify-content: center;
    gap: var(--space-8);
    padding-inline: var(--space-12);
  }

  .composer-path-actions .button {
    flex: 1 1 0;
  }

  .cta-completed-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-8);
    inline-size: 100%;
    min-block-size: var(--space-48);
    border: none;
    border-radius: var(--radius-full);
    background: var(--color-primary);
    color: var(--color-text-inverse);
    font-family: var(--font-body);
    font-size: var(--text-body);
    font-weight: var(--font-weight-medium);
    cursor: pointer;
    box-shadow: var(--shadow-sm);
    transition:
      transform var(--duration-lazy-hover) var(--ease-lazy),
      background-color var(--duration-lazy-hover) var(--ease-lazy),
      box-shadow var(--duration-lazy-hover) var(--ease-lazy);
  }

  .cta-completed-btn:hover {
    background: var(--color-primary-hover);
    transform: translateY(calc(var(--space-2) * -1)) scale(1.01);
    box-shadow: var(--shadow-md);
  }

  .cta-completed-btn:active {
    transform: translateY(0) scale(0.995);
  }

  .cta-completed-btn .arrow {
    display: inline-block;
    transition: transform var(--duration-lazy-hover) var(--ease-lazy);
  }

  .cta-completed-btn:hover .arrow {
    transform: translateX(var(--space-4));
  }

  @media (prefers-reduced-motion: reduce) {
    .card,
    .collapse-button,
    .submit-button,
    .cta-completed-btn,
    .cta-completed-btn .arrow {
      transition: opacity var(--duration-instant) ease;
      transform: none;
    }

    .agent-face-glow,
    .global-error,
    .composer-completed-hint {
      animation: none;
    }

  }

  @media (max-width: 1023px) {

    .session-workbench {
      grid-template-columns: 1fr;
    }

  }


  @media (max-width: 719px) {
    .session-panel { padding: var(--space-8) var(--space-12) var(--space-12); }
    .agent-face { display: none; }
    .profile-stepper ol { gap: var(--space-4); }
    .profile-stepper-count { display: inline; }
    .profile-stepper li .profile-stepper-label {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .composer-model { flex-basis: 100%; order: -1; }
  }
`;
