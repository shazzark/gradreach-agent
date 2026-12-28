export type CandidateStatus =
  | 'researching'
  | 'needs-evidence'
  | 'ready-for-review'
  | 'approved'
  | 'sent'
  | 'replied'
  | 'closed';

export interface ProfessorCandidate {
  id: string;
  /** Saved page or lead title; it is not a professor identity. */
  name: string;
  /** Set only when an official individual profile identifies this person. */
  professorName?: string;
  institution: string;
  country: string;
  /** Discovery classification is optional so older saved leads remain readable. */
  leadType?: 'professor_profile' | 'school' | 'program' | 'research_area' | 'discovery';
  /** Search scope only; it does not assert the person's country or affiliation. */
  searchRegion?: string;
  officialProfileUrl?: string;
  officialContactUrl?: string;
  officialEmail?: string;
  emailSourceUrl?: string;
  programUrl?: string;
  fundingSourceUrl?: string;
  eligibilitySourceUrl?: string;
  sourceCheckedAt?: string;
  discoveryEvidence?: DiscoveryEvidence[];
  /** A human lead review does not establish the authority of an open-web source. */
  evidenceStatus?: 'unverified-host' | 'trusted-host';
  /** Human discovery decision; independent of evidence triage and outreach approval. */
  discoveryReview?: { decision: 'accepted' | 'rejected'; reviewedAt: string };
  fitSummary?: string;
  personalizedDraft?: string;
  approvedDraftHash?: string;
  approvedAt?: string;
  status: CandidateStatus;
  approvedForSending: boolean;
  priority: number;
}

/** A search-result excerpt is a lead for review, never verified applicant-facing evidence. */
export interface DiscoveryEvidence {
  kind: 'search-result' | 'official-page' | 'professor-profile' | 'research' | 'program' | 'contact';
  sourceUrl: string;
  excerpt: string;
  retrievedAt: string;
  verification: 'unverified' | 'reviewed';
  region: string;
  query: string;
  /** Exact quote extracted from this same official page, when page checks support it. */
  quote?: string;
}

export type EvidenceTriageRecommendation = 'likely relevant' | 'uncertain' | 'unlikely';

export interface EvidenceTriageFact {
  kind: 'identity' | 'research' | 'context';
  sourceUrl: string;
  quote: string;
}

/** Stored separately from ProfessorCandidate so triage never changes review or send state. */
export interface CandidateEvidenceTriage {
  candidateId: string;
  recommendation: EvidenceTriageRecommendation;
  rationale: string;
  facts: EvidenceTriageFact[];
  triagedAt: string;
}

export interface OutreachAttempt {
  candidateId: string;
  recipientEmail: string;
  scheduledFor: string;
  state: 'queued' | 'sending' | 'sent' | 'failed' | 'uncertain' | 'cancelled';
  deliveryAttempts?: number;
  lastAttemptAt?: string;
  nextAttemptAt?: string;
  sentAt?: string;
  providerMessageId?: string;
  failureCode?: string;
  replyStatus?: 'replied' | 'no-response' | 'declined';
  replyRecordedAt?: string;
  /** Gmail message id that confirmed a reply; a header-level identifier, never message content. */
  replyMessageId?: string;
  followUpStatus?: 'not-planned' | 'due' | 'scheduled' | 'sent' | 'closed';
  followUpScheduledFor?: string;
}

export interface SchedulerControl {
  paused: boolean;
  timeZone: string;
  dailyLimit: number;
}

/** Lower bound of the owner's configured per-local-day send cap. */
export const MIN_DAILY_LIMIT = 1;
/** Hard ceiling: the owner asked for a maximum of five messages per local calendar day. */
export const MAX_DAILY_LIMIT = 5;
export const DAILY_LIMIT_MESSAGE = `dailyLimit must be an integer from ${MIN_DAILY_LIMIT} to ${MAX_DAILY_LIMIT}`;

/** Single source of truth for the daily-limit invariant; every call site still checks independently. */
export function isValidDailyLimit(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_DAILY_LIMIT && value <= MAX_DAILY_LIMIT;
}

