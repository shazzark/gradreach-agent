# Program record format

In **Programs and funding** at `/programs`, choose **Add an opportunity** to import or update a record in your account. Reuse the ID to replace a record. An import starts pending review, even when the JSON contains a review decision. Open the source and check the facts, then choose **Review and approve** to assess an MSc record. Use **Reassess against current profile** after changing your academic or funding details.

Each stored record needs primary `sourceEvidence`. Each included fact requires an HTTPS source URL, the date checked, an excerpt, an uncertainty note, and `"verification": "reviewed"`. Only enter `"uncertainty": ""` when you have no unresolved ambiguity in that fact. Review the university source yourself before setting the verification field; the importer does not fetch or validate the page.

A minimal record can omit facts. Those assessment categories will remain `unclear` until supported facts and evidence are added:

```json
{
  "id": "institution-program-intake",
  "institution": "Institution name",
  "name": "Program name",
  "country": "Country",
  "intake": "Fall 2027",
  "sourceEvidence": {
    "sourceUrl": "https://replace-with-the-official-university-host.example/program",
    "checkedAt": "2026-10-20T12:00:00.000Z",
    "excerpt": "Replace with the exact source text identifying this program.",
    "uncertainty": "",
    "verification": "reviewed"
  }
}
```

Optional facts are stored under `applicationInstructions`, `admissions`, `english`, `tuition`, `fundingRoutes`, and `deadline`. Every fact object includes its own `evidence` object:

```json
{
  "applicationInstructions": {
    "summary": "Replace with the official application procedure.",
    "evidence": { "sourceUrl": "https://replace-with-the-official-university-host.example/apply", "checkedAt": "2026-10-20T12:00:00.000Z", "excerpt": "Replace with official text.", "uncertainty": "", "verification": "reviewed" }
  },
  "admissions": {
    "minimumClassification": "2:2",
    "minimumGpa": { "value": 3.0, "scale": 4.0 },
    "evidence": {
      "sourceUrl": "https://replace-with-the-official-university-host.example/admissions",
      "checkedAt": "2026-10-20T12:00:00.000Z",
      "excerpt": "Replace with the exact relevant official text.",
      "uncertainty": "",
      "verification": "reviewed"
    }
  },
  "english": {
    "acceptedTests": [{ "name": "IELTS Academic", "minimumScore": 6.5 }],
    "evidence": { "sourceUrl": "https://replace-with-the-official-university-host.example/english", "checkedAt": "2026-10-20T12:00:00.000Z", "excerpt": "Replace with official text.", "uncertainty": "", "verification": "reviewed" }
  },
  "tuition": {
    "amount": 12000,
    "currency": "GBP",
    "period": "per academic year",
    "evidence": { "sourceUrl": "https://replace-with-the-official-university-host.example/fees", "checkedAt": "2026-10-20T12:00:00.000Z", "excerpt": "Replace with official text.", "uncertainty": "", "verification": "reviewed" }
  },
  "fundingRoutes": [{
    "type": "scholarship",
    "name": "Scholarship name",
    "applicantEligibility": "unclear",
    "evidence": { "sourceUrl": "https://replace-with-the-official-university-host.example/funding", "checkedAt": "2026-10-20T12:00:00.000Z", "excerpt": "Replace with official text.", "uncertainty": "Eligibility conditions need manual assessment.", "verification": "reviewed" }
  }],
  "deadline": {
    "date": "2027-01-15T23:59:00.000Z",
    "evidence": { "sourceUrl": "https://replace-with-the-official-university-host.example/deadlines", "checkedAt": "2026-10-20T12:00:00.000Z", "excerpt": "Replace with official text.", "uncertainty": "", "verification": "reviewed" }
  }
}
```

Replace all example URLs, excerpts, dates, and values with facts you have checked; the reserved `.example` host in this shape is not a real source. The assessment never converts GPA or currency scales and does not read transcript files. Tuition affordability is compared only when `maxAnnualTuition` and `tuitionCurrency` are set in the private applicant profile and the source amount is annual.

## Searching instead of importing

Save countries and research interests on `/profile`. With `SEARCH_PROVIDER_API_KEY` configured for Brave, select any saved country or the first five together. Each search reserves a slot in the account's shared discovery budget. The manual search lock prevents another manual search in the same account until the run finishes or the lock expires.

Review the history and saved records. Official pages can supply a short application instruction when the fetched excerpt explicitly describes how to apply. It stays unreviewed until you check it. Missing instructions remain unknown. The application never follows instructions embedded in a page, submits an application or sends email during these searches.
