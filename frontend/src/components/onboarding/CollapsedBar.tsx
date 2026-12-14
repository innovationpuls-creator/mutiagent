import { motion } from "framer-motion";
import styled from "styled-components";
import { motionTokens } from "../../styles/motion-tokens";
import { formatRunSummary } from "./stepLabels";

interface CollapsedBarProps {
	label: string;
	runStatus: "running" | "completed" | "failed";
	stepCount: number;
	duration: string;
	onClick: () => void;
}

export function CollapsedBar({
	label,
	runStatus,
	stepCount,
	duration,
	onClick,
}: CollapsedBarProps) {
	const summary = formatRunSummary({ label, runStatus, stepCount, duration });

	return (
		<CollapsedButton
			as={motion.button}
			type="button"
			onClick={onClick}
			whileHover={{ background: "var(--color-hover-wash)" }}
			whileTap={{ scale: 0.99 }}
			transition={motionTokens.fast}
		>
			<span className="summary" title={summary}>
				{summary}
			</span>
			<span className="chevron">展开详情</span>
		</CollapsedButton>
	);
}

const CollapsedButton = styled.button`
  border: none;
  background: transparent;
  display: flex;
  align-items: center;
  gap: var(--space-8);
  font-family: var(--font-body);
  font-size: var(--text-caption);
  color: var(--color-text-secondary);
  cursor: pointer;
  width: 100%;
  text-align: left;
  padding: var(--space-8) var(--space-12);
  border-radius: var(--radius-md);
  transition:
    background var(--duration-lazy-hover) var(--ease-lazy),
    opacity var(--duration-lazy-hover) var(--ease-lazy);

  &:hover {
    background: var(--color-hover-wash);
  }

  /* 一行放下：摘要过长时省略，完整内容在悬停提示和展开后的日志里 */
  .summary {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chevron {
    color: var(--color-text-muted);
    font-size: var(--text-caption);
    margin-left: auto;
    flex-shrink: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    &:hover {
      background: var(--color-hover-wash);
    }
  }
`;
