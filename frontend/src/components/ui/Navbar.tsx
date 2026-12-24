import { AnimatePresence, motion, type Variants } from "framer-motion";
import { LogOut } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import { useModelConfig } from "../../contexts/ModelConfigContext";
import { ExitGuard, INSTANT, useMotionTier } from "../../lib/motion";
import {
	DURATION_INSTANT,
	DURATION_ROUTE_STUDENT,
	motionTokens,
} from "../../styles/motion-tokens";
import styles from "./Navbar.module.css";
import { NavTabIndicator } from "./NavTabIndicator";

const NAVBAR_BLUR_SCROLL_Y = 100;

interface NavTab {
	label: string;
	path: string;
	hint: string;
}

const NAV_TABS: NavTab[] = [
	{ label: "萌芽", path: "/sprout", hint: "学习首页" },
	{ label: "繁枝", path: "/branch", hint: "学习路径" },
	{ label: "叶茂", path: "/leaf", hint: "课程学习" },
	{ label: "成林", path: "/forest", hint: "章节测验" },
	{ label: "成森", path: "/canopy", hint: "学习成长" },
];

const navContentVariants: Variants = {
	hidden: {},
	visible: {
		transition: {
			staggerChildren: 0.18,
			delayChildren: 0.06,
		},
	},
};

const navItemVariants: Variants = {
	hidden: { opacity: 0, y: -12 },
	visible: {
		opacity: 1,
		y: 0,
		transition: motionTokens.editorial,
	},
};

/**
 * 菜单从头像处展开（transform-origin 在右上角，贴着头像）：由小到大、由透明到实，
 * 收起时沿原路缩回头像，而不是当场消失。
 */
const dropdownContainerVariants: Variants = {
	hidden: { opacity: 0, scale: 0.92, y: -6 },
	visible: {
		opacity: 1,
		scale: 1,
		y: 0,
		transition: {
			duration: DURATION_ROUTE_STUDENT,
			ease: motionTokens.lazy.ease,
			staggerChildren: 0.045,
			delayChildren: 0.04,
		},
	},
	exit: {
		opacity: 0,
		scale: 0.92,
		y: -6,
		transition: motionTokens.fast,
	},
};

const dropdownItemVariants: Variants = {
	hidden: { opacity: 0, y: -8 },
	visible: {
		opacity: 1,
		y: 0,
		transition: motionTokens.fast,
	},
	exit: {
		opacity: 0,
		y: -4,
		transition: { duration: DURATION_INSTANT },
	},
};

