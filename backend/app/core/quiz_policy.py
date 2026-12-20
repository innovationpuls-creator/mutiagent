"""章节测验通过线：后端唯一来源。

章节通过（ChapterProgress.state = passed）、解锁下一章、最后一章通过后推进到
下一门课，都用同一个判定 ``score > PASSING_SCORE``。ai-gateway 判分时由后端在
请求体里传入 ``passing_score``，网关只用它生成评语，``passed`` 以后端重算为准。
"""

from __future__ import annotations

PASSING_SCORE = 70


def is_passing_score(score: int) -> bool:
    """严格大于通过线才算通过：70 分不通过，71 分通过。"""
    return score > PASSING_SCORE
