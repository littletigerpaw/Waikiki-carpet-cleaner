"""Properties (rental units) and their standard cleaning checklists.

- Any logged-in user can read properties (employees need door codes and notes).
- Only managers can add, edit, or delete them.
"""
from flask import Blueprint, jsonify, request

from auth import token_required
from models import ChecklistTemplateItem, Property, Task, db

properties_bp = Blueprint("properties", __name__, url_prefix="/api/properties")

MAX_CHECKLIST_ITEMS = 50
MAX_ITEM_LENGTH = 200


def _clean_checklist(value):
    """Accept a list of strings; drop blanks. Returns (items, error)."""
    if value is None:
        return [], None
    if not isinstance(value, list) or not all(isinstance(x, str) for x in value):
        return None, "checklist must be a list of text items"
    items = [x.strip() for x in value if x.strip()]
    if len(items) > MAX_CHECKLIST_ITEMS:
        return None, f"A checklist can have at most {MAX_CHECKLIST_ITEMS} items"
    if any(len(x) > MAX_ITEM_LENGTH for x in items):
        return None, f"Checklist items must be under {MAX_ITEM_LENGTH} characters"
    return items, None


def _set_checklist(prop, items):
    prop.checklist = [ChecklistTemplateItem(text=text, position=i) for i, text in enumerate(items)]


@properties_bp.get("")
@token_required()
def list_properties():
    props = Property.query.order_by(Property.name).all()
    return jsonify([p.to_dict() for p in props])


@properties_bp.post("")
@token_required("manager")
def create_property():
    data = request.get_json() or {}
    name, address = (data.get("name") or "").strip(), (data.get("address") or "").strip()
    if not name or not address:
        return jsonify({"error": "Name and address are required"}), 400

    items, err = _clean_checklist(data.get("checklist"))
    if err:
        return jsonify({"error": err}), 400

    prop = Property(
        name=name,
        address=address,
        door_code=(data.get("door_code") or "").strip() or None,
        notes=(data.get("notes") or "").strip() or None,
    )
    _set_checklist(prop, items)
    db.session.add(prop)
    db.session.commit()
    return jsonify(prop.to_dict()), 201


@properties_bp.patch("/<int:property_id>")
@token_required("manager")
def update_property(property_id):
    """Edit a property. A new checklist applies to cleanings created afterwards;
    existing cleanings keep the checklist they were created with."""
    prop = db.session.get(Property, property_id)
    if prop is None:
        return jsonify({"error": "Property not found"}), 404

    data = request.get_json() or {}
    for field in ("name", "address"):
        if field in data:
            value = (data[field] or "").strip()
            if not value:
                return jsonify({"error": f"{field} cannot be empty"}), 400
            setattr(prop, field, value)
    for field in ("door_code", "notes"):
        if field in data:
            setattr(prop, field, (data[field] or "").strip() or None)

    if "checklist" in data:
        items, err = _clean_checklist(data["checklist"])
        if err:
            return jsonify({"error": err}), 400
        _set_checklist(prop, items)

    db.session.commit()
    return jsonify(prop.to_dict())


@properties_bp.delete("/<int:property_id>")
@token_required("manager")
def delete_property(property_id):
    """Delete a property. Its cleanings are kept (they still have the unit name
    and address); they're just no longer linked to the property."""
    prop = db.session.get(Property, property_id)
    if prop is None:
        return jsonify({"error": "Property not found"}), 404

    linked = Task.query.filter_by(property_id=prop.id).update({"property_id": None})
    db.session.delete(prop)
    db.session.commit()
    return jsonify({"message": f"{prop.name} deleted", "tasks_unlinked": linked})
