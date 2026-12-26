from pathlib import Path

from fastapi.testclient import TestClient
from sqlmodel import Session, create_engine, select

from app.main import create_app
from app.models import (
    CultivationProgram,
    User,
    UserCourseKnowledgeOutline,
    UserProfile,
    UserYearLearningPath,
)
from tests.postgres import postgresql_test_url


def make_client(tmp_path: Path, monkeypatch) -> TestClient:
    monkeypatch.setenv("ADMIN_USERNAME", "admin")
    monkeypatch.setenv("ADMIN_IDENTIFIER", "13297540721")
    monkeypatch.setenv("ADMIN_PASSWORD", "123456")
    database_url = postgresql_test_url(tmp_path, "program-test")
    app = create_app(database_url=database_url)
    app.state.test_database_url = database_url
    return TestClient(app)


def register(
    client: TestClient, identifier: str, role: str, class_name: str = "一班"
) -> dict:
    assert role in {"student", "admin"}
    response = client.post(
        "/api/auth/register",
        json={
            "username": identifier.split("@")[0],
            "identifier": identifier,
            "password": "program-password-123",
            "confirm_password": "program-password-123",
            "school": "南山大学",
            "major": "软件工程",
            "class_name": class_name,
        },
    )
    assert response.status_code == 201, response.text
    if role == "student":
        return response.json()

    engine = create_engine(client.app.state.test_database_url)
    with Session(engine) as session:
        user = session.exec(select(User).where(User.identifier == identifier)).one()
        user.role = "admin"
        session.add(user)
        session.commit()

    login_response = client.post(
        "/api/auth/login",
        json={"account": identifier, "password": "program-password-123"},
    )
    assert login_response.status_code == 200, login_response.text
    return login_response.json()


def auth_header(auth_response: dict) -> dict:
    return {"Authorization": f"Bearer {auth_response['access_token']}"}


def course_payload() -> list[dict]:
    return [
        {
            "course_node_id": "program_course_1",
            "course_or_chapter_theme": "C++ 高级编程",
            "course_goal": "补充学校培养方案课程",
            "status": "locked",
            "has_outline": False,
            "time_arrangement": {"semester_scope": "2", "duration": "48学时/3学分"},
        }
    ]


