from __future__ import annotations

import base64
import binascii
import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.quiz_policy import PASSING_SCORE
from app.core.security import MAX_PASSWORD_BYTES, PASSWORD_BYTE_LIMIT_MESSAGE

AuthType = Literal["password", "oauth"]
UserRole = Literal["student", "admin"]
AdminBatchAction = Literal["activate", "deactivate", "delete", "set_role"]

_EMAIL_RE = re.compile(r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$")
_PHONE_RE = re.compile(r"^1[3-9]\d[\s]?\d{4}[\s]?\d{4}$")
_IDENTIFIER_EXPLAIN = "请输入有效的邮箱或手机号（11 位中国大陆手机号）"
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_IMAGE_DATA_URL_LENGTH = 12 * 1024 * 1024
_IMAGE_SIGNATURES = {
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/webp": (b"RIFF", b"WEBP"),
}


def _validate_identifier(value: str) -> str:
    trimmed = value.strip()
    if _EMAIL_RE.match(trimmed) or _PHONE_RE.match(trimmed):
        return trimmed
    raise ValueError(_IDENTIFIER_EXPLAIN)


def _validate_required_text(value: str) -> str:
    trimmed = value.strip()
    if not trimmed:
        raise ValueError("不能为空")
    return trimmed


def _validate_password_bytes(value: str) -> str:
    if len(value.encode("utf-8")) > MAX_PASSWORD_BYTES:
        raise ValueError(PASSWORD_BYTE_LIMIT_MESSAGE)
    return value


def _validate_class_name_is_not_identifier(identifier: str, class_name: str) -> None:
    if identifier.strip() == class_name.strip():
        raise ValueError("班级不能填写登录标识")


def _validate_image_attachment(value: str | None) -> str | None:
    if value is None:
        return None
    if len(value) > MAX_IMAGE_DATA_URL_LENGTH:
        raise ValueError("图片不能超过 8 MB。")
    if not value.startswith("data:") or ";base64," not in value:
        raise ValueError("图片必须使用 PNG、JPEG 或 WebP 的 Base64 数据。")

    header, encoded = value[5:].split(";base64,", 1)
    if header not in _IMAGE_SIGNATURES:
        raise ValueError("只支持 PNG、JPEG 或 WebP 图片。")
    try:
        image_bytes = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("图片 Base64 数据无效。") from exc
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise ValueError("图片不能超过 8 MB。")

    signatures = _IMAGE_SIGNATURES[header]
    if header == "image/webp":
        valid_signature = (
            len(image_bytes) >= 12
            and image_bytes.startswith(signatures[0])
            and image_bytes[8:12] == signatures[1]
        )
    else:
        valid_signature = image_bytes.startswith(signatures[0])
    if not valid_signature:
        raise ValueError("图片文件内容与声明的格式不匹配。")
    return value


# ── Auth ──


class LoginRequest(BaseModel):
    account: str = Field(min_length=3, max_length=128)
    password: str = Field(min_length=6, max_length=128)

    @field_validator("account")
    @classmethod
    def validate_account(cls, v: str) -> str:
        return _validate_identifier(v)

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        return _validate_password_bytes(v)


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=64)
    identifier: str = Field(min_length=3, max_length=128)
    password: str = Field(min_length=6, max_length=128)
    confirm_password: str = Field(min_length=6, max_length=128)
    school: str = Field(min_length=1, max_length=128)
    major: str = Field(min_length=1, max_length=128)
    class_name: str = Field(min_length=1, max_length=128)

    @field_validator("identifier")
    @classmethod
    def validate_identifier(cls, v: str) -> str:
        return _validate_identifier(v)

    @field_validator("username", "school", "major", "class_name")
    @classmethod
    def validate_required_text(cls, v: str) -> str:
        return _validate_required_text(v)

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        return _validate_password_bytes(v)

    @field_validator("confirm_password")
    @classmethod
    def passwords_match(cls, confirm_password: str, info: object) -> str:
        _validate_password_bytes(confirm_password)
        data = getattr(info, "data", {})
        if "password" in data and data["password"] != confirm_password:
            raise ValueError("两次输入的密码不一致")
        return confirm_password

    @model_validator(mode="after")
    def class_name_must_not_equal_identifier(self) -> "RegisterRequest":
        _validate_class_name_is_not_identifier(self.identifier, self.class_name)
        return self


