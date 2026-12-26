from __future__ import annotations

from datetime import datetime, timedelta, timezone

import bcrypt as _bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlmodel import Session, select

from app.models import User

ALGORITHM = "HS256"
AUTH_INVALID = "AUTH_INVALID"
ACCOUNT_DISABLED = "ACCOUNT_DISABLED"
ACCESS_TOKEN_EXPIRE_HOURS = 2
MAX_PASSWORD_BYTES = 72
PASSWORD_BYTE_LIMIT_MESSAGE = "密码长度不能超过 72 字节（中文字符约 24 个）。"


class AccountAccessError(HTTPException):
    """登录或鉴权被拒绝；error_code 供前端判断，不需要比对文案。"""

    def __init__(self, status_code: int, detail: str, error_code: str) -> None:
        super().__init__(status_code=status_code, detail=detail)
        self.error_code = error_code


def ensure_account_active(user: User) -> None:
    if not user.is_active:
        raise AccountAccessError(
            status.HTTP_403_FORBIDDEN, "账号已被禁用", ACCOUNT_DISABLED
        )


bearer_scheme = HTTPBearer()
_jwt_secret: str | None = None


def configure_jwt(secret: str) -> None:
    global _jwt_secret
    if not secret.strip():
        raise ValueError("JWT_SECRET 不能为空")
    _jwt_secret = secret


def hash_password(password: str) -> str:
    password_bytes = password.encode("utf-8")
    if len(password_bytes) > MAX_PASSWORD_BYTES:
        raise ValueError(PASSWORD_BYTE_LIMIT_MESSAGE)
    return _bcrypt.hashpw(password_bytes, _bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        return False
    password_bytes = password.encode("utf-8")
    if len(password_bytes) > MAX_PASSWORD_BYTES:
        return False
    return _bcrypt.checkpw(password_bytes, password_hash.encode("utf-8"))


def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, _get_jwt_secret(), algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    try:
        return jwt.decode(token, _get_jwt_secret(), algorithms=[ALGORITHM])
    except JWTError:
        raise AccountAccessError(
            status.HTTP_401_UNAUTHORIZED, "无效的认证凭证", AUTH_INVALID
        )


def _get_jwt_secret() -> str:
    if _jwt_secret is None:
        raise RuntimeError("JWT 尚未配置")
    return _jwt_secret


def create_get_current_user(session_dependency):
    def get_current_user(
        credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
        session: Session = Depends(session_dependency),
    ) -> User:
        payload = decode_access_token(credentials.credentials)
        uid: str | None = payload.get("sub")
        if uid is None:
            raise AccountAccessError(
                status.HTTP_401_UNAUTHORIZED, "无效的认证凭证", AUTH_INVALID
            )
        with Session(session.get_bind()) as auth_session:
            user = auth_session.exec(select(User).where(User.uid == uid)).first()
            if user is not None:
                auth_session.expunge(user)
        if user is None:
            raise AccountAccessError(
                status.HTTP_401_UNAUTHORIZED, "用户不存在", AUTH_INVALID
            )
        ensure_account_active(user)
        return user

    return get_current_user
