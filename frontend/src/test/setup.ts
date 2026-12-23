/**
 * 所有单测共用的环境设置。
 * 核数固定为 8：动效档位按核数判断，不固定的话测试结果会随运行机器（如 4 核的 CI）变化。
 */
Object.defineProperty(navigator, "hardwareConcurrency", {
	configurable: true,
	get: () => 8,
});
