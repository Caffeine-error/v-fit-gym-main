# V-Fit Gym (Villamor Fitness Gym) Website, PRD

## Original problem statement
Sample gym website for the Philippine market (dark black-and-RED theme (changed from mint on owner request) with dark/light toggle), for customers, members and gym management. Philippine peso pricing, responsive, realistic features. Membership plans and registration form content must follow the owner's physical store materials exactly.

## Business facts (from owner's uploaded photos, confirmed)
- One location: Danao City 6004, Cebu. Hours: Mon–Sat 8AM–8:30PM, Sun 8AM–5:30PM
- FREE MEMBERSHIP!!! Regular Session ₱99; Monthly ₱899 (+₱50 Treadmill/month); Student/Senior ₱799 (+₱50 Treadmill, No Valid ID No Discount); 2 Months ₱1,800 (Hot Deals); 3 Months ₱2,500; 6 Months ₱4,800 and 1 Year ₱9,500 (FREE WiFi, Treadmill)
- Coaching: Weight Training ₱250/session; 30 Days Coaching ₱2,000 (meal plan, 30-day program, valid 1 month)
- Payment First Policy (No Payment, No Gym); Metrobank/InstaPay QR "VFitGymDanao"; FB/IG "V-Fit Gym Danao"
- Registration = Waiver and Release (spelling fixed only) + Name, Address, Mobile No., Birthday, Signature + In Case of Emergency: Contact Person, Mobile No., Address

## Architecture
React (CRA + Tailwind + shadcn) / FastAPI / MongoDB. Plans in backend/gym_data.py. JWT cookie auth for admin.
Logo: AI-redrawn black logo with red accents (was mint, hue-shifted to red) at frontend/public/brand/logo.webp

## Implemented (2026-10-28)
- Landing: hero, why-us (owner's reasons), plans, facilities, hours/open-now, payment policy, map, CTA, footer
- /register: plan picker + add-ons with a live total, the waiver text, the form fields in order, a birthday calendar, a signature pad, and a success screen with a reference code
- /member: look up a membership by mobile number and birthday (status, days left, check-ins)
- /admin: stats and a 7-day revenue chart, a members table (search/filter, view the signed waiver, mark paid/renew, check in, delete), and walk-in check-ins (₱99 / ₱250)
- Dark/light toggle; sample members are seeded and labelled "sample"

## Backlog
- P1: real gym photos, exact street address, real FB/IG URLs, actual InstaPay QR image
- P1: SMS/Messenger reminder before expiry; printable waiver PDF
- P2: staff accounts with roles, reports export (CSV), class/coach schedule

## Update (2026-11-03)
- All mint accents switched to the original V-Fit red (dark + light themes); original logo restored
- Removed every "Never crowded" mention (hero, why-us, marquee, floor heading)

## Saved versions
- Template 1 (2026-11-03): red theme, "Never crowded" removed. git tag `template-1`, code zip templates/template-1.zip, DB dump templates/template-1-database.archive. Restore on request: "restore Template 1".

## Update (2026-11-03) - Responsive pass
- Root font scaling per device (<360, 360-399, >=1920, >=2560, >=3400), custom screens xs/3xl/4xl/short(landscape phones)/touch
- Safe-area (notch) padding, iOS no-zoom inputs, touch tap targets & no sticky hover, print styles + Print receipt button
- Fixed register page overflow on phones; admin table collapses columns on mobile
- Verified no horizontal overflow at 320/360/390/768/844x390/1024/1366/1920/2560 on /, /register, /member, /admin
- 2026-11-03: Logo changed to the redrawn black logo with red accents instead of the uploaded photo
- 2026-11-03: Logo replaced with the owner-uploaded clean red logo file (cache-busted ?v=3)

## Update (2026-11-09) - Email + QR check-in
- Registration form: required Email field after Mobile No.
- Email delivery uses standard SMTP configured through backend environment variables; it is disabled until SMTP is explicitly configured. Emails include registration confirmation (plan details + QR), activation email on mark-paid, and an expiry reminder 3 days before end.
- Expiry reminders require a host scheduler (or Windows Task Scheduler locally) to POST `/api/cron/expiry-reminders` daily at 9:00 Asia/Manila with `Authorization: Bearer WEBHOOK_CRON_SECRET`; delivery remains idempotent via `cron_runs` and `reminder_sent_for` per end date.
- Per-member qr_token; QR PNG at GET /api/qr/{token}.png (content "VFIT:<token>"); QR shown on success screen + member page
- Admin "Scan QR" tab (html5-qrcode camera + typed reference fallback): POST /api/admin/scan shows Active / Expiring in N days / Expired / Not paid; auto check-in if active (deduped within 2h)
- Email links and QR images use the configured `FRONTEND_URL` so local and production deployments can choose their own canonical address.
- Navbar: Login dropdown (Member login / Staff) beside Register; removed "I'm already a member" CTA button


## Update (2026-11-09) - Resend email + scan sounds
- Members tab: Mail button (only if member has email) -> POST /api/admin/members/{id}/resend-email (auth, 60s cooldown per member; pending/expired get registration email, active gets activation email; both include QR)
- Scan QR tab: Web Audio tones (frontend/src/lib/scanSounds.js): success two rising beeps (active), double mid beep (expiring <=7 days), low buzz (expired / not paid / unknown code); mute toggle saved in localStorage
- Template 2 saved: git tag `template-2`, templates/template-2.zip, templates/template-2-database.archive


## Update (2026-11-09) - Reports (daily / monthly / yearly)
- Admin header: single "Generate reports" button -> dialog to pick Daily (calendar), Monthly (month + year) or Yearly (year) -> GET /api/admin/reports?period=daily|monthly|yearly&day=YYYY-MM-DD (auth, Philippine time)
- Workbook (backend/reports.py, openpyxl): Summary, "By day" (monthly) / "By month" (yearly) breakdown with totals, Check-ins, Payments (+TOTAL), Walk-ins (+TOTAL), New registrations

