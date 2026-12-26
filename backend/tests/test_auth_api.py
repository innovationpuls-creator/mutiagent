from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.core.config import load_settings
from app.core.security import (
    PASSWORD_BYTE_LIMIT_MESSAGE,
    hash_password,
    verify_password,
)
from app.database import build_engine
from app.main import create_app
from app.migration_state import migrate_to_head
from app.models import User
from tests.postgres import postgresql_test_url


def make_client(tmp_path: Path) -> TestClient:
    database_url = postgresql_test_url(tmp_path, "auth-test")
    return TestClient(create_app(database_url=database_url))


def test_register_persists_user_and_returns_jwt(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    response = client.post(
        "/api/auth/register",
        json={
            "username": "林小鹿",
            "identifier": "lin@example.com",
            "password": "learn-agent-123",
            "confirm_password": "learn-agent-123",
            "school": "南山大学",
            "major": "软件工程",
            "class_name": "一班",
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["token_type"] == "bearer"
    assert len(body["access_token"]) > 20
    assert body["user"]["username"] == "林小鹿"
    assert body["user"]["identifier"] == "lin@example.com"
    assert body["user"]["role"] == "student"
    assert body["user"]["school"] == "南山大学"
    assert body["user"]["major"] == "软件工程"
    assert body["user"]["class_name"] == "一班"
    assert "uid" in body["user"]
    assert "-" in body["user"]["uid"]

    login_response = client.post(
        "/api/auth/login",
        json={"account": "lin@example.com", "password": "learn-agent-123"},
    )

    assert login_response.status_code == 200
    assert login_response.json()["user"]["username"] == "林小鹿"
    assert login_response.json()["user"]["role"] == "student"


def test_register_rejects_admin_role_input(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    response = client.post(
        "/api/auth/register",
        json={
            "username": "管理员用户",
            "identifier": "admin@example.com",
            "password": "learn-agent-123",
            "confirm_password": "learn-agent-123",
            "role": "admin",
            "school": "南山大学",
            "major": "软件工程",
            "class_name": "一班",
        },
    )

    assert response.status_code == 422


def test_register_rejects_class_name_equal_to_identifier(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    response = client.post(
        "/api/auth/register",
        json={
            "username": "错误班级",
            "identifier": "18771701100",
            "password": "learn-agent-123",
            "confirm_password": "learn-agent-123",
            "school": "wc",
            "major": "计算机",
            "class_name": "18771701100",
        },
    )

    assert response.status_code == 422
    assert "班级不能填写登录标识" in response.text


def test_init_db_creates_admin_from_env(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("ADMIN_USERNAME", "管理员")
    monkeypatch.setenv("ADMIN_IDENTIFIER", "admin@example.com")
    monkeypatch.setenv("ADMIN_PASSWORD", "admin-password-123")
    client = make_client(tmp_path)

    response = client.post(
        "/api/auth/login",
        json={"account": "admin@example.com", "password": "admin-password-123"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["user"]["username"] == "管理员"
    assert body["user"]["role"] == "admin"


def test_production_startup_does_not_create_demo_user(tmp_path: Path) -> None:
    database_url = postgresql_test_url(tmp_path, "production-no-demo")
    migrate_to_head(build_engine(database_url))
    settings = load_settings(
        {
            "APP_ENV": "production",
            "DATABASE_URL": database_url,
            "JWT_SECRET": "production-no-demo-jwt-secret",
            "INTERNAL_API_TOKEN": "test-production-internal-token",
            "AI_GATEWAY_URL": "http://ai-gateway:8100",
            "MODEL_SECRET_ENCRYPTION_KEY": "test-production-model-secret-key",
            "ALLOWED_ORIGINS": "https://onetree.chat",
        }
    )

    create_app(database_url=database_url, settings=settings)

    with Session(build_engine(database_url)) as session:
        demo_user = session.exec(
            select(User).where(User.identifier == "demo@mutiagent.local")
        ).first()
    assert demo_user is None


def test_production_does_not_expose_mock_oauth(tmp_path: Path) -> None:
    database_url = postgresql_test_url(tmp_path, "production-no-mock-oauth")
    migrate_to_head(build_engine(database_url))
    settings = load_settings(
        {
            "APP_ENV": "production",
            "DATABASE_URL": database_url,
            "JWT_SECRET": "production-no-mock-oauth-jwt-secret",
            "INTERNAL_API_TOKEN": "test-production-internal-token",
            "AI_GATEWAY_URL": "http://ai-gateway:8100",
            "MODEL_SECRET_ENCRYPTION_KEY": "test-production-model-secret-key",
            "ALLOWED_ORIGINS": "https://onetree.chat",
        }
    )

    with TestClient(create_app(database_url=database_url, settings=settings)) as client:
        response = client.post(
            "/api/auth/oauth/mock",
            json={"provider": "xuexitong", "authorization_code": "mock-code"},
        )

    assert response.status_code == 404


def test_login_rejects_wrong_password(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    response = client.post(
        "/api/auth/login",
        json={"account": "demo@mutiagent.local", "password": "wrong-password"},
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "账号或密码不正确"


def test_mock_oauth_endpoint_is_gone(tmp_path: Path) -> None:
    """登录页没有第三方登录：开发环境也不再有会凭空建出"QQ 同学"账号的模拟接口。"""
    client = make_client(tmp_path)

    response = client.post(
        "/api/auth/oauth/mock",
        json={"provider": "xuexitong", "authorization_code": "mock-code"},
    )

    assert response.status_code == 404


def test_me_returns_current_user_with_valid_token(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    register_response = client.post(
        "/api/auth/register",
        json={
            "username": "测试用户",
            "identifier": "me-test@example.com",
            "password": "test-password-123",
            "confirm_password": "test-password-123",
            "school": "南山大学",
            "major": "软件工程",
            "class_name": "二班",
        },
    )
    token = register_response.json()["access_token"]

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["username"] == "测试用户"
    assert body["identifier"] == "me-test@example.com"
    assert body["role"] == "student"
    assert body["school"] == "南山大学"
    assert body["major"] == "软件工程"
    assert body["class_name"] == "二班"


def test_me_rejects_invalid_token(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer invalid-token"},
    )

    assert response.status_code == 401


def test_me_rejects_missing_token(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    response = client.get("/api/auth/me")

    assert response.status_code == 401


def test_login_updates_last_login_at(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    client.post(
        "/api/auth/register",
        json={
            "username": "时间测试",
            "identifier": "time-test@example.com",
            "password": "test-password-123",
            "confirm_password": "test-password-123",
            "school": "南山大学",
            "major": "软件工程",
            "class_name": "三班",
        },
    )

    login_response = client.post(
        "/api/auth/login",
        json={"account": "time-test@example.com", "password": "test-password-123"},
    )
    me_before = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {login_response.json()['access_token']}"},
    )
    assert me_before.json()["last_login_at"] is not None


def test_disabled_account_is_rejected_at_login_with_error_code(tmp_path: Path) -> None:
    database_url = postgresql_test_url(tmp_path, "auth-disabled")
    client = TestClient(create_app(database_url=database_url))
    registered = client.post(
        "/api/auth/register",
        json={
            "username": "停用同学",
            "identifier": "disabled@example.com",
            "password": "learn-agent-123",
            "confirm_password": "learn-agent-123",
            "school": "南山大学",
            "major": "护理学",
            "class_name": "一班",
        },
    ).json()
    with Session(build_engine(database_url)) as session:
        user = session.get(User, registered["user"]["uid"])
        user.is_active = False
        session.add(user)
        session.commit()

    expected = {"detail": "账号已被禁用", "error_code": "ACCOUNT_DISABLED"}
    login = client.post(
        "/api/auth/login",
        json={"account": "disabled@example.com", "password": "learn-agent-123"},
    )
    assert login.status_code == 403
    assert login.json() == expected
    # 密码不对时不透露账号状态。
    wrong = client.post(
        "/api/auth/login",
        json={"account": "disabled@example.com", "password": "wrong-password"},
    )
    assert wrong.status_code == 401
    assert wrong.json() == {"detail": "账号或密码不正确"}
    # 已经登录的会话随后被禁用：带同一个错误码。
    headers = {"Authorization": f"Bearer {registered['access_token']}"}
    session_check = client.get("/api/profile/dashboard", headers=headers)
    assert session_check.status_code == 403
    assert session_check.json() == expected


def test_invalid_token_carries_auth_invalid_code(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    response = client.get(
        "/api/profile/dashboard", headers={"Authorization": "Bearer not-a-token"}
    )
    assert response.status_code == 401
    assert response.json() == {
        "detail": "无效的认证凭证",
        "error_code": "AUTH_INVALID",
    }


@pytest.mark.parametrize(
    "password",
    [
        "汉" * 25,  # 75 UTF-8 bytes
        "a" * 73,  # 73 UTF-8 bytes
        "a" + "汉" * 24,  # 73 UTF-8 bytes (mixed ASCII + CJK)
    ],
)
def test_register_and_login_reject_password_over_72_utf8_bytes(
    tmp_path: Path, password: str
) -> None:
    client = make_client(tmp_path)

    register_response = client.post(
        "/api/auth/register",
        json={
            "username": "超长密码",
            "identifier": "too-long@example.com",
            "password": password,
            "confirm_password": password,
            "school": "南山大学",
            "major": "软件工程",
            "class_name": "一班",
        },
    )
    assert register_response.status_code == 422
    assert PASSWORD_BYTE_LIMIT_MESSAGE in register_response.text
    assert "两次输入的密码不一致" not in register_response.text

    login_response = client.post(
        "/api/auth/login",
        json={"account": "demo@mutiagent.local", "password": password},
    )
    assert login_response.status_code == 422
    assert PASSWORD_BYTE_LIMIT_MESSAGE in login_response.text


@pytest.mark.parametrize(
    ("slug", "password"),
    [
        ("cjk72", "汉" * 24),  # 72 UTF-8 bytes
        ("ascii72", "a" * 72),  # 72 UTF-8 bytes
        ("mixed72", "abc" + "汉" * 23),  # 72 UTF-8 bytes
    ],
)
def test_register_and_login_accept_password_at_72_utf8_bytes(
    tmp_path: Path, slug: str, password: str
) -> None:
    client = make_client(tmp_path)
    identifier = f"{slug}@example.com"

    register_response = client.post(
        "/api/auth/register",
        json={
            "username": "边界密码",
            "identifier": identifier,
            "password": password,
            "confirm_password": password,
            "school": "南山大学",
            "major": "软件工程",
            "class_name": "一班",
        },
    )
    assert register_response.status_code == 201

    login_response = client.post(
        "/api/auth/login",
        json={"account": identifier, "password": password},
    )
    assert login_response.status_code == 200
    assert login_response.json()["user"]["identifier"] == identifier


def test_security_password_helpers_enforce_72_byte_limit() -> None:
    existing_hash = hash_password("valid-password-123")

    assert verify_password("x" * 100, existing_hash) is False
    assert verify_password("汉" * 25, existing_hash) is False
    assert verify_password("valid-password-123", existing_hash) is True

    for over_limit in ("x" * 73, "汉" * 25, "a" + "汉" * 24):
        with pytest.raises(ValueError, match="72 字节"):
            hash_password(over_limit)

    for exact_limit in ("a" * 72, "汉" * 24, "abc" + "汉" * 23):
        hashed = hash_password(exact_limit)
        assert verify_password(exact_limit, hashed) is True