export interface QueueSelection {
  dateKey: string;
  limit: number;
  remainingCapacity: number;
  selected: ProfessorCandidate[];
  skipped: Array<{ candidateId: string; reason: string }>;
}

const REQUIRED_EVIDENCE: Array<keyof ProfessorCandidate> = [
  'officialProfileUrl',
  'emailSourceUrl',
  'programUrl',
  'sourceCheckedAt',
  'fitSummary',
  'personalizedDraft',
];

function hasValidEmail(value: string | undefined): value is string {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function hasSecureUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function candidateReadinessIssue(candidate: ProfessorCandidate): string | undefined {
  if (candidate.evidenceStatus === 'unverified-host') return 'evidence from an unverified host is for human review only';
  if (!candidate.approvedForSending || candidate.status !== 'approved') {
    return 'not approved for sending';
  }
  if (!hasValidEmail(candidate.officialEmail)) return 'missing a valid email address';
  for (const field of REQUIRED_EVIDENCE) {
    const value = candidate[field];
    if (typeof value !== 'string' || value.trim().length === 0) {
      return `missing ${field}`;
    }
  }
  for (const field of ['officialProfileUrl', 'emailSourceUrl', 'programUrl'] as const) {
    if (!hasSecureUrl(candidate[field])) return `${field} must be an HTTPS source`;
  }
  return undefined;
}

function dateKeyFor(value: string, timeZone: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date: ${value}`);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value;
  const year = part('year');
  const month = part('month');
  const day = part('day');
  if (!year || !month || !day) throw new Error(`Could not calculate local date in ${timeZone}`);
  return `${year}-${month}-${day}`;
}

/** Selects a safe, evidence-complete set for a local calendar day. This does not send email. */
export function selectDailyOutreachBatch(input: {
  candidates: ProfessorCandidate[];
  attempts: OutreachAttempt[];
  now: string;
  timeZone: string;
  dailyLimit?: number;
}): QueueSelection {
  const limit = input.dailyLimit ?? MAX_DAILY_LIMIT;
  if (!isValidDailyLimit(limit)) {
    throw new Error(DAILY_LIMIT_MESSAGE);
  }
  const dateKey = dateKeyFor(input.now, input.timeZone);
  const countedAttempts = input.attempts.filter((attempt) =>
    attempt.state !== 'cancelled' && dateKeyFor(attempt.scheduledFor, input.timeZone) === dateKey,
  );
  const remainingCapacity = Math.max(0, limit - countedAttempts.length);
  const priorIds = new Set(input.attempts.filter((attempt) => attempt.state !== 'cancelled').map((attempt) => attempt.candidateId));
  const priorEmails = new Set(input.attempts.filter((attempt) => attempt.state !== 'cancelled').map((attempt) => attempt.recipientEmail.trim().toLowerCase()));
  const seenEmails = new Set<string>();
  const skipped: QueueSelection['skipped'] = [];
  const ready: ProfessorCandidate[] = [];

  for (const candidate of [...input.candidates].sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name))) {
    const issue = candidateReadinessIssue(candidate);
    if (issue) {
      skipped.push({ candidateId: candidate.id, reason: issue });
      continue;
    }
    const email = candidate.officialEmail!.trim().toLowerCase();
    if (priorIds.has(candidate.id) || priorEmails.has(email) || seenEmails.has(email)) {
      skipped.push({ candidateId: candidate.id, reason: 'duplicate or previously contacted' });
      continue;
    }
    seenEmails.add(email);
    ready.push(candidate);
  }

  const selected = ready.slice(0, remainingCapacity);
  for (const candidate of ready.slice(remainingCapacity)) {
    skipped.push({ candidateId: candidate.id, reason: 'daily limit reached' });
  }
  return { dateKey, limit, remainingCapacity, selected, skipped };
}

/** Returns YYYY-MM-DD for the given instant in the applicant's configured timezone. */
export function getLocalDateKey(instant: string, timeZone: string): string {
  return dateKeyFor(instant, timeZone);
}
