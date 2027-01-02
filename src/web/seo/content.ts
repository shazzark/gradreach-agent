export const steps = [
  ['Tell us your goal', 'Save the countries, academic fields, research interests and funding options you want to explore.'],
  ['Get matched', 'Choose a country and search official sources. Compare each result with your interests and save promising options.'],
  ['Check the evidence', 'Open the original pages to confirm entry requirements, funding terms and how to apply. Review professor profiles separately.'],
  ['Track deadlines', 'Start a checklist, confirm the closing date and gather your documents. Submit your application on the official site.'],
] as const;

export const faq = [
  ['Is GradReach free?', 'Yes. You can create a free account, save matches and track applications. Universities may charge their own application fees.'],
  ['Do you send emails on my behalf?', 'No. GradReach sends account messages such as verification and reset codes. You can review outreach drafts, but automatic delivery to professors is disabled by default and unavailable for web accounts.'],
  ['Which countries are supported?', 'Reviewed university sources cover 42 countries, including Canada, Belgium, Japan and Australia. Coverage varies by institution. GradReach searches the web for any country in your profile. Check each source before applying.'],
  ['How do you avoid guessing eligibility or funding?', 'GradReach compares your profile with documented requirements. Missing or ambiguous evidence stays unclear. A research match cannot confirm admission or a scholarship.'],
  ['What happens to unverified sources?', 'Leads from unverified hosts go to human review. They cannot be used to generate or approve outreach drafts.'],
  ['How is my data stored?', 'GradReach stores profile details, saved opportunities and checklist progress in MongoDB, with access scoped to your account. Passwords and one-time codes are stored as hashes.'],
  ['Can I delete my account or data?', 'You can edit your profile and remove matches from Saved. For account deletion, contact the site operator privately. There is no self-service account deletion yet.'],
  ['Does GradReach read my Gmail?', 'No. Web accounts do not connect to Gmail. A future reply sync would require a separate connection and your permission.'],
] as const;
