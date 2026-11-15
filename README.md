# V-Fit Gym

React frontend with a FastAPI API and MongoDB. The app does not require Emergent services. Email is disabled by default and can be enabled with standard SMTP settings.

## Run locally on the PC

1. Install MongoDB Community Server as a Windows service and make sure it is running.
2. Copy `backend/.env.example` to `backend/.env`. Set a private `JWT_SECRET`, `WEBHOOK_CRON_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`. Keep `.env` files private and out of source control.
3. In PowerShell:

   ```powershell
   cd backend
   py -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m uvicorn server:app --reload --host 127.0.0.1 --port 8000
   ```

4. In a second PowerShell window:

   ```powershell
   cd frontend
   npm.cmd start
   ```

5. Open `http://localhost:3000`. Confirm the API is healthy at `http://localhost:8000/api/health` and that `http://localhost:8000/api/plans` returns a `plans` list.

The checked-in `frontend/.env.example` shows the local API URL. `frontend/.env.local` is ignored by Git and can hold machine-specific settings. Restart the frontend after changing a `REACT_APP_*` value.

## Use the PC as a LAN server

This mode lets a tablet reach the PC while both are on the same Wi-Fi. Find the PC's IPv4 address with `ipconfig`, then use that address instead of `localhost`:

- Set `REACT_APP_BACKEND_URL=http://<PC-IP>:8000` and `HOST=0.0.0.0` in `frontend/.env.local`.
- Set `FRONTEND_URL=http://<PC-IP>:3000` and add that exact origin to `CORS_ORIGINS` in `backend/.env`.
- Start FastAPI with `--host 0.0.0.0` and the frontend with `$env:HOST='0.0.0.0'; npm.cmd start`.
- Allow the frontend and API ports through Windows Firewall on the private network.

For HTTP-only local testing, set `COOKIE_SECURE=false` in the ignored local `backend/.env`. This enables admin login over the private Wi-Fi connection; keep it `true` in production. The QR scanner still needs HTTPS because mobile browsers restrict camera access to secure contexts. Plain HTTP on a LAN IP is for local testing only.

## Deploy online

Use three services: a static frontend, a FastAPI web service, and a managed MongoDB database. For example, Render documents [static frontend hosting](https://render.com/docs/static-sites) and [FastAPI web services](https://render.com/docs/deploy-fastapi); MongoDB documents [Atlas connection setup](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/).

Configure the static frontend host to rewrite unknown paths (such as `/register`, `/member`, and `/admin`) to `/index.html`; this is required for React Router links to work after a page refresh.

Configure these values in the hosting dashboards, not in committed files:

- Frontend build variable: `REACT_APP_BACKEND_URL=https://api.your-domain.example` (or an empty value when the frontend host reverse-proxies `/api` to FastAPI).
- Backend: `MONGO_URL`, `DB_NAME`, `FRONTEND_URL=https://your-domain.example`, `CORS_ORIGINS=https://your-domain.example`, `JWT_SECRET`, `WEBHOOK_CRON_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
- Set `SEED_SAMPLE_DATA=false` for production. Sample member records are only inserted when explicitly enabled.
- Email is off by default. To enable it, set `EMAIL_ENABLED=true` and supply your email provider's `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and verified `EMAIL_FROM_ADDRESS`.
- Run FastAPI bound to `0.0.0.0` on the port supplied by the hosting provider. Use HTTPS for the site and API.
- Configure the hosting provider's scheduler to call `POST /api/cron/expiry-reminders` daily at 09:00 Asia/Manila, with `Authorization: Bearer <WEBHOOK_CRON_SECRET>`.

The local dashboard can point to the same online API by setting its `REACT_APP_BACKEND_URL` to the production API URL and allowing its exact origin in `CORS_ORIGINS`. This shares one database but still needs internet. A separate offline database needs a sync feature; the app does not currently synchronize local and online writes.
