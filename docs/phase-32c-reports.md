# Phase 32C · Owner reports

Open **Administration → Reports** at `/admin/reports`. The owner check and any enrolled second factor apply both to views and server actions. Views, snapshot requests and manual Telegram sends leave records in `monitor_access`. Only aggregate operational metrics enter reports. CSV and browser **Print / Save PDF** contain the same totals shown on screen. Keep downloaded reports private.

Choose today, yesterday, the last seven days, last full Monday–Sunday week, month to date, last month, or an inclusive custom range of up to 366 days. Each report compares the immediately preceding equal number of civil dates. A partial day is compared with a full day. The default timezone is Africa/Lagos, with Africa/Abuja accepted as an alias. Select a metric to investigate current records for those dates. Recalculated totals can change as records expire or update.

- Registrations count created accounts. Active users count distinct accounts with a successful sign-in.
- Search and professor figures sum run counters for jobs last updated during the period. Program and scholarship figures count saved extractions on pages last updated during the period. Multiple pages may describe the same opportunity.
- Gemini calls use recorded usage at last update. Estimates exclude unpriced requests. Changes in cost are unknown when either period includes unpriced requests.
- HTTP counts use retained request events. Periods before monitoring started or beyond retention may have incomplete data. Mail failures count authentication mail failure audits.
- Security incidents and unresolved incidents count incidents opened in the period. Unresolved includes acknowledged cases still unresolved when the report was built.

**Save snapshot** freezes totals and comparison figures. The last 31 snapshots appear under **Recent snapshots**. MongoDB removes snapshots after 365 days. **Send to Telegram** saves a snapshot and attempts an aggregate-only delivery to the configured owner chat. Scheduled reports capture activity up to the scheduled run. If scheduling is enabled, automatic delivery requires an awake app instance.
