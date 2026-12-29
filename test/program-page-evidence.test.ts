import test from 'node:test';
import assert from 'node:assert/strict';
import { linkedMscProgramEvidence } from '../src/application/program-page-evidence.ts';
import type { ProfessorCandidate } from '../src/domain/outreach-queue.ts';

const candidate: ProfessorCandidate = {
  id: 'lead-1', name: 'Dr Example', professorName: 'Dr Example', institution: '', country: '',
  searchRegion: 'Example', status: 'needs-evidence', approvedForSending: false, priority: 0,
  evidenceStatus: 'unverified-host',
  discoveryEvidence: [{
    kind: 'program', sourceUrl: 'https://university.example/msc', retrievedAt: '2026-10-20T00:00:00Z',
    region: 'Example', query: '', verification: 'unverified',
    excerpt: 'MSc Computer Science. How to apply: complete the online application.',
  }],
};

test('linked MSc pages surface exact fetched evidence without asserting admission or review', () => {
  const [page] = linkedMscProgramEvidence([candidate]);
  assert.equal(page?.professorName, 'Dr Example');
  assert.equal(page?.checkedAt, '2026-10-20T00:00:00Z');
  assert.equal(page?.unverifiedHost, true);
  assert.equal(page?.verification, 'unverified');
  assert.equal(page?.mentionsApplicationInstructions, true);
  assert.equal(page?.excerpt, candidate.discoveryEvidence?.[0]?.excerpt);
  assert.equal(candidate.approvedForSending, false);
});

test('ignores non-MSc, untrusted URLs, invalid dates, and unrelated evidence kinds', () => {
  const item = candidate.discoveryEvidence![0]!;
  for (const alteration of [
    { excerpt: 'Undergraduate courses and how to apply' },
    { sourceUrl: 'http://university.example/msc' },
    { sourceUrl: 'https://user:pass@university.example/msc' },
    { retrievedAt: 'invalid' },
    { kind: 'search-result' as const },
  ]) {
    assert.deepEqual(linkedMscProgramEvidence([{ ...candidate, discoveryEvidence: [{ ...item, ...alteration }] }]), []);
  }
  const [page] = linkedMscProgramEvidence([{ ...candidate, discoveryEvidence: [{ ...item, excerpt: 'MSc Computer Science. Fees are unknown.' }] }]);
  assert.equal(page?.mentionsApplicationInstructions, false);
});
