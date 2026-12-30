export const studyFormats = {
  research: 'Research or thesis',
  coursework: 'Coursework',
  mixed: 'Coursework and research',
  either: 'Open to any format',
};

export interface AcademicBackground {
  residenceCountry: string;
  researchExperience: string;
  publications: string;
  studyFormat: keyof typeof studyFormats | '';
}

export function parseAcademicBackground(input: Record<string, unknown>): AcademicBackground {
  function field(key: keyof AcademicBackground, limit: number) {
    const value = input[key] === undefined ? '' : input[key];
    if (typeof value !== 'string' || value.length > limit) throw new Error('Invalid academic field: ' + key);
    return value.trim();
  }
  const format = field('studyFormat', 20);
  if (format && !Object.hasOwn(studyFormats, format)) throw new Error('Invalid study format');
  return {
    residenceCountry: field('residenceCountry', 100),
    researchExperience: field('researchExperience', 2000),
    publications: field('publications', 2000),
    studyFormat: format as AcademicBackground['studyFormat'],
  };
}
