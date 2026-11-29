# Waikiki Carpet Cleaners — Task Manager

[![CI](https://github.com/littletigerpaw/Waikiki-carpet-cleaner/actions/workflows/ci.yml/badge.svg)](https://github.com/littletigerpaw/Waikiki-carpet-cleaner/actions/workflows/ci.yml)

Task management app for an Airbnb / vacation-rental cleaning company. Managers schedule
cleanings and manage the team; employees see their assignments, update status, and upload
photos of finished units straight from their phone camera.

| Layer    | Tech |
|----------|------|
| Frontend | React, Vite, TypeScript, React Router, Vitest + Testing Library |
| Backend  | Python, Flask, SQLAlchemy, Flask-Migrate (Alembic), JWT auth, pytest |
| Database | SQLite (local) · PostgreSQL on Neon (production) |
| Photos   | Local `uploads/` folder (local) · Vercel Blob (production) |
| Hosting  | Vercel services (React + Flask in one project, one domain) · GitHub Actions (CI + migrations) |

## Features
- Separate **manager** and **employee** login portals, hashed passwords, role-protected routes
- **Managers:** dashboard stats, schedule / edit / reassign / delete cleanings, filter tasks
  (search, status, employee, date range), add employees, deactivate / reactivate employees
- **Data clean-up (managers):** bulk-delete completed cleanings older than 30 days–1 year (with a
  preview), permanently delete deactivated employees, delete any photo
- **Properties:** each unit's address, door code, notes and standard cleaning checklist, stored once
- **Checklists:** every cleaning gets its property's checklist; cleaners must tick every item
  before marking it Completed (managers can override)
- **Before & after photos:** separate sections, taken straight from the phone camera
- **Calendar (managers):** week view, drag a cleaning to another day to reschedule, tap to edit
- **Employees:** today's and upcoming cleanings with door codes, checklists, status and photos
- **Everyone:** My Account page with password change

## Run locally (two terminals)

**Terminal 1 — backend (http://localhost:5001)**
```bash
cd backend
python3 -m venv venv && source venv/bin/activate   # first time only
pip install -r requirements-dev.txt                 # first time only
cp .env.example .env                                # first time only
flask db upgrade                                    # create / update tables
python seed.py                                      # optional: reset to demo data
python app.py
```

**Terminal 2 — frontend (http://localhost:5173)**
```bash
cd frontend
npm install        # first time only
npm run dev
```
Vite proxies `/api/*` to Flask, so no CORS setup is needed in development.

### Demo logins (after `python seed.py`)
| Portal   | Email                 | Password    |
|----------|-----------------------|-------------|
| Manager  | manager@waikiki.com   | manager123  |
| Employee | leilani@waikiki.com   | employee123 |
| Employee | noah@waikiki.com      | employee123 |

### Testing on a phone
Put the phone on the same Wi-Fi as your computer and open the **Network** URL that
`npm run dev` prints (e.g. `http://192.168.1.20:5173`).

## Tests
```bash
cd backend && pytest          # API tests: auth, permissions, tasks, photos, Vercel Blob storage, config
cd frontend && npm test       # login page, route guards, API client, photo compression
```
GitHub Actions runs both suites (backend on SQLite **and** real PostgreSQL), lint, a type-checked
build, and a migration up/down check on every push.
On pushes to `main` it then applies migrations to the production database.

## Database changes (migrations)
After editing `backend/models.py`:
```bash
cd backend
flask db migrate -m "describe the change"   # generates a file in migrations/versions/
flask db upgrade                            # applies it
```
Commit the new migration file. When you push to `main`, GitHub Actions applies it to the
production database (once the `DATABASE_URL` secret is set, see below).

## Deploy (Vercel + Neon + Vercel Blob)

```
Browser ──► Vercel project (one domain, two services from vercel.json)
              ├── /api/*  → "backend" service  (Flask, backend/app.py)
              │                ├─► Neon PostgreSQL   (users, tasks)
              │                └─► Vercel Blob       (photos)
              └── /*      → "frontend" service (Vite build of frontend/,
                                                unknown paths → index.html)
```
Flask receives the full path (e.g. `/api/auth/login`), which is why every route starts with `/api`.
The browser calls `/api/...` on the same domain, so there's no CORS and no API URL to configure.

### 1. Vercel project (site + API)
1. [vercel.com](https://vercel.com) → **Add New → Project** → import this GitHub repo.
   Leave **Root Directory** as the repo root: `vercel.json` defines the two services.
2. **Settings → Environment Variables** (Production): add `SECRET_KEY` = output of
   `python3 -c "import secrets; print(secrets.token_hex(32))"`.

### 2. Database and photo storage (Vercel → Storage tab)
1. **Create Database → Neon (Postgres)** → connect to the project. Adds `DATABASE_URL`.
2. **Create → Blob** → access **Public** → connect to the project (Production), and tick
   **Add a read-write token env var**. Adds `BLOB_STORE_ID` and `BLOB_READ_WRITE_TOKEN`.
   *Hobby plan: 1 GB storage + 10 GB transfer per month, never billed; Blob pauses if exceeded.*
3. Redeploy (push to `main`, or GitHub → Actions → CI → **Run workflow**).

### 3. Create the tables and your manager login (one time, from your computer)
Copy the Neon connection string (Vercel → Storage → your database → `DATABASE_URL`), then:
```bash
cd backend && source venv/bin/activate
export DATABASE_URL="postgresql://...your Neon URL..."
flask db upgrade          # creates the tables in Neon
flask create-manager      # prompts for name, email, password
unset DATABASE_URL        # back to your local SQLite database
```

### 4. Automatic migrations
Add the GitHub secret `DATABASE_URL` (see step 5). Every push to `main` that passes the tests
then runs `flask db upgrade` on production before deploying.

### 5. Deploy pipeline (deploys only after tests pass)
```
push to main → backend + frontend tests → migrate Neon → vercel deploy --prod → health check
```
Add these GitHub Actions secrets (Settings → Secrets and variables → Actions):
| Secret | Where to find it |
|--------|------------------|
| `DATABASE_URL` | Neon **unpooled** connection string |
| `VERCEL_TOKEN` | vercel.com/account/settings/tokens (scope: your team; renew before it expires) |
| `VERCEL_ORG_ID` | Vercel → Team Settings → General → Team ID (`team_…`) |
| `VERCEL_PROJECT_ID` | Vercel → Project → Settings → General → Project ID (`prj_…`) |

`vercel.json` turns off Vercel's own Git deploys for `main`, so GitHub Actions is the only
way code reaches production. To deploy by hand in an emergency: `npx vercel@68.0.0 deploy --prod`.

### 6. Check it
- `https://<your-app>.vercel.app/api/health` → `{"status": "ok"}`
- Log in as your manager, add an employee, log in as them on a phone, take a photo.

> **Notes**
> - Photos are shrunk in the browser (max 2000px JPEG) before upload, because Vercel limits
>   each request to 4.5 MB. Multiple photos upload one at a time.
> - Photo links use random 32-character names: anyone with the exact link can view the
>   photo, but links can't be guessed. Deleted photos can stay in Vercel's cache for ~1 minute.
> - Vercel and Neon free tiers suit a small team. Neon's free database pauses when idle,
>   so the first request after a quiet period can take a second or two.

## API
| Method | Route                                   | Who |
|--------|-----------------------------------------|-----|
| POST   | /api/auth/login                         | anyone |
| GET    | /api/auth/me                            | logged in |
| POST   | /api/auth/change-password               | logged in |
| GET    | /api/manager/dashboard                  | manager |
| POST   | /api/manager/employees                  | manager |
| PATCH  | /api/manager/employees/:id              | manager (`{"is_active": false}` deactivates) |
| DELETE | /api/manager/employees/:id              | manager (deactivated employees only) |
| GET    | /api/manager/cleanup?days=N             | manager (preview: counts only) |
| POST   | /api/manager/cleanup                    | manager (`{"days": N}` deletes old completed tasks) |
| DELETE | /api/manager/tasks/:id/photos/:photoId  | manager |
| POST   | /api/manager/tasks                      | manager |
| PATCH  | /api/manager/tasks/:id                  | manager (edit / reassign) |
| DELETE | /api/manager/tasks/:id                  | manager |
| GET    | /api/properties                         | logged in (includes door codes) |
| POST   | /api/properties                         | manager (`checklist`: list of strings) |
| PATCH  | /api/properties/:id                     | manager |
| DELETE | /api/properties/:id                     | manager (cleanings are kept, unlinked) |
| GET    | /api/employee/tasks                     | employee |
| PATCH  | /api/employee/tasks/:id/checklist/:itemId | employee (`{"done": true}`) |
| PATCH  | /api/employee/tasks/:id                 | employee (status) |
| POST   | /api/employee/tasks/:id/photos          | employee (multipart: `photos`, `kind` = before/after) |
| DELETE | /api/employee/tasks/:id/photos/:photoId | employee |
| GET    | /api/uploads/:filename                  | local dev photo storage only |
| GET    | /api/health                             | health check |

## Useful commands
```bash
flask create-manager      # add a manager (set DATABASE_URL to target production)
flask db upgrade          # apply migrations (same)
```
