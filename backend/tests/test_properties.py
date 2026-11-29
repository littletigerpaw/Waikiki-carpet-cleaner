"""Properties, per-property checklists, and before/after photos."""
import pytest

from models import Property, Task, TaskChecklistItem, User, db
from tests.conftest import fake_png, login, make_task

CHECKLIST = ["Strip and make beds", "Clean bathrooms", "Restock coffee and toiletries"]


def create_property(client, headers, **overrides):
    body = {"name": "Ocean View 1204", "address": "2410 Koa Ave", "door_code": "4821",
            "notes": "Park in stall 12", "checklist": CHECKLIST, **overrides}
    res = client.post("/api/properties", json=body, headers=headers)
    assert res.status_code == 201, res.json
    return res.json


def create_task_for(client, headers, prop_id, **overrides):
    res = client.post("/api/manager/tasks", headers=headers,
                      json={"property_id": prop_id, "scheduled_date": "2026-12-05", **overrides})
    assert res.status_code == 201, res.json
    return res.json


# ---------- Properties ----------
def test_manager_creates_property_with_checklist(client, manager_headers):
    prop = create_property(client, manager_headers, checklist=["  Beds  ", "", "Bathrooms"])
    assert prop["name"] == "Ocean View 1204"
    assert prop["checklist"] == ["Beds", "Bathrooms"]  # trimmed, blanks dropped


def test_property_validation(client, manager_headers):
    assert client.post("/api/properties", json={"name": "X"}, headers=manager_headers).status_code == 400
    bad = {"name": "X", "address": "Y", "checklist": "not a list"}
    assert client.post("/api/properties", json=bad, headers=manager_headers).status_code == 400
    too_many = {"name": "X", "address": "Y", "checklist": [f"item {i}" for i in range(51)]}
    assert client.post("/api/properties", json=too_many, headers=manager_headers).status_code == 400


def test_everyone_can_read_properties_but_only_managers_change_them(client, manager_headers, employee_headers):
    prop = create_property(client, manager_headers)
    res = client.get("/api/properties", headers=employee_headers)
    assert res.status_code == 200
    assert res.json[0]["door_code"] == "4821"  # all employees may see door codes

    assert client.post("/api/properties", json={"name": "A", "address": "B"}, headers=employee_headers).status_code == 403
    assert client.patch(f"/api/properties/{prop['id']}", json={"name": "Z"}, headers=employee_headers).status_code == 403
    assert client.delete(f"/api/properties/{prop['id']}", headers=employee_headers).status_code == 403
    assert client.get("/api/properties").status_code == 401


def test_update_property(client, manager_headers):
    prop = create_property(client, manager_headers)
    res = client.patch(f"/api/properties/{prop['id']}", headers=manager_headers,
                       json={"door_code": "", "checklist": ["Only this"], "name": "Renamed"})
    assert res.status_code == 200
    assert res.json["door_code"] is None
    assert res.json["checklist"] == ["Only this"]
    assert res.json["name"] == "Renamed"
    assert client.patch(f"/api/properties/{prop['id']}", json={"name": " "}, headers=manager_headers).status_code == 400
    assert client.patch("/api/properties/999", json={}, headers=manager_headers).status_code == 404


def test_delete_property_keeps_its_cleanings(client, manager_headers):
    prop = create_property(client, manager_headers)
    task = create_task_for(client, manager_headers, prop["id"])
    res = client.delete(f"/api/properties/{prop['id']}", headers=manager_headers)
    assert res.status_code == 200 and res.json["tasks_unlinked"] == 1
    kept = db.session.get(Task, task["id"])
    assert kept is not None and kept.property_id is None
    assert kept.unit_name == "Ocean View 1204"  # history survives
    assert Property.query.count() == 0


# ---------- Tasks from properties ----------
def test_task_from_property_copies_details_and_checklist(client, manager_headers):
    prop = create_property(client, manager_headers)
    task = create_task_for(client, manager_headers, prop["id"])
    assert task["unit_name"] == "Ocean View 1204" and task["address"] == "2410 Koa Ave"
    assert task["property"] == {"id": prop["id"], "name": "Ocean View 1204", "door_code": "4821",
                                "notes": "Park in stall 12"}
    assert [i["text"] for i in task["checklist"]] == CHECKLIST
    assert not any(i["done"] for i in task["checklist"])


def test_editing_property_checklist_does_not_change_existing_tasks(client, manager_headers):
    prop = create_property(client, manager_headers)
    task = create_task_for(client, manager_headers, prop["id"])
    client.patch(f"/api/properties/{prop['id']}", json={"checklist": ["Brand new list"]}, headers=manager_headers)
    assert [i.text for i in db.session.get(Task, task["id"]).checklist] == CHECKLIST
    newer = create_task_for(client, manager_headers, prop["id"])
    assert [i["text"] for i in newer["checklist"]] == ["Brand new list"]


def test_one_off_task_without_property_still_works(client, manager_headers):
    res = client.post("/api/manager/tasks", headers=manager_headers,
                      json={"unit_name": "Friend's condo", "address": "1 Beach Rd", "scheduled_date": "2026-12-05"})
    assert res.status_code == 201
    assert res.json["property"] is None and res.json["checklist"] == []
    missing = client.post("/api/manager/tasks", headers=manager_headers, json={"scheduled_date": "2026-12-05"})
    assert missing.status_code == 400


def test_unknown_property(client, manager_headers):
    res = client.post("/api/manager/tasks", headers=manager_headers,
                      json={"property_id": 999, "scheduled_date": "2026-12-05"})
    assert res.status_code == 400


