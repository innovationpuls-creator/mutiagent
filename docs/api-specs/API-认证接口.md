# 认证接口 (Auth API)

> 💡 关于 Chat 对话、路径规划、章节精读、测验及学情管理等业务接口，请参考 [业务接口文档](./API-业务接口.md)。

Base URL: `/api/auth`
uv run uvicorn app.main:app --port 8000 --reload
---

## 1. POST /register — 用户注册

创建新用户账号，返回 JWT access_token。

**请求体** `application/json`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `username` | string | 是 | 用户名，1-64 字符 |
| `identifier` | string | 是 | 登录标识（邮箱或 11 位中国大陆手机号），3-128 字符，全局唯一 |
| `password` | string | 是 | 密码，6-128 字符 |
| `confirm_password` | string | 是 | 确认密码，须与 password 一致 |
| `school` | string | 是 | 学校名称，1-128 字符 |
| `major` | string | 是 | 专业名称，1-128 字符 |
| `class_name` | string | 是 | 班级名称，1-128 字符（不得与 `identifier` 相同） |

> 公开注册请求模型（`RegisterRequest`）禁止额外字段（`extra="forbid"`），后端固定创建 `role = "student"` 的学生账号；`admin` 账号由管理员通过 `/api/admin/accounts` 维护（现行系统角色仅包含 `student` 与 `admin`）。

**响应** `201 Created`

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer",
  "auth_type": "password",
  "user": {
    "uid": "4c1a6f86-2352-49dd-bff7-9ba0f6ba5d03",
    "username": "测试用户",
    "identifier": "test@example.com",
    "role": "student",
    "school": "测试学校",
    "major": "计算机科学与技术",
    "class_name": "计科2201班",
    "provider": "password",
    "is_active": true,
    "created_at": "2026-05-30T16:30:10.302710",
    "last_login_at": null
  }
}
```

**错误码**

| 状态码 | detail | 说明 |
|---|---|---|
| 409 | 账号已存在 | identifier 重复 |
| 422 | 两次输入的密码不一致 | confirm_password 校验失败 |

---

## 2. POST /login — 用户登录

使用 identifier + password 登录，返回 JWT access_token。

**请求体** `application/json`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `account` | string | 是 | 登录标识（注册时填的 identifier） |
| `password` | string | 是 | 密码 |

**响应** `200 OK`

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer",
  "auth_type": "password",
  "user": {
    "uid": "4c1a6f86-2352-49dd-bff7-9ba0f6ba5d03",
    "username": "测试用户",
    "identifier": "test@example.com",
    "role": "student",
    "school": "测试学校",
    "major": "计算机科学与技术",
    "class_name": "计科2201班",
    "provider": "password",
    "is_active": true,
    "created_at": "2026-05-30T16:30:10.302710",
    "last_login_at": "2026-05-30T16:30:10.496831"
  }
}
```

**错误码**

| 状态码 | detail | 说明 |
|---|---|---|
| 401 | 账号或密码不正确 | 账号不存在或密码错误 |
| 403 | 账号已被禁用 | 密码正确但账号已禁用，`error_code` 为 `ACCOUNT_DISABLED` |

---

## 3. GET /me — 获取当前用户

验证 JWT token 有效性，返回当前登录用户信息。**需要鉴权**。

**请求头**

```
Authorization: Bearer <access_token>
```

**响应** `200 OK`

```json
{
  "uid": "4c1a6f86-2352-49dd-bff7-9ba0f6ba5d03",
  "username": "测试用户",
  "identifier": "test@example.com",
  "role": "student",
  "school": "测试学校",
  "major": "计算机科学与技术",
  "class_name": "计科2201班",
  "provider": "password",
  "is_active": true,
  "created_at": "2026-05-30T16:30:10.302710",
  "last_login_at": "2026-05-30T16:30:10.496831"
}
```

**错误码**

| 状态码 | detail | 说明 |
|---|---|---|
| 401 | 无效的认证凭证 | Token 缺失/过期/格式错误 |
| 401 | 用户不存在 | Token 中的 uid 在数据库中找不到 |
| 403 | 账号已被禁用 | 用户 is_active=false |

登录失效的 401 响应带 `error_code: "AUTH_INVALID"`，账号禁用的 403 响应带 `error_code: "ACCOUNT_DISABLED"`。前端按 `error_code` 判断是否退出登录，不比对文案。

登录信息存在 localStorage，由各标签页共用。某个标签页的登录失效时，只有存储里仍是它自己的 token 才删除；同一账号在别的标签页重新登录过，就改用新的登录；换成了别的账号，则只退出本标签页，不动对方的登录。主动登出会删除同一账号的登录，不删别的账号的。

---

## Token 说明

- 算法: HS256
- 过期时间: 2 小时
- 签名密钥: 环境变量 `JWT_SECRET`，默认值为开发密钥
- Token payload 结构: `{ "sub": "<uid>", "exp": <unix_timestamp> }`