class UserRead(BaseModel):
    uid: str
    username: str
    identifier: str
    role: UserRole
    school: str
    major: str
    class_name: str
    provider: str
    is_active: bool
    created_at: datetime
    last_login_at: datetime | None


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    auth_type: AuthType
    user: UserRead


class AdminAccountCreateRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    identifier: str = Field(min_length=3, max_length=128)
    password: str = Field(min_length=6, max_length=128)
    role: UserRole
    is_active: bool = True
    school: str = Field(min_length=1, max_length=128)
    major: str = Field(min_length=1, max_length=128)
    class_name: str = Field(min_length=1, max_length=128)

    @field_validator("identifier")
    @classmethod
    def validate_identifier(cls, v: str) -> str:
        return _validate_identifier(v)

    @field_validator("username", "school", "major", "class_name")
    @classmethod
    def validate_required_text(cls, v: str) -> str:
        return _validate_required_text(v)

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        return _validate_password_bytes(v)

    @model_validator(mode="after")
    def class_name_must_not_equal_identifier(self) -> "AdminAccountCreateRequest":
        _validate_class_name_is_not_identifier(self.identifier, self.class_name)
        return self


class AdminAccountUpdateRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    identifier: str = Field(min_length=3, max_length=128)
    role: UserRole
    is_active: bool
    password: str | None = Field(default=None, min_length=6, max_length=128)
    school: str = Field(min_length=1, max_length=128)
    major: str = Field(min_length=1, max_length=128)
    class_name: str = Field(min_length=1, max_length=128)

    @field_validator("identifier")
    @classmethod
    def validate_identifier(cls, v: str) -> str:
        return _validate_identifier(v)

    @field_validator("username", "school", "major", "class_name")
    @classmethod
    def validate_required_text(cls, v: str) -> str:
        return _validate_required_text(v)

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str | None) -> str | None:
        if not v:
            return v
        return _validate_password_bytes(v)

    @model_validator(mode="after")
    def class_name_must_not_equal_identifier(self) -> "AdminAccountUpdateRequest":
        _validate_class_name_is_not_identifier(self.identifier, self.class_name)
        return self


class AdminAccountBatchRequest(BaseModel):
    action: AdminBatchAction
    uids: list[str] = Field(min_length=1)
    role: UserRole | None = None

    @model_validator(mode="after")
    def validate_role_for_action(self) -> "AdminAccountBatchRequest":
        if self.action == "set_role" and self.role is None:
            raise ValueError("批量修改角色时必须提供 role")
        return self


class AdminAccountImportRequest(BaseModel):
    csv_text: str = Field(min_length=1)


class AdminAccountImportFailure(BaseModel):
    row: int
    identifier: str | None = None
    reason: str


class AdminAccountImportResponse(BaseModel):
    created: int
    updated: int
    failed: int
    failures: list[AdminAccountImportFailure] = Field(default_factory=list)


class CultivationProgramRead(BaseModel):
    program_id: str
    admin_uid: str
    admin_name: str
    admin_identifier: str
    school: str
    major: str
    class_name: str
    courses: list[dict] = Field(default_factory=list)
    published_at: datetime | None
    updated_at: datetime


class CultivationProgramSaveRequest(BaseModel):
    courses: list[dict] = Field(default_factory=list)
    school: str | None = Field(default=None, max_length=128)
    major: str | None = Field(default=None, max_length=128)
    class_name: str | None = Field(default=None, max_length=128)


