import { type HTMLMotionProps, motion, useReducedMotion } from "framer-motion";
import { forwardRef, type ReactNode } from "react";
import { motionTokens } from "../../styles/motion-tokens";

export type ButtonVariant =
	| "primary"
	| "secondary"
	| "ghost"
	| "danger"
	| "icon"
	| "dark";

export type ButtonSize = "sm" | "md";

export interface ButtonProps extends HTMLMotionProps<"button"> {
	variant?: ButtonVariant;
	size?: ButtonSize;
	loading?: boolean;
	icon?: ReactNode;
	children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
	function Button(
		{
			variant = "primary",
			size = "md",
			loading = false,
			icon,
			children,
			className,
			disabled,
			type = "button",
			...buttonProps
		},
		ref,
	) {
		const classes = [
			"button",
			`button-${variant}`,
			size === "sm" ? "button-sm" : "",
			className,
		]
			.filter(Boolean)
			.join(" ");

		const reduceMotion = useReducedMotion();

		return (
			<motion.button
				ref={ref}
				type={type}
				className={classes}
				disabled={disabled || loading}
				whileHover={disabled || loading || reduceMotion ? undefined : { y: -1 }}
				whileTap={
					disabled || loading || reduceMotion ? undefined : { scale: 0.98 }
				}
				transition={motionTokens.instant}
				{...buttonProps}
			>
				{icon ? (
					<span className="button-icon-glyph" aria-hidden="true">
						{icon}
					</span>
				) : null}
				{loading ? (
					<span>处理中</span>
				) : children !== undefined && children !== null ? (
					<span>{children}</span>
				) : null}
			</motion.button>
		);
	},
);
