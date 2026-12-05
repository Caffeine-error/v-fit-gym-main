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

## Android tablet-only APK

The Android-only build runs the staff dashboard against a SQLite database stored privately on the tablet. Registration, member edits/deletes, payments, ₱99 walk-ins, revenue statistics, check-in history, and native ML Kit QR scanning work without the PC or gym Wi-Fi. The tablet starts with an empty database; it does not import or sync the old MongoDB records, and its data is not shared with another device.

1. Build from `frontend`: run `npm run build`, then `npx cap sync android`. Open `frontend/android` in Android Studio and choose **Build > Build Bundle(s) / APK(s) > Build APK(s)**, or run `gradlew assembleDebug` from the `frontend/android` folder. Install `app/build/outputs/apk/debug/app-debug.apk` on the tablet and allow installation from that source.
2. Open the app and create the first local staff login. Later launches use that tablet account; it is separate from the PC/server staff account.
3. In management, open **Notifications**. Enter the gym Gmail address, its Gmail App Password, and the TextBee API key, then save. The APK contains no Gmail or TextBee secrets; Android Keystore encrypts these credentials on the tablet.
4. A member confirmation email is sent through Gmail SMTP with registration details and the QR image. SMS is sent through TextBee only when the member opted in. TextBee must have an online paired gateway and an SMS-capable SIM; carrier charges or plan limits may apply. “Accepted” means TextBee accepted the request, not that the recipient handset confirmed delivery.

SQLite records remain on this tablet and require internet only for Gmail/TextBee delivery. If a message fails or the tablet was offline, use **Notifications > Retry unsent confirmations** after restoring internet and checking the providers. Automatic retry is attempted when the app detects connectivity returning. The APK disables Android backup; uninstalling the app or clearing its storage deletes the local records and saved provider credentials. Keep separate backups if these records must be retained. Local tablet records do not appear in the PC or website database.