class DataOverviewResponse(BaseModel):
    accounts: dict[str, int]
    cohorts: int
    programs: int
    learning_data: dict[str, int]


class DataCohortRead(BaseModel):
    school: str
    major: str
    class_name: str
    student_count: int
    admin_count: int
    has_program: bool
    program_admin_name: str | None = None
    program_updated_at: datetime | None = None


class UserLearningDataRead(BaseModel):
    user: UserRead
    profile: dict | None = None
    year_learning_paths: list[dict] = Field(default_factory=list)
    course_outlines: list[dict] = Field(default_factory=list)
    chapter_quizzes: list[dict] = Field(default_factory=list)
    chapter_progress: list[dict] = Field(default_factory=list)
    chapter_weaknesses: list[dict] = Field(default_factory=list)
    resource_quality: list[dict] = Field(default_factory=list)
    conversation_sessions: list[dict] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: Literal["ok", "error"]
    database: Literal["connected", "unavailable"]


class LivenessResponse(BaseModel):
    status: Literal["ok"]


# ── Knowledge Base ──

KnowledgeSourceStatus = Literal["enabled", "disabled"]
KnowledgeSourceDownloadStatus = Literal["unverified", "verified", "failed"]
KnowledgeSourceParseStatus = Literal["unverified", "supported", "failed"]
KnowledgeSourceLicenseReviewStatus = Literal["unreviewed", "approved", "rejected"]
KnowledgeSourceHumanReviewStatus = Literal["unreviewed", "reviewed"]

TextbookIngestionStatus = Literal[
    "not_started",
    "processing",
    "failed",
    "ready_for_outline_review",
    "completed",
]
TextbookOutlineReviewStatus = Literal["unreviewed", "approved"]
TextbookStudentAvailabilityStatus = Literal[
    "draft",
    "published",
    "unpublished",
    "archived",
]

KnowledgeBaseIngestionJobStatus = Literal["queued", "running", "failed", "completed"]
KnowledgeGapStatus = Literal[
    "open",
    "material_searching",
    "material_found",
    "resolved",
    "closed",
]
KnowledgeGapNoticeType = Literal["knowledge_gap_resolved"]
KnowledgeGapNoticeAction = Literal["regenerate_learning_path_intake"]
TextbookExtensionResourceRenderMode = Literal["reader", "video", "webpage"]


class KnowledgeSourceStatusContract(BaseModel):
    status: KnowledgeSourceStatus
    download_status: KnowledgeSourceDownloadStatus
    parse_status: KnowledgeSourceParseStatus
    license_review_status: KnowledgeSourceLicenseReviewStatus
    human_review_status: KnowledgeSourceHumanReviewStatus


class TextbookStatusContract(BaseModel):
    ingestion_status: TextbookIngestionStatus
    outline_review_status: TextbookOutlineReviewStatus
    student_availability_status: TextbookStudentAvailabilityStatus


class KnowledgeBaseIngestionJobStatusContract(BaseModel):
    status: KnowledgeBaseIngestionJobStatus


class KnowledgeGapStatusContract(BaseModel):
    status: KnowledgeGapStatus


class KnowledgeGapNoticeActionPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: KnowledgeGapNoticeAction
    learning_topic: str
    textbook_id: str


class KnowledgeGapNoticeStatusContract(BaseModel):
    notice_type: KnowledgeGapNoticeType
    action_payload: KnowledgeGapNoticeActionPayload


class TextbookExtensionResourceRenderModeContract(BaseModel):
    render_mode: TextbookExtensionResourceRenderMode


class KnowledgeSourceCreateRequest(BaseModel):
    source_id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=256)
    base_url: str = Field(default="", max_length=1024)
    status: KnowledgeSourceStatus = "enabled"
    source_kind: str = Field(default="", max_length=64)
    download_requirement: str = ""
    ai_search_requirement: str = ""
    download_status: KnowledgeSourceDownloadStatus = "unverified"
    parse_status: KnowledgeSourceParseStatus = "unverified"
    license_review_status: KnowledgeSourceLicenseReviewStatus = "unreviewed"
    human_review_status: KnowledgeSourceHumanReviewStatus = "unreviewed"