export function Navbar() {
	const navigate = useNavigate();
	const auth = useAuth();
	const { needsSetup } = useModelConfig();
	const reduceMotion = useMotionTier() === "minimal";
	const dropdownId = useId();
	const dropdownRef = useRef<HTMLDivElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);
	const [isScrolled, setIsScrolled] = useState(false);
	const [isDropdownOpen, setIsDropdownOpen] = useState(false);
	const [hasEntered, setHasEntered] = useState(false);
	const [isLoggingOut, setIsLoggingOut] = useState(false);

	const isLoggedIn = Boolean(auth.user);

	useEffect(() => {
		const frame = requestAnimationFrame(() => setHasEntered(true));
		return () => cancelAnimationFrame(frame);
	}, []);

	useEffect(() => {
		const handleScroll = () => {
			const shouldBlur = window.scrollY > NAVBAR_BLUR_SCROLL_Y;
			setIsScrolled((wasScrolled) =>
				wasScrolled === shouldBlur ? wasScrolled : shouldBlur,
			);
		};

		handleScroll();
		window.addEventListener("scroll", handleScroll, { passive: true });
		return () => window.removeEventListener("scroll", handleScroll);
	}, []);

	useEffect(() => {
		if (!isDropdownOpen) return undefined;

		const handlePointerDown = (event: MouseEvent) => {
			const target = event.target;
			if (
				target instanceof Node &&
				dropdownRef.current &&
				!dropdownRef.current.contains(target)
			) {
				setIsDropdownOpen(false);
			}
		};

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") setIsDropdownOpen(false);
		};

		document.addEventListener("mousedown", handlePointerDown);
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("mousedown", handlePointerDown);
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [isDropdownOpen]);

	const closeDropdown = () => setIsDropdownOpen(false);

	const handleLogout = () => {
		closeDropdown();
		setIsLoggingOut(true);
		setTimeout(() => {
			auth.logout();
			navigate("/login");
		}, 1500);
	};

	const avatarLabel = isLoggedIn ? auth.user?.username.charAt(0) : "访";

	return (
		<>
			<header
				data-travel-chrome="nav"
				className={`${styles.navbarWrapper} ${isScrolled ? styles.scrolled : ""}`}
			>
				<motion.nav
					className={styles.navContent}
					aria-label="主导航"
					variants={reduceMotion ? undefined : navContentVariants}
					initial="hidden"
					animate={hasEntered ? "visible" : "hidden"}
				>
					<motion.div variants={reduceMotion ? undefined : navItemVariants}>
						<Link
							className={styles.logoArea}
							to="/sprout"
							aria-label="回到主页"
						>
							<span className={styles.logoPebble} aria-hidden="true">
								<img
									src={`${import.meta.env.BASE_URL}logo.png`}
									alt=""
									className={styles.logoImg}
								/>
							</span>
							<span className={styles.logoBrand}>one-tree</span>
						</Link>
					</motion.div>

					<motion.div
						className={styles.tabBar}
						data-travel-chrome="tabs"
						role="navigation"
						aria-label="学习阶段"
						variants={reduceMotion ? undefined : navItemVariants}
					>
						<NavTabIndicator
							className={styles.tabIndicator}
							animated={!reduceMotion}
						/>
						{NAV_TABS.map((tab) => (
							<NavLink
								key={tab.path}
								to={tab.path}
								data-nav-tab=""
								className={({ isActive }) =>
									`${styles.tabItem} ${isActive ? styles.tabActive : ""}`
								}
								title={tab.hint}
							>
								<span className={styles.tabLabel}>{tab.label}</span>
								<span className={styles.tabHint}>{tab.hint}</span>
							</NavLink>
						))}
					</motion.div>

					<motion.div
						className={styles.menuArea}
						ref={dropdownRef}
						variants={reduceMotion ? undefined : navItemVariants}
					>
						<button
							className={styles.avatarButton}
							type="button"
							onClick={() => setIsDropdownOpen((isOpen) => !isOpen)}
							aria-expanded={isDropdownOpen}
							aria-controls={isDropdownOpen ? dropdownId : undefined}
							aria-label="切换个人菜单"
							aria-haspopup="menu"
						>
							{isLoggedIn && (
								<span
									className={styles.avatarName}
									aria-hidden="true"
									title={auth.user?.username}
								>
									{auth.user?.username}
								</span>
							)}
							<span className={styles.avatarMark} aria-hidden="true">
								{avatarLabel}
							</span>
							{needsSetup && (
								<span
									className={styles.setupDot}
									data-testid="model-setup-dot"
									aria-hidden="true"
								/>
							)}
						</button>

						<AnimatePresence>
							{isDropdownOpen && (
								<motion.div
									ref={menuRef}
									id={dropdownId}
									className={styles.dropdownMenu}
									role="menu"
									aria-label="个人菜单"
									variants={
										reduceMotion ? undefined : dropdownContainerVariants
									}
									initial={reduceMotion ? { opacity: 0 } : "hidden"}
									animate={reduceMotion ? { opacity: 1 } : "visible"}
									exit={reduceMotion ? { opacity: 0 } : "exit"}
									transition={
										reduceMotion ? { duration: DURATION_INSTANT } : undefined
									}
								>
									<ExitGuard within={menuRef} />
									<div className={styles.dropdownHeader}>
										<span className={styles.dropdownName}>
											{isLoggedIn ? auth.user?.username : "个人空间"}
										</span>
										<span className={styles.dropdownMeta}>
											{isLoggedIn ? auth.user?.identifier : "本地会话"}
										</span>
									</div>

									<motion.button
										className={styles.dropdownItem}
										type="button"
										role="menuitem"
										onClick={() => {
											closeDropdown();
											navigate("/sprout?panel=profile");
										}}
										variants={reduceMotion ? undefined : dropdownItemVariants}
										initial={reduceMotion ? { opacity: 0 } : "hidden"}
										animate={reduceMotion ? { opacity: 1 } : "visible"}
									>
										<span className={styles.dropdownSymbol} aria-hidden="true">
											·
										</span>
										<span className={styles.dropdownText}>个人资料</span>
									</motion.button>
									<motion.button
										className={styles.dropdownItem}
										type="button"
										role="menuitem"
										onClick={() => {
											closeDropdown();
											navigate("/settings/models");
										}}
										variants={reduceMotion ? undefined : dropdownItemVariants}
										initial={reduceMotion ? { opacity: 0 } : "hidden"}
										animate={reduceMotion ? { opacity: 1 } : "visible"}
									>
										<span className={styles.dropdownSymbol} aria-hidden="true">
											·
										</span>
										<span className={styles.dropdownText}>模型配置</span>
										{needsSetup && (
											<span
												className={styles.setupDot}
												role="img"
												aria-label="尚未配置模型"
											/>
										)}
									</motion.button>
									<motion.button
										className={styles.dropdownItem}
										type="button"
										role="menuitem"
										onClick={handleLogout}
										variants={reduceMotion ? undefined : dropdownItemVariants}
										initial={reduceMotion ? { opacity: 0 } : "hidden"}
										animate={reduceMotion ? { opacity: 1 } : "visible"}
									>
										<span className={styles.dropdownSymbol} aria-hidden="true">
											—
										</span>
										<span className={styles.dropdownText}>退出登录</span>
									</motion.button>
								</motion.div>
							)}
						</AnimatePresence>
					</motion.div>
				</motion.nav>
			</header>

			{isLoggingOut && createPortal(<LogoutOverlay />, document.body)}
		</>
	);
}

function LogoutOverlay() {
	const reduceMotion = useMotionTier() === "minimal";
	const auth = useAuth();

	return (
		<motion.div
			className={styles.logoutOverlay}
			initial={reduceMotion ? false : { opacity: 0 }}
			animate={{ opacity: 1 }}
			transition={reduceMotion ? INSTANT : motionTokens.routeStudent}
		>
			<motion.div
				className={styles.logoutCard}
				initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
				animate={{ opacity: 1, scale: 1 }}
				transition={reduceMotion ? INSTANT : motionTokens.routeStudent}
			>
				<LogOut aria-hidden="true" className={styles.logoutIcon} />
				<h2>期待再见</h2>
				<p>
					{auth.user?.username ?? "你"}
					，思绪已经安放，随时回来继续你的学习旅程。
				</p>
			</motion.div>
		</motion.div>
	);
}
