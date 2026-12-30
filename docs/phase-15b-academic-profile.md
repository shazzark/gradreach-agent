# Phase 15B · Academic profile

In Account → Profile, save the country of residence separately from nationality and current location. Under Study goals, choose research, coursework, a mixed program or either format. Undecided leaves the preference empty. Under Research record, describe projects and list publications or presentations, including their status. Each note accepts up to 2,000 characters. Leave optional entries blank to clear them.

The authenticated profile action stores these fields under `applicant.academicBackground` in the account's existing MongoDB profile. No migration is required. Older forms that omit these fields preserve saved values. The local JSON example shows the optional shape. Study format accepts `research`, `coursework`, `mixed`, `either` or an empty string.

The profile still uses the existing classification, grade, English evidence, intake and funding fields. A supplied GPA scale must be positive and cover the grade. Provide a three-letter currency code for an annual tuition limit, including zero. The format check does not verify currency availability or convert amounts.

Web searches use target countries, fields and research interests. Keep personal details out of those fields. Research notes, publications, residence and study format are excluded from search queries. Saving does not trigger discovery or outreach. No new data is sent to Gemini. Comparing these preferences against documented eligibility and funding requirements remains Phase 15C.