class KnowledgeSourceRead(KnowledgeSourceCreateRequest):
    model_config = ConfigDict(from_attributes=True)


class TextbookCreateRequest(BaseModel):
    textbook_id: str = Field(min_length=1, max_length=64)
    source_id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=256)
    original_title: str = Field(default="", max_length=256)
    language: str = Field(default="", max_length=32)
    translated_language: str = Field(default="", max_length=32)
    description: str = ""
    tags: list[str] = Field(default_factory=list)
    download_url: str = Field(default="", max_length=1024)
    file_asset_url: str = Field(default="", max_length=1024)
    outline: dict[str, object] = Field(default_factory=dict)
    ingestion_status: TextbookIngestionStatus = "not_started"
    outline_review_status: TextbookOutlineReviewStatus = "unreviewed"
    student_availability_status: TextbookStudentAvailabilityStatus = "draft"
    ingestion_error_message: str = ""


class TextbookRead(TextbookCreateRequest):
    model_config = ConfigDict(from_attributes=True)

    published_at: datetime | None = None
    unpublished_at: datetime | None = None
    archived_at: datetime | None = None


class TextbookSectionContentCreateRequest(BaseModel):
    section_content_id: str = Field(min_length=1, max_length=64)
    section_id: str = Field(min_length=1, max_length=128)
    parent_section_id: str | None = Field(default=None, max_length=128)
    order_index: int = 0
    title: str = Field(min_length=1, max_length=256)
    original_title: str = Field(default="", max_length=256)
    content_original: str = ""
    content_zh: str = ""
    content_char_count: int = 0


class TextbookSectionContentRead(TextbookSectionContentCreateRequest):
    model_config = ConfigDict(from_attributes=True)

    textbook_id: str


class StructuredTextbookCreateRequest(BaseModel):
    textbook: TextbookCreateRequest
    sections: list[TextbookSectionContentCreateRequest]


class KnowledgeBaseIngestionJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    job_id: str
    textbook_id: str
    job_type: str
    status: KnowledgeBaseIngestionJobStatus
    error_message: str
    attempt_count: int
    max_attempts: int
    available_at: datetime
    lease_expires_at: datetime | None
    worker_id: str | None
    request_id: str | None
    created_at: datetime
    updated_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class KnowledgeGapRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    gap_id: str
    normalized_topic: str
    trigger_count: int
    follow_count: int
    latest_triggered_at: datetime | None
    student_goal_summaries: list[str]
    status: KnowledgeGapStatus
    resolved_textbook_id: str | None
    resolved_at: datetime | None


class KnowledgeGapAdminRead(KnowledgeGapRead):
    sources: list[KnowledgeSourceRead] = Field(default_factory=list)
    actions: list[str] = Field(default_factory=list)


class KnowledgeGapFindMaterialsResponse(BaseModel):
    gap: KnowledgeGapRead
    sources: list[KnowledgeSourceRead]


class KnowledgeGapUploadResponse(BaseModel):
    gap: KnowledgeGapRead
    textbook: TextbookRead


class KnowledgeBaseSourceResult(BaseModel):
    source_result_id: str = Field(min_length=1, max_length=128)
    title: str = Field(min_length=1, max_length=256)
    original_title: str = Field(default="", max_length=256)
    language: str = Field(default="", max_length=32)
    source_url: str = Field(min_length=1, max_length=1024)
    source_type: Literal["pdf", "html"]
    provider_name: str = Field(default="", max_length=256)
    description: str = ""
    tags: list[str] = Field(default_factory=list)
    parseability_score: int = Field(ge=0, le=100)
    parseability_reason: str = ""
    topic_summary: str = ""
    is_recommended: bool = False
    already_imported: bool = False
    textbook_id: str | None = None


