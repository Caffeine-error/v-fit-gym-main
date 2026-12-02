# V-Fit Gym

Staff-only React management app with a FastAPI API and MongoDB. The public landing page and self-registration are disabled; staff sign in at `/admin/login` and register members at `/admin/register`. The app does not require Emergent services. Email and SMS notifications are off until configured.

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

5. Open `http://localhost:3000`; it redirects to staff login. After signing in, use **Register member**. The plans API requires staff authentication. Confirm the API is healthy at `http://localhost:8000/api/health`.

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

Configure the static frontend host to rewrite unknown paths (such as `/admin/register` and `/admin`) to `/index.html`; this is required for React Router links to work after a page refresh.

Configure these values in the hosting dashboards, not in committed files:

- Frontend build variable: `REACT_APP_BACKEND_URL=https://api.your-domain.example` (or an empty value when the frontend host reverse-proxies `/api` to FastAPI).
- Backend: `MONGO_URL`, `DB_NAME`, `FRONTEND_URL=https://your-domain.example`, `CORS_ORIGINS=https://your-domain.example`, `JWT_SECRET`, `WEBHOOK_CRON_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
- Set `SEED_SAMPLE_DATA=false` for production. Sample member records are only inserted when explicitly enabled.
- Email is off by default. To enable it, set `EMAIL_ENABLED=true` and supply your email provider's `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and verified `EMAIL_FROM_ADDRESS`.
- SMS uses textbee.dev and an Android phone/SIM as the gateway. Set `SMS_ENABLED=true`, `SMS_PROVIDER=textbee`, and `TEXTBEE_API_KEY` in `backend/.env`; `TEXTBEE_DEVICE_ID` is optional when the TextBee account has a default device. Register and keep the Android gateway phone online, with TextBee allowed to run in the background. Members must opt in on the staff registration form. TextBee's free tier has plan limits, and the carrier's normal SMS charges/allowance still apply. A successful API response means the message was queued, not confirmed delivered.
- Run FastAPI bound to `0.0.0.0` on the port supplied by the hosting provider. Use HTTPS for the site and API.
- Configure the hosting provider's scheduler to call `POST /api/cron/expiry-reminders` daily at 09:00 Asia/Manila, with `Authorization: Bearer <WEBHOOK_CRON_SECRET>`.

The local dashboard can point to the same online API by setting its `REACT_APP_BACKEND_URL` to the production API URL and allowing its exact origin in `CORS_ORIGINS`. This shares one database but still needs internet.

## Android management APK (gym Wi-Fi only)

The Android app packages the staff dashboard and uses native ML Kit camera scanning, so tablet QR scanning does not depend on browser HTTPS camera permissions. When connected, records sync with the FastAPI backend and MongoDB. The APK now also caches plans, members, check-ins, and dashboard figures on the tablet, and queues registrations, payment confirmations, walk-ins, and active-member check-ins while offline. The queue syncs when the tablet reconnects and staff use **Sync now** or the app detects the connection.

1. Install Android Studio with the Android SDK and a supported JDK (Capacitor 8 requires the current Android toolchain). In Android Studio, open `frontend/android`.
2. Reserve a stable LAN IP for the gym PC in the router, then allow inbound TCP port `8000` only on the PC's private network firewall. Do not configure router port forwarding for this local setup.
3. Start MongoDB and the backend on the PC. The backend must listen on `0.0.0.0:8000` and allow the Capacitor origin `http://localhost` in `CORS_ORIGINS` (the server includes it by default).
4. In the tablet APK, open **Gym computer connection** on the staff login screen and save `http://<gym-PC-LAN-IP>:8000`. This setting is stored on that tablet. Use an IP reservation so it does not change.
5. From `frontend`, run `npm run build`, then `npx cap sync android`. In Android Studio, build an APK with **Build > Build Bundle(s) / APK(s) > Build APK(s)**. Install that APK on the tablet and grant its camera permission when prompted.

The app needs a successful staff login while online before offline use; its native session is valid for up to 8 hours. Offline member lookup only works for records cached on that tablet. Deletes, reports, resending messages, and other unsupported server-only actions still require a connection. Email and SMS are sent only after queued registrations/payments sync, and still require configured provider credentials and internet. Offline data remains in the Android app's private storage; protect the tablet with its screen lock. To sync while the gym PC is away, point the tablet at a reachable hosted backend and database; offline capture alone does not create a shared database.
