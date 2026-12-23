import pytest
from pydantic import ValidationError

from app.schemas import (
    ChatMessageRequest,
    ChatStartRequest,
    ForestAiStreamRequest,
)

VALID_IMAGE_DATA_URL = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)


def test_multimodal_request_schema():
    req = ChatMessageRequest(
        session_id="test-session",
        message="explain this drawing",
        image_attachment=VALID_IMAGE_DATA_URL,
    )
    assert req.image_attachment is not None
    assert "base64" in req.image_attachment


def test_multimodal_request_rejects_unsupported_or_oversized_images():
    with pytest.raises(ValidationError):
        ChatMessageRequest(
            session_id="test-session",
            message="explain this drawing",
            image_attachment="data:text/html;base64,SGVsbG8=",
        )

    with pytest.raises(ValidationError):
        ForestAiStreamRequest(
            course_node_id="course",
            chapter_id="chapter",
            message="explain this drawing",
            active_question_context={
                "course_node_id": "course",
                "chapter_id": "chapter",
            },
            image_attachment="data:image/png;base64," + ("A" * (12 * 1024 * 1024)),
        )


def test_image_only_message_is_accepted_but_an_empty_one_is_not():
    """只有图片时文字可以为空；文字和图片都没有才拒绝。"""
    message = ChatMessageRequest(
        session_id="s", message="", image_attachment=VALID_IMAGE_DATA_URL
    )
    assert message.message == ""
    assert ChatStartRequest(query="", has_image=True).query == ""
    for invalid in (
        lambda: ChatMessageRequest(session_id="s", message=" "),
        lambda: ChatMessageRequest(session_id="s", message="", image_attachment=None),
        lambda: ChatStartRequest(query=""),
        lambda: ChatStartRequest(query="", has_image=False),
    ):
        with pytest.raises(ValidationError):
            invalid()