class KnowledgeBaseSourceConfirmRequest(BaseModel):
    source_result: KnowledgeBaseSourceResult


class KnowledgeBaseSourceConfirmResponse(BaseModel):
    textbook: TextbookRead
    job: KnowledgeBaseIngestionJobRead


class KnowledgeGapFollowRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    follow_id: str
    gap_id: str
    user_uid: str
    created_at: datetime


class KnowledgeGapNoticeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    notice_id: str
    gap_id: str
    user_uid: str
    notice_type: KnowledgeGapNoticeType
    title: str
    body: str
    action_label: str
    action_payload: KnowledgeGapNoticeActionPayload
    read_at: datetime | None
    created_at: datetime


class TextbookExtensionResourceCreateRequest(BaseModel):
    resource_id: str = Field(min_length=1, max_length=64)
    section_id: str = Field(min_length=1, max_length=128)
    resource_type: str = Field(default="", max_length=64)
    title_zh: str = Field(min_length=1, max_length=256)
    description_zh: str = ""
    render_mode: TextbookExtensionResourceRenderMode = "reader"
    url: str = Field(default="", max_length=1024)
    cover_url: str = Field(default="", max_length=1024)
    source_name: str = Field(default="", max_length=256)
    status: str = Field(default="", max_length=32)


class TextbookExtensionResourceRead(TextbookExtensionResourceCreateRequest):
    model_config = ConfigDict(from_attributes=True)

    textbook_id: str


# ── Chat ──


def require_text_or_image(text: str, has_image: bool) -> None:
    """只有图片时文字可以为空，两样都没有才算空消息。"""
    if not text.strip() and not has_image:
        raise ValueError("文字和图片不能都为空。")


class ChatStartRequest(BaseModel):
    query: str = Field(max_length=4000)
    has_image: bool = Field(
        default=False,
        description="首条消息是否带图片；图片本身随 /api/chat/message 发送",
    )

    @model_validator(mode="after")
    def validate_not_empty(self) -> ChatStartRequest:
        require_text_or_image(self.query, self.has_image)
        return self


class ChatMessageRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=80)
    message: str = Field(max_length=4000)
    image_attachment: str | None = Field(
        default=None, description="Base64 encoded image attachment"
    )

    @field_validator("image_attachment")
    @classmethod
    def validate_image_attachment(cls, value: str | None) -> str | None:
        return _validate_image_attachment(value)

    @model_validator(mode="after")
    def validate_not_empty(self) -> ChatMessageRequest:
        require_text_or_image(self.message, bool(self.image_attachment))
        return self


class ChatResponse(BaseModel):
    session_id: str
    reply_text: str | None = None
    profile: dict | None = None
    year_learning_paths: dict | None = None
    course_knowledge: dict | None = None


class SessionStateResponse(BaseModel):
    session_id: str
    user_uid: str
    messages: list[dict] = Field(default_factory=list)
    profile: dict | None = None
    year_learning_paths: dict | None = None
    latest_grade_year: str | None = None
    course_knowledge: dict | None = None
    updated_at: datetime


# ── Learning Path ──


class YearLearningPathsReadResponse(BaseModel):
    year_learning_paths: dict[str, dict]
    updated_at: datetime | None = None


BranchCourseStatus = Literal["completed", "current", "locked"]
CourseSourceMode = Literal["textbook", "general"]


class BranchCourseNodeRead(BaseModel):
    course_node_id: str
    course_or_chapter_theme: str
    course_goal: str
    status: BranchCourseStatus
    has_outline: bool
    # general 表示这门课没有合适教材，内容由 AI 编写。
    source_mode: CourseSourceMode = "textbook"


