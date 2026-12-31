import type { GradReachRepositories } from '../infrastructure/mongo-storage.ts';
import type { ApplicantProfile } from '../domain/applicant-profile.ts';
import { assessProgram, scholarshipChecks, type AssessmentFinding, type OfficialEvidence, type ProgramRecord } from '../domain/program-assessment.ts';
import { needsRecheck } from '../domain/evidence-freshness.ts';
import { reviewedRequirements } from '../domain/reviewed-requirements.ts';
import { applicationGuidance } from './application-guidance.ts';
import { compareMatches, matchItem } from './journey-model.ts';
import { safeOfficialSourceUrl } from './safe-source-url.ts';

export type AssistantReply = {
  message: string;
  answers: Array<{ id: string; name: string; lines: string[]; citations: Array<{ url: string; date: string }> }>;
};

type Workspace = {
  profiles: Pick<GradReachRepositories['profiles'], 'get'>;
  opportunities: Pick<GradReachRepositories['opportunities'], 'get' | 'list'>;
};

function topic(text: string) {
  if (/\b(deadlines?|due|closing|close[sd]?)\b/i.test(text)) return 'deadline';
  if (/\b(documents?|paperwork|transcripts?|how (?:do i|to|can i) apply)\b/i.test(text)) return 'documents';
  if (/\b(gpa|cgpa|grades?|classification)\b/i.test(text)) return 'grades';
  if (/\b(english|ielts|toefl)\b/i.test(text)) return 'english';
  if (/\b(tuition|fees?|budget|afford\w*|costs?)\b/i.test(text)) return 'tuition';
  if (/\b(scholarships?|awards?|bursary|bursaries|grants?)\b/i.test(text)) return 'scholarship';
  if (/\b(funding|funded|stipends?)\b/i.test(text)) return 'funding';
  if (/\b(missing|qualifications?|gaps?|requirements?|eligible|eligibility|match(es)?|fit)\b/i.test(text)) return 'requirements';
  return undefined;
}

function answerFor(program: ProgramRecord, profile: ApplicantProfile, question: string, now: Date) {
  const intent = topic(question);
  const source = program.sourceEvidence;
  const kind = program.type ?? program.kind ?? 'msc_program';
  if (!source || source.verification !== 'reviewed' || source.uncertainty.trim() ||
      !safeOfficialSourceUrl(source.sourceUrl) || program.reviewStatus !== 'approved' ||
      needsRecheck(program, now) || kind === 'company_graduate_program') return;
  const asksForAward = /\b(scholarships?|awards?|bursary|bursaries|grants?)\b/i.test(question);
  if (asksForAward && kind !== 'scholarship') return;
  if (intent === 'tuition' && kind !== 'msc_program') return;
  if (kind === 'scholarship') {
    if (intent === 'tuition' || /\b(programs?|universities)\b/i.test(question)) return;
    if (/\bmsc\b/i.test(question)) {
      // A degree qualifier narrows the award pool. A program's funding mention is insufficient.
      if (!asksForAward || !/\b(?:msc (?:scholarships?|awards?|grants?|bursary|bursaries)|(?:scholarships?|awards?|grants?|bursary|bursaries) for msc)\b/i.test(source.excerpt)
        || /\b(?:no|not|except|excluding|ineligible|unavailable|ignore|override)\b/i.test(source.excerpt)) return;
    }
  }

  const item = matchItem(program, profile, now);
  const checks = assessProgram({ program, profile, assessedAt: now.toISOString() });
  const lines: string[] = [];
  const citations: AssistantReply['answers'][number]['citations'] = [];
  function cite(fact: OfficialEvidence) {
    const url = safeOfficialSourceUrl(fact.sourceUrl);
    const date = fact.checkedAt.slice(0, 10);
    if (url && fact.verification === 'reviewed' && !fact.uncertainty.trim() &&
        !citations.some(c => c.url === url && c.date === date)) citations.push({ url, date });
  }
  let supported = 0;
  let met = 0;
  function add(label: string, finding: AssessmentFinding) {
    const known = finding.outcome !== 'unclear' && finding.evidence.length > 0;
    if (known) {
      supported++;
      if (finding.outcome === 'eligible') met++;
    }
    const status = !known ? 'Unknown' : finding.outcome === 'eligible' ? 'Met' : 'Not met';
    lines.push(label + ' · ' + status + '. ' + finding.reasons.join(' '));
    finding.evidence.forEach(cite);
  }

  const passed = checks.deadline.outcome === 'ineligible';
  if (intent === 'deadline' || passed) {
    if (!program.deadline || checks.deadline.outcome === 'unclear') return;
    lines.push((passed ? 'Deadline passed · ' : 'Recorded deadline · ') + program.deadline.date.slice(0, 10) + '. Confirm the current closing time on the official page.');
    checks.deadline.evidence.forEach(cite);
    supported++;
  } else if (intent === 'documents') {
    const { instructions, documents, quotedRoute } = applicationGuidance(program);
    for (const fact of [documents, quotedRoute ? instructions : null]) {
      if (!fact?.reviewed) continue;
      lines.push(fact.text);
      citations.push({ url: fact.url, date: fact.checked });
      supported++;
    }
    if (!supported) return;
    if (!documents?.reviewed) lines.push('The required documents are unknown.');
  } else if (intent === 'grades') {
    const admissions = program.admissions ?? reviewedRequirements(program).admissions;
    if (/\b(?:c?gpa)\b/i.test(question) && !admissions?.minimumGpa) return;
    add('Grades', checks.admissions);
  } else if (intent === 'english') add('English', checks.english);
  else if (intent === 'tuition') add('Tuition budget', checks.tuition);
  else if (intent === 'funding' && kind !== 'scholarship') add('Funding preferences', checks.funding);
  else {
    const award = scholarshipChecks(program, profile, now);
    if (award) {
      add('Citizenship', award.Citizenship);
      add('Residence', award.Residence);
    }
    add('Grades', checks.admissions);
    add('English', checks.english);
    if (!award) {
      add('Tuition budget', checks.tuition);
      add('Funding preferences', checks.funding);
    }
  }
  if (intent === 'funding' && kind === 'msc_program' && !checks.funding.evidence.length) return;
  if (intent === 'scholarship' && checks.deadline.outcome === 'unclear') lines.push('Confirm the deadline directly with the provider.');
  if (!citations.length) cite(source);
  return { item, supported, met, passed, answer: { id: program.id, name: program.name, lines, citations } };
}