def test_admin_program_publish_is_unique_per_cohort_and_student_matches(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    owner = register(client, "admin-program@example.com", "admin")
    other_admin = register(client, "admin-program-2@example.com", "admin")
    student = register(client, "student-program@example.com", "student")

    publish_response = client.post(
        "/api/admin/program/publish",
        headers=auth_header(owner),
        json={"courses": course_payload()},
    )
    assert publish_response.status_code == 200
    body = publish_response.json()
    assert body["school"] == "南山大学"
    assert body["major"] == "软件工程"
    assert body["class_name"] == "一班"
    assert body["courses"][0]["course_node_id"] == "program_course_1"

    conflict_response = client.post(
        "/api/admin/program/publish",
        headers=auth_header(other_admin),
        json={"courses": course_payload()},
    )
    assert conflict_response.status_code == 409
    assert conflict_response.json()["detail"] == "该学校、专业、班级已有已发布人培方案"

    matched_response = client.get(
        "/api/student/matched-program", headers=auth_header(student)
    )
    assert matched_response.status_code == 200
    assert matched_response.json()["admin_uid"] == owner["user"]["uid"]


def test_student_matching_requires_exact_school_major_and_class_name(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    owner = register(client, "exact-admin@example.com", "admin", class_name="一班")
    student = register(
        client, "exact-student@example.com", "student", class_name="二班"
    )

    publish_response = client.post(
        "/api/admin/program/publish",
        headers=auth_header(owner),
        json={"courses": course_payload()},
    )
    assert publish_response.status_code == 200

    matched_response = client.get(
        "/api/student/matched-program", headers=auth_header(student)
    )
    assert matched_response.status_code == 200
    assert matched_response.json() is None


def test_admin_can_publish_program_for_selected_cohort(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    admin_token = client.post(
        "/api/auth/login",
        json={"account": "13297540721", "password": "123456"},
    ).json()["access_token"]
    student = register(
        client, "admin-program-student@example.com", "student", class_name="三班"
    )

    publish_response = client.post(
        "/api/admin/program/publish",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "school": "南山大学",
            "major": "软件工程",
            "class_name": "三班",
            "courses": course_payload(),
        },
    )

    assert publish_response.status_code == 200
    body = publish_response.json()
    assert body["school"] == "南山大学"
    assert body["major"] == "软件工程"
    assert body["class_name"] == "三班"

    matched_response = client.get(
        "/api/student/matched-program", headers=auth_header(student)
    )
    assert matched_response.status_code == 200
    assert matched_response.json()["admin_identifier"] == "13297540721"


def test_student_matching_without_cohort_returns_no_program(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    token = client.post(
        "/api/auth/login",
        json={"account": "demo@mutiagent.local", "password": "demo123456"},
    ).json()["access_token"]

    matched_response = client.get(
        "/api/student/matched-program",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert matched_response.status_code == 200
    assert matched_response.json() is None


def test_admin_data_management_reads_and_clears_learning_data(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    admin_token = client.post(
        "/api/auth/login",
        json={"account": "13297540721", "password": "123456"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {admin_token}"}
    student = register(client, "data-student@example.com", "student")
    student_uid = student["user"]["uid"]
    engine = create_engine(
        postgresql_test_url(tmp_path, "program-test"),
    )

    with Session(engine) as session:
        session.add(
            UserYearLearningPath(
                user_uid=student_uid,
                grade_year="year_1",
                learning_topic="AI",
                path_data={"grade_year": "year_1"},
            )
        )
        session.commit()

    overview_response = client.get("/api/admin/data/overview", headers=headers)
    assert overview_response.status_code == 200
    assert overview_response.json()["learning_data"]["year_learning_paths"] == 1

    data_response = client.get(
        f"/api/admin/data/users/{student_uid}/learning-data", headers=headers
    )
    assert data_response.status_code == 200
    assert len(data_response.json()["year_learning_paths"]) == 1

    delete_response = client.delete(
        f"/api/admin/data/users/{student_uid}/learning-data", headers=headers
    )
    assert delete_response.status_code == 204
    with Session(engine) as session:
        assert (
            session.exec(
                select(UserYearLearningPath).where(
                    UserYearLearningPath.user_uid == student_uid
                )
            ).all()
            == []
        )


def test_clearing_learning_data_preserves_owned_cultivation_program(
    tmp_path: Path, monkeypatch
) -> None:
    client = make_client(tmp_path, monkeypatch)
    owner = register(client, "clear-owner@example.com", "admin")
    owner_uid = owner["user"]["uid"]

    publish_response = client.post(
        "/api/admin/program/publish",
        headers=auth_header(owner),
        json={"courses": course_payload()},
    )
    assert publish_response.status_code == 200
    program_id = publish_response.json()["program_id"]

    engine = create_engine(postgresql_test_url(tmp_path, "program-test"))
    with Session(engine) as session:
        session.add(
            UserProfile(
                user_uid=owner_uid,
                profile_data={"major": "软件工程"},
                profile_text="软件工程",
            )
        )
        session.add(
            UserYearLearningPath(
                user_uid=owner_uid,
                grade_year="year_1",
                learning_topic="AI",
                path_data={"grade_year": "year_1"},
            )
        )
        session.add(
            UserCourseKnowledgeOutline(
                user_uid=owner_uid,
                course_id="year_1_course_1",
                grade_year="year_1",
                course_name="AI 基础",
                outline_data={"sections": []},
            )
        )
        session.commit()

    clear_response = client.delete(
        f"/api/admin/data/users/{owner_uid}/learning-data",
        headers=auth_header(owner),
    )
    assert clear_response.status_code == 204

    with Session(engine) as session:
        assert session.get(UserProfile, owner_uid) is None
        assert (
            session.exec(
                select(UserYearLearningPath).where(
                    UserYearLearningPath.user_uid == owner_uid
                )
            ).all()
            == []
        )
        assert (
            session.exec(
                select(UserCourseKnowledgeOutline).where(
                    UserCourseKnowledgeOutline.user_uid == owner_uid
                )
            ).all()
            == []
        )
        preserved = session.get(CultivationProgram, program_id)
        assert preserved is not None
        assert preserved.admin_uid == owner_uid
        assert preserved.school == "南山大学"
        assert preserved.major == "软件工程"
        assert preserved.class_name == "一班"
