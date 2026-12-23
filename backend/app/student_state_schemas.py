"""学生当前状态的请求/响应：年级，以及还没确认完的课程草案。"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class ProfileGradeUpdateRequest(BaseModel):
    current_grade: str = Field(min_length=1, max_length=64)


class ProfileGradeRead(BaseModel):
    current_grade: str
    grade_year: str
    # 下一学年的年级，用于“开始规划下一学年”；毕业年级为 None。
    next_grade: str | None = None


class UnfinishedDraftCourseRead(BaseModel):
    title: str
    purpose: str
    source_mode: Literal["textbook", "general"] = "textbook"
    source_textbook_title: str = ""


class UnfinishedDraftRead(BaseModel):
    # 用这个会话继续对话，就能接着确认或修改草案。
    session_id: str
    # confirmed 表示草案已确认，但正式学习路径还没有生成成功。
    status: Literal["draft", "risk_pending", "confirmed"]
    grade_year: str
    grade_name: str
    learning_topic: str
    courses: list[UnfinishedDraftCourseRead]
    risk_warnings: list[str] = Field(default_factory=list)
    updated_at: datetime


class UnfinishedDraftResponse(BaseModel):
    draft: UnfinishedDraftRead | None = None