class BranchYearRead(BaseModel):
    grade_id: str
    grade_name: str
    has_courses: bool
    has_outline_content: bool
    is_clickable: bool
    current_course_id: str | None = None
    courses: list[BranchCourseNodeRead]


class BranchOverviewReadResponse(BaseModel):
    years: dict[str, BranchYearRead]
    updated_at: datetime | None = None


class CanopyCourseNode(BaseModel):
    id: str
    title: str
    grade: str
    status: str
    # 该课已通过章节 best_score 的平均（四舍五入）；没有已通过章节为 None。
    score: int | None = None
    description: str
    prerequisite_ids: list[str] = Field(default_factory=list)


class CanopyMilestone(BaseModel):
    date: str
    title: str
    desc: str
    reached: bool


class CanopyOverviewResponse(BaseModel):
    courses: list[CanopyCourseNode] = Field(default_factory=list)
    growth_stage: int
    completed_count: int
    active_rate: int
    avg_score: int
    # 章节测验交卷次数；系统不记录学习时长，不再按完成章数估算"专注时长"。
    quiz_attempts: int
    milestones: list[CanopyMilestone] = Field(default_factory=list)
    # 最近一次章节通过（ChapterProgress.passed_at 最新）所属课程；从未通过为 None。
    focus_course_id: str | None = None


LeafAccessState = Literal["available", "locked"]


class LeafCourseRead(BaseModel):
    course_node_id: str
    grade_id: str
    course_or_chapter_theme: str
    course_goal: str
    status: BranchCourseStatus
    has_outline: bool
    # general 表示这门课没有合适教材，内容由 AI 编写。
    source_mode: CourseSourceMode = "textbook"


class LeafGenerationStatusRead(BaseModel):
    course_node_id: str
    chapter_section_id: str
    status: Literal["running"]
    message: str


class LeafChapterProgressRead(BaseModel):
    chapter_id: str
    state: Literal["locked", "available", "passed"]
    best_score: int = 0
    latest_attempt_id: str | None = None
    # 最近一次作答的分数与是否通过；没有作答为 None。
    latest_score: int | None = None
    latest_passed: bool | None = None
    # 通过判定为 score > passing_score。
    passing_score: int = PASSING_SCORE
    # 最近一次作答未通过时，失分知识点所在的本章小节 id（按题目顺序去重）。
    weak_section_ids: list[str] = Field(default_factory=list)


LeafPhaseStatus = Literal["completed", "failed"]


class LeafSectionProgressRead(BaseModel):
    """Per-phase checkpoint status of one section; absent phase = not run yet."""

    markdown: LeafPhaseStatus | None = None
    video: LeafPhaseStatus | None = None
    animation: LeafPhaseStatus | None = None
    compose: LeafPhaseStatus | None = None


class LeafCourseReadResponse(BaseModel):
    chapter_progress: list[LeafChapterProgressRead] = Field(default_factory=list)
    access_state: LeafAccessState
    course: LeafCourseRead
    outline: dict | None = None
    sections: list[dict] = Field(default_factory=list)
    section_composed_markdowns: dict[str, dict] = Field(default_factory=dict)
    section_resource_errors: dict[str, dict] = Field(default_factory=dict)
    section_progress: dict[str, LeafSectionProgressRead] = Field(default_factory=dict)
    # 重新生成还没完成的小节：section_composed_markdowns 里仍是上一版讲解。
    regenerating_section_ids: list[str] = Field(default_factory=list)
    generation_status: LeafGenerationStatusRead | None = None
    can_generate: bool
    first_generatable_chapter_id: str | None = None
    locked_reason: str | None = None
    # 课程可以查看但不能生成大纲和讲解时的原因（例如只在培养方案里的课）。
    generation_blocked_reason: str | None = None


ForestQuestionType = Literal["single_choice", "code", "image_upload", "short_answer"]
ForestProgressState = Literal["locked", "available", "passed"]
ForestQuizStatus = Literal["generating", "ready", "error"]


