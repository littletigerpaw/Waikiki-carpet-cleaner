from datetime import datetime

from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import false, true
from werkzeug.security import check_password_hash, generate_password_hash

db = SQLAlchemy()

ROLES = ("manager", "employee")
TASK_STATUSES = ("pending", "in_progress", "completed")
PHOTO_KINDS = ("before", "after")


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    first_name = db.Column(db.String(50), nullable=False)
    last_name = db.Column(db.String(50), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False, index=True)
    phone = db.Column(db.String(20))
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default="employee")
    # Deactivated users can't log in, but their history (completed tasks, photos) is kept
    is_active = db.Column(db.Boolean, nullable=False, default=True, server_default=true())
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    tasks = db.relationship("Task", back_populates="assignee", lazy=True)

    def set_password(self, password):
        self.password_hash = generate_password_hash(password, method="pbkdf2:sha256")

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)

    def to_dict(self):
        return {
            "id": self.id,
            "first_name": self.first_name,
            "last_name": self.last_name,
            "email": self.email,
            "phone": self.phone,
            "role": self.role,
            "is_active": self.is_active,
        }


class Property(db.Model):
    """A rental unit the company cleans. Stores details once instead of on every task."""

    __tablename__ = "properties"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    address = db.Column(db.String(200), nullable=False)
    door_code = db.Column(db.String(100))  # lockbox / keypad code
    notes = db.Column(db.Text)  # Wi-Fi, parking, quirks...
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    checklist = db.relationship(
        "ChecklistTemplateItem",
        back_populates="property",
        cascade="all, delete-orphan",
        order_by="ChecklistTemplateItem.position",
    )

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "address": self.address,
            "door_code": self.door_code,
            "notes": self.notes,
            "checklist": [item.text for item in self.checklist],
        }

    def summary(self):
        """What a task shows about its property."""
        return {"id": self.id, "name": self.name, "door_code": self.door_code, "notes": self.notes}


class ChecklistTemplateItem(db.Model):
    """One line of a property's standard checklist. Copied onto each new task."""

    __tablename__ = "checklist_template_items"

    id = db.Column(db.Integer, primary_key=True)
    property_id = db.Column(db.Integer, db.ForeignKey("properties.id"), nullable=False)
    text = db.Column(db.String(200), nullable=False)
    position = db.Column(db.Integer, nullable=False, default=0)

    property = db.relationship("Property", back_populates="checklist")


class Task(db.Model):
    __tablename__ = "tasks"

    id = db.Column(db.Integer, primary_key=True)
    unit_name = db.Column(db.String(100), nullable=False)
    address = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text)
    scheduled_date = db.Column(db.Date, nullable=False)
    status = db.Column(db.String(20), nullable=False, default="pending")
    assigned_to_id = db.Column(db.Integer, db.ForeignKey("users.id"))
    # True when the employee who did this task was permanently deleted
    assignee_deleted = db.Column(db.Boolean, nullable=False, default=False, server_default=false())
    # Optional: the property this cleaning is for (unit_name/address are kept on the
    # task too, so history survives if the property is edited or deleted)
    property_id = db.Column(db.Integer, db.ForeignKey("properties.id"))
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    assignee = db.relationship("User", back_populates="tasks")
    property = db.relationship("Property")
    checklist = db.relationship(
        "TaskChecklistItem",
        back_populates="task",
        cascade="all, delete-orphan",
        order_by="TaskChecklistItem.position",
    )
    photos = db.relationship(
        "TaskPhoto",
        back_populates="task",
        cascade="all, delete-orphan",
        order_by="TaskPhoto.created_at",
    )

    def to_dict(self):
        return {
            "id": self.id,
            "unit_name": self.unit_name,
            "address": self.address,
            "description": self.description,
            "scheduled_date": self.scheduled_date.isoformat(),
            "status": self.status,
            "assigned_to": self.assignee.to_dict() if self.assignee else None,
            "assignee_deleted": self.assignee_deleted,
            "property": self.property.summary() if self.property else None,
            "checklist": [item.to_dict() for item in self.checklist],
            "photos": [p.to_dict() for p in self.photos],
        }

    def unfinished_checklist_items(self):
        return [item for item in self.checklist if not item.done]

    def copy_checklist_from(self, prop):
        """Snapshot the property's current checklist onto this task."""
        self.checklist = [
            TaskChecklistItem(text=item.text, position=i) for i, item in enumerate(prop.checklist)
        ]


class TaskChecklistItem(db.Model):
    """One checklist line on a specific cleaning, ticked off by the cleaner."""

    __tablename__ = "task_checklist_items"

    id = db.Column(db.Integer, primary_key=True)
    task_id = db.Column(db.Integer, db.ForeignKey("tasks.id"), nullable=False)
    text = db.Column(db.String(200), nullable=False)
    position = db.Column(db.Integer, nullable=False, default=0)
    done = db.Column(db.Boolean, nullable=False, default=False, server_default=false())
    done_at = db.Column(db.DateTime)
    done_by_id = db.Column(db.Integer, db.ForeignKey("users.id"))

    task = db.relationship("Task", back_populates="checklist")
    done_by = db.relationship("User")

    def to_dict(self):
        return {
            "id": self.id,
            "text": self.text,
            "done": self.done,
            "done_at": self.done_at.isoformat() if self.done_at else None,
            "done_by": self.done_by.first_name if self.done_by else None,
        }


class TaskPhoto(db.Model):
    """A photo an employee takes on arrival ("before") or of the finished unit ("after")."""

    __tablename__ = "task_photos"

    id = db.Column(db.Integer, primary_key=True)
    task_id = db.Column(db.Integer, db.ForeignKey("tasks.id"), nullable=False)
    # Local filename, or the Vercel Blob pathname when stored in the cloud
    filename = db.Column(db.String(255), nullable=False, unique=True)
    # Public Vercel Blob URL for cloud-stored photos (None for local files)
    url = db.Column(db.String(500))
    uploaded_by_id = db.Column(db.Integer, db.ForeignKey("users.id"))
    kind = db.Column(db.String(10), nullable=False, default="after", server_default="after")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    task = db.relationship("Task", back_populates="photos")
    uploaded_by = db.relationship("User")

    def to_dict(self):
        return {
            "id": self.id,
            "url": self.url or f"/api/uploads/{self.filename}",
            "kind": self.kind,
            "uploaded_by": self.uploaded_by.first_name if self.uploaded_by else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
