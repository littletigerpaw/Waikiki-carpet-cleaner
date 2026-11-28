"""Vercel Blob photo storage, tested with a fake Blob API (no real store needed)."""
import pytest

import storage
from models import TaskPhoto
from tests.conftest import fake_png, make_task

STORE_URL = "https://abc123.public.blob.vercel-storage.com"


class FakePutResult:
    def __init__(self, pathname):
        self.pathname = pathname
        self.url = f"{STORE_URL}/{pathname}"


class FakeBlob:
    """Mimics vercel.blob.sync's put_blob / delete_blob."""

    def __init__(self):
        self.files = {}  # url -> {"pathname", "data", "content_type", "access"}

    def put_blob(self, pathname, body, *, access, content_type=None, **kwargs):
        result = FakePutResult(pathname)
        self.files[result.url] = {"pathname": pathname, "data": bytes(body),
                                  "content_type": content_type, "access": access}
        return result

    def delete_blob(self, url_or_pathname, **kwargs):
        self.files.pop(url_or_pathname, None)  # like the real API: missing is fine


@pytest.fixture
def blob(app, monkeypatch):
    fake = FakeBlob()
    app.config["BLOB_ENABLED"] = True
    monkeypatch.setattr(storage, "_blob_client", lambda: fake)
    return fake


def upload(client, task_id, headers):
    return client.post(f"/api/employee/tasks/{task_id}/photos", headers=headers,
                       data={"photos": [fake_png()]}, content_type="multipart/form-data")


def test_upload_goes_to_vercel_blob(app, client, blob, employee, employee_headers):
    task = make_task(employee)
    res = upload(client, task.id, employee_headers)
    assert res.status_code == 201

    [(url, stored)] = blob.files.items()
    assert stored["pathname"].startswith("task-photos/") and stored["pathname"].endswith(".png")
    assert stored["access"] == "public"
    assert stored["content_type"] == "image/png"
    assert stored["data"].startswith(b"\x89PNG")
    assert res.json["photos"][0]["url"] == url  # the browser loads the Blob URL directly
    assert TaskPhoto.query.one().filename == stored["pathname"]


def test_nothing_written_to_local_disk(app, client, blob, employee, employee_headers):
    import os

    upload(client, make_task(employee).id, employee_headers)
    assert not os.path.exists(app.config["UPLOAD_FOLDER"]) or os.listdir(app.config["UPLOAD_FOLDER"]) == []


def test_delete_photo_removes_from_blob(client, blob, employee, employee_headers):
    task = make_task(employee)
    photo_id = upload(client, task.id, employee_headers).json["photos"][0]["id"]
    res = client.delete(f"/api/employee/tasks/{task.id}/photos/{photo_id}", headers=employee_headers)
    assert res.status_code == 200
    assert blob.files == {}


def test_delete_task_removes_blob_photos(client, blob, employee, employee_headers, manager_headers):
    task = make_task(employee)
    upload(client, task.id, employee_headers)
    upload(client, task.id, employee_headers)
    assert len(blob.files) == 2
    client.delete(f"/api/manager/tasks/{task.id}", headers=manager_headers)
    assert blob.files == {}
    assert TaskPhoto.query.count() == 0


def test_cleanup_removes_blob_photos(client, blob, employee, employee_headers, manager_headers):
    from datetime import date, timedelta

    from models import db

    task = make_task(employee, status="completed")
    upload(client, task.id, employee_headers)
    task.scheduled_date = date.today() - timedelta(days=100)
    db.session.commit()

    res = client.post("/api/manager/cleanup", json={"days": 30}, headers=manager_headers)
    assert res.json == {**res.json, "tasks": 1, "photos": 1}
    assert blob.files == {}


def test_blob_enabled_by_store_connection(monkeypatch):
    import importlib

    import config

    monkeypatch.delenv("BLOB_READ_WRITE_TOKEN", raising=False)
    monkeypatch.delenv("BLOB_STORE_ID", raising=False)
    assert importlib.reload(config).Config.BLOB_ENABLED is False
    monkeypatch.setenv("BLOB_STORE_ID", "store_abc")
    assert importlib.reload(config).Config.BLOB_ENABLED is True
    monkeypatch.delenv("BLOB_STORE_ID")
    monkeypatch.setenv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_x")
    assert importlib.reload(config).Config.BLOB_ENABLED is True
    monkeypatch.delenv("BLOB_READ_WRITE_TOKEN")
    importlib.reload(config)