def test_changing_task_property_swaps_untouched_checklist(client, manager_headers):
    a = create_property(client, manager_headers)
    b = create_property(client, manager_headers, name="Lanai Loft", checklist=["Lanai sweep"])
    task = create_task_for(client, manager_headers, a["id"])
    res = client.patch(f"/api/manager/tasks/{task['id']}", json={"property_id": b["id"]}, headers=manager_headers)
    assert [i["text"] for i in res.json["checklist"]] == ["Lanai sweep"]
    res = client.patch(f"/api/manager/tasks/{task['id']}", json={"property_id": None}, headers=manager_headers)
    assert res.json["property"] is None and res.json["checklist"] == []


# ---------- Checklist ticking & completion rule ----------
@pytest.fixture
def assigned_task(client, manager_headers, employee):
    prop = create_property(client, manager_headers, checklist=["Beds", "Bathrooms"])
    return create_task_for(client, manager_headers, prop["id"], assigned_to_id=employee.id)


def tick(client, headers, task, index, done=True):
    item_id = task["checklist"][index]["id"]
    return client.patch(f"/api/employee/tasks/{task['id']}/checklist/{item_id}", json={"done": done}, headers=headers)


def set_status(client, headers, task, status):
    return client.patch(f"/api/employee/tasks/{task['id']}", json={"status": status}, headers=headers)


def test_cannot_complete_until_checklist_done(client, employee_headers, assigned_task):
    res = set_status(client, employee_headers, assigned_task, "completed")
    assert res.status_code == 400 and "2 items left" in res.json["error"]

    res = tick(client, employee_headers, assigned_task, 0)
    assert res.status_code == 200
    assert res.json["status"] == "in_progress"  # first tick starts the cleaning
    assert res.json["checklist"][0]["done"] is True and res.json["checklist"][0]["done_by"] == "Emp"
    assert "1 item left" in set_status(client, employee_headers, assigned_task, "completed").json["error"]

    tick(client, employee_headers, assigned_task, 1)
    assert set_status(client, employee_headers, assigned_task, "completed").json["status"] == "completed"


def test_completed_checklist_is_locked_until_reopened(client, employee_headers, assigned_task):
    tick(client, employee_headers, assigned_task, 0)
    tick(client, employee_headers, assigned_task, 1)
    set_status(client, employee_headers, assigned_task, "completed")
    assert tick(client, employee_headers, assigned_task, 0, done=False).status_code == 400
    set_status(client, employee_headers, assigned_task, "in_progress")
    res = tick(client, employee_headers, assigned_task, 0, done=False)
    assert res.status_code == 200 and res.json["checklist"][0]["done"] is False
    assert res.json["checklist"][0]["done_by"] is None


def test_manager_can_override_completion(client, manager_headers, assigned_task):
    res = client.patch(f"/api/manager/tasks/{assigned_task['id']}", json={"status": "completed"}, headers=manager_headers)
    assert res.status_code == 200 and res.json["status"] == "completed"


def test_task_without_checklist_completes_normally(client, manager_headers, employee, employee_headers):
    task = make_task(employee)
    assert client.patch(f"/api/employee/tasks/{task.id}", json={"status": "completed"},
                        headers=employee_headers).status_code == 200


def test_cannot_tick_someone_elses_checklist(client, other_employee, assigned_task):
    other_headers = login(client, other_employee.email)
    assert tick(client, other_headers, assigned_task, 0).status_code == 404


def test_tick_validation(client, employee_headers, assigned_task):
    item_id = assigned_task["checklist"][0]["id"]
    url = f"/api/employee/tasks/{assigned_task['id']}/checklist/{item_id}"
    assert client.patch(url, json={"done": "yes"}, headers=employee_headers).status_code == 400
    assert client.patch(f"/api/employee/tasks/{assigned_task['id']}/checklist/999", json={"done": True},
                        headers=employee_headers).status_code == 404


def test_deleting_employee_keeps_their_ticks(client, manager_headers, employee, employee_headers, assigned_task):
    tick(client, employee_headers, assigned_task, 0)
    client.patch(f"/api/manager/employees/{employee.id}", json={"is_active": False}, headers=manager_headers)
    assert client.delete(f"/api/manager/employees/{employee.id}", headers=manager_headers).status_code == 200
    item = db.session.get(TaskChecklistItem, assigned_task["checklist"][0]["id"])
    assert item.done is True and item.done_by_id is None
    assert db.session.get(User, employee.id) is None


def test_deleting_task_deletes_its_checklist(client, manager_headers, assigned_task):
    client.delete(f"/api/manager/tasks/{assigned_task['id']}", headers=manager_headers)
    assert TaskChecklistItem.query.count() == 0


# ---------- Before / after photos ----------
def upload(client, task_id, headers, kind=None):
    data = {"photos": [fake_png()]}
    if kind is not None:
        data["kind"] = kind
    return client.post(f"/api/employee/tasks/{task_id}/photos", headers=headers, data=data,
                       content_type="multipart/form-data")


def test_before_and_after_photos(client, employee, employee_headers):
    task = make_task(employee)
    assert upload(client, task.id, employee_headers, "before").json["photos"][-1]["kind"] == "before"
    assert upload(client, task.id, employee_headers, "after").json["photos"][-1]["kind"] == "after"
    assert upload(client, task.id, employee_headers).json["photos"][-1]["kind"] == "after"  # default
    assert upload(client, task.id, employee_headers, "during").status_code == 400
