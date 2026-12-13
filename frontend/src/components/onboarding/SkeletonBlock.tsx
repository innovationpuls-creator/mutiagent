import styled from "styled-components";

interface SkeletonBlockProps {
	type: "table" | "heading" | "paragraph" | "code" | "divider" | "list";
}

const HEIGHT_MAP: Record<string, string> = {
	table: "140px",
	heading: "24px",
	paragraph: "50px",
	code: "120px",
	divider: "1px",
	list: "80px",
};

export function SkeletonBlock({ type }: SkeletonBlockProps) {
	const height = HEIGHT_MAP[type] || "50px";

	return <SkeletonWrapper style={{ height }} data-testid="skeleton-block" />;
}

const SkeletonWrapper = styled.div`
  border-radius: var(--radius-sm);
  margin: 14px 0;
  background: var(--color-surface-inset);
  animation: skeleton-breathe var(--duration-breathe) var(--ease-breathe) infinite alternate;

  @keyframes skeleton-breathe {
    from { opacity: 0.56; }
    to { opacity: 0.86; }
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
    opacity: 0.72;
  }
`;