class ForestQuizQuestionRead(BaseModel):
    question_id: str
    type: ForestQuestionType
    prompt: str
    options: list[dict] = Field(default_factory=list)
    starter_code: str = ""
    image_prompt: str = ""
    points: int = 0


class ForestQuizRead(BaseModel):
    quiz_version: str
    quiz_id: str
    course_node_id: str
    chapter_id: str
    status: ForestQuizStatus
    questions: list[ForestQuizQuestionRead] = Field(default_factory=list)
    generation_error: str = ""
    created_at: datetime
    updated_at: datetime


class ForestAttemptRead(BaseModel):
    quiz_version: str | None = None
    attempt_id: str
    quiz_id: str
    score: int
    passed: bool
    answers: dict
    grading_result: dict
    created_at: datetime


class ForestChapterProgressRead(BaseModel):
    course_node_id: str
    chapter_id: str
    state: ForestProgressState
    best_score: int
    latest_attempt_id: str | None = None
    passed_at: datetime | None = None
    updated_at: datetime


class ForestWeaknessRead(BaseModel):
    knowledge_point_id: str
    knowledge_point_name: str = ""
    severity: int = 1
    # 知识点所在的本章小节；知识点不在任何小节的 key_knowledge_points 里时为 None。
    section_id: str | None = None
    section_title: str | None = None


class ForestNextChapterRead(BaseModel):
    section_id: str
    title: str
    # 该章下的小节数。
    section_count: int


class ForestQuizSessionReadResponse(BaseModel):
    course: LeafCourseRead
    chapter: dict
    quiz: ForestQuizRead | None = None
    latest_attempt: ForestAttemptRead | None = None
    progress: ForestChapterProgressRead
    # 通过判定为 score > passing_score。
    passing_score: int = PASSING_SCORE
    # 本章已通过时的下一步，与提交结果的算法一致。
    next_unlocked_chapter_id: str | None = None
    next_course_id: str | None = None
    next_chapter: ForestNextChapterRead | None = None
    # 最近一次作答的失分知识点。
    weaknesses: list[ForestWeaknessRead] = Field(default_factory=list)


class ForestQuizGenerateRequest(BaseModel):
    regenerate: bool = False


class ForestQuizAttemptCreateRequest(BaseModel):
    answers: dict
    client_submission_id: UUID | None = None
    quiz_version: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")

    @model_validator(mode="after")
    def paired_submission_fields(self) -> ForestQuizAttemptCreateRequest:
        if (self.client_submission_id is None) != (self.quiz_version is None):
            raise ValueError(
                "client_submission_id and quiz_version must be supplied together"
            )
        return self


class ForestSubmissionRead(BaseModel):
    attempt: ForestAttemptRead
    weaknesses: list[ForestWeaknessRead]
    canopy_overview: CanopyOverviewResponse
    passing_score: int = PASSING_SCORE
    next_unlocked_chapter_id: str | None = None
    next_course_id: str | None = None
    next_chapter: ForestNextChapterRead | None = None


class ForestAiContext(BaseModel):
    course_node_id: str
    chapter_id: str
    quiz_id: str | None = None
    question_id: str | None = None
    question: dict | None = None
    answer: object | None = None
    grading_result: dict | None = None


class ForestAiStreamRequest(BaseModel):
    course_node_id: str
    chapter_id: str
    quiz_id: str | None = None
    question_id: str | None = None
    message: str = Field(min_length=1, max_length=4000)
    active_question_context: ForestAiContext
    image_attachment: str | None = Field(
        default=None, description="Base64 encoded image attachment"
    )

    @field_validator("image_attachment")
    @classmethod
    def validate_image_attachment(cls, value: str | None) -> str | None:
        return _validate_image_attachment(value)


class ProfileDashboardReadResponse(BaseModel):
    hasCompleteProfile: bool
    profile: dict
    profileCompleteness: int
    profileSummaryText: str
    todayLearning: dict
