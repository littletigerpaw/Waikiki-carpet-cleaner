"""Where task photos live.

- Production (a Vercel Blob store is connected): Vercel Blob. Vercel's servers
  have no permanent disk, so photos must live somewhere else.
- Development / tests: the local `uploads/` folder, served by /api/uploads/<name>.

The `vercel-blob` library needs Python 3.11+, so it is imported only when Blob
is actually used (production runs 3.12; local development may use older Python).
"""
import os
import uuid

from flask import current_app

BLOB_FOLDER = "task-photos"


def using_blob():
    return bool(current_app.config.get("BLOB_ENABLED"))


def _blob_client():
    """The Vercel Blob API (synchronous version). Tests replace this with a fake."""
    from vercel.blob import sync as blob

    return blob


def save_photo(file_storage, ext):
    """Store an uploaded file. Returns (storage_key, public_url_or_None)."""
    # Random name: never trust the uploaded filename, avoid collisions, and make
    # public Blob URLs impossible to guess
    filename = f"{uuid.uuid4().hex}.{ext}"

    if using_blob():
        result = _blob_client().put_blob(
            f"{BLOB_FOLDER}/{filename}",
            file_storage.read(),
            access="public",
            content_type=file_storage.mimetype or None,
        )
        return result.pathname, result.url

    os.makedirs(current_app.config["UPLOAD_FOLDER"], exist_ok=True)
    file_storage.save(os.path.join(current_app.config["UPLOAD_FOLDER"], filename))
    return filename, None


def delete_photo_file(photo):
    if photo.url:  # stored in Vercel Blob
        if using_blob():
            # Deleting a blob that's already gone succeeds, so this is safe to repeat
            _blob_client().delete_blob(photo.url)
        return

    path = os.path.join(current_app.config["UPLOAD_FOLDER"], photo.filename)
    if os.path.exists(path):
        os.remove(path)