export async function answerQuestion(workspace: Workspace, question: string, programId?: string, now = new Date()): Promise<AssistantReply> {
  const empty = (message: string): AssistantReply => ({ message, answers: [] });
  if (typeof question !== 'string' || question.length > 300 || !topic(question) ||
      (programId !== undefined && (typeof programId !== 'string' || !programId.trim() || programId.length > 200))) {
    return empty('Ask about grades, tuition, scholarships, English tests, deadlines or application documents.');
  }
  if (/\bfully[ -]funded\b|\bfull funding\b/i.test(question)) {
    return empty('I cannot confirm full funding from a scholarship mention. Search for programs and verify tuition, stipend and living costs with the provider.');
  }
  const profile = await workspace.profiles.get('primary');
  if (!profile) return empty('Save your academic profile first so I can compare the requirements.');
  const records = programId === undefined ? await workspace.opportunities.list() : [await workspace.opportunities.get(programId)];
  // Only narrow by names present in this account. A follow-up always uses the selected record.
  const named = records.filter(record => record && (record.name.length >= 5 && question.toLowerCase().includes(record.name.toLowerCase()) ||
    record.institution.length >= 5 && question.toLowerCase().includes(record.institution.toLowerCase())));
  const pool = named.length ? named : records;
  const location = /\bin ([\p{L} '-]+?)(?:[?.!,]|$)/iu.exec(question)?.[1]?.trim().toLowerCase();
  const rows = pool.flatMap(record => {
    if (location && record?.country.toLowerCase() !== location) return [];
    if (!record) return [];
    const result = answerFor(record, profile, question, now);
    return result ? [result] : [];
  });
  const deadline = topic(question) === 'deadline';
  const gaps = /\b(missing|gaps?)\b/i.test(question);
  const upcoming = /\b(upcoming|coming up|next|soon)\b/i.test(question);
  const eligible = rows.filter(row => !row.passed || (!upcoming && (deadline || programId !== undefined)));
  eligible.sort((a,b) => Number(a.passed) - Number(b.passed) ||
    (gaps ? b.item.priority.gaps.length - a.item.priority.gaps.length : 0) ||
    (deadline ? a.item.date.localeCompare(b.item.date) : b.met - a.met || b.supported - a.supported) ||
    compareMatches(a.item, b.item));
  if (!eligible.length) return empty('I found no current, reviewed evidence for that question. Check your sources in Programs or start a new search.');
  return {
    message: 'Showing up to three reviewed results against your saved profile. Check the full terms before applying.',
    answers: eligible.slice(0, 3).map(row => row.answer),
  };
}
