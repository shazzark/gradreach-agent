export const source = {
  sourceUrl: 'https://example.edu/msc', fetchedAt: '2026-01-01T00:00:00.000Z',
  text: 'Example University in Canada offers MSc Hydrology. Minimum GPA 3.1. Tuition CAD 2000 per year. Deadline 2028-01-31. Professor River Example in Earth Science supervises MSc Hydrology. Water Award for MSc Hydrology from Example University.',
};
export const draft = {
  programs: [{
    id: 'p', university: 'Example University', programName: 'MSc Hydrology', country: 'Canada', degreeType: 'MSc',
    tuitionFees: { amount: 2000, currency: 'CAD', perYear: true }, applicationFees: null, minimumGpa: 3.1,
    acceptedDegreeClassifications: [], englishRequirements: [], scholarshipIds: ['s'], applicationDeadline: '2028-01-31',
    intake: [], requiredDocuments: [], applicationPortalUrl: null, researchAreas: [], fundingAvailable: null, howToApply: null,
  }],
  professors: [{
    id: 'a', name: 'River Example', title: 'Professor', institution: 'Example University', department: 'Earth Science',
    email: null, profileUrl: null, researchAreas: [], acceptingStudents: null, publications: [], programIds: ['p'],
  }],
  scholarships: [{
    id: 's', title: 'Water Award', provider: 'Example University', deadline: null, amount: null, eligibility: [],
    fields: [], countries: [], degreeLevels: [], programIds: ['p'],
  }],
};
