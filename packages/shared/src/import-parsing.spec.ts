import {
  collapseSpaces,
  excelSerialToIsoDate,
  matchNigerianState,
  matchResidency,
  normaliseClassName,
  normaliseHeader,
  parseImportDate,
  titleCaseName,
} from './import-parsing.js';

describe('import parsing', () => {
  it('compares headers without case, spaces or punctuation', () => {
    expect(normaliseHeader("Parent's Phone Number")).toBe('parentsphonenumber');
    expect(normaliseHeader('  ADM  No. ')).toBe('admno');
    expect(normaliseHeader('Date of birth*')).toBe('dateofbirth');
  });

  it('compares class names without case or spaces', () => {
    expect(normaliseClassName('jss 1a')).toBe(normaliseClassName('JSS1 A'));
    expect(normaliseClassName(' Primary  3 ')).toBe('PRIMARY3');
  });

  it('collapses white space', () => {
    expect(collapseSpaces('  12,  Ayo\n Street  ')).toBe('12, Ayo Street');
  });

  it('title-cases names typed in one case and keeps mixed case', () => {
    expect(titleCaseName('ADEBAYO')).toBe('Adebayo');
    expect(titleCaseName('  chukwuemeka   obi ')).toBe('Chukwuemeka Obi');
    expect(titleCaseName("o'neil-smith")).toBe("O'Neil-Smith");
    expect(titleCaseName('McDonald')).toBe('McDonald');
    expect(titleCaseName("O'brien")).toBe("O'brien");
  });

  describe('dates', () => {
    it('reads Excel serials', () => {
      expect(excelSerialToIsoDate(40_983)).toBe('2012-03-15');
      expect(excelSerialToIsoDate(61)).toBe('1900-03-01');
      expect(excelSerialToIsoDate(60)).toBeNull();
      expect(excelSerialToIsoDate(0)).toBeNull();
      expect(excelSerialToIsoDate(10_000_000)).toBeNull();
      expect(parseImportDate(40_983)).toBe('2012-03-15');
      expect(parseImportDate('40983')).toBe('2012-03-15');
    });

    it('reads text day first', () => {
      expect(parseImportDate('14/03/2012')).toBe('2012-03-14');
      expect(parseImportDate('4/3/2012')).toBe('2012-03-04');
      expect(parseImportDate('04-03-2012')).toBe('2012-03-04');
      expect(parseImportDate('04.03.2012')).toBe('2012-03-04');
      expect(parseImportDate(' 2012-03-14 ')).toBe('2012-03-14');
    });

    it('reads Date values in UTC', () => {
      expect(parseImportDate(new Date(Date.UTC(2012, 2, 14)))).toBe('2012-03-14');
      expect(parseImportDate(new Date('invalid'))).toBeNull();
    });

    it('rejects impossible and unknown formats', () => {
      expect(parseImportDate('31/02/2012')).toBeNull();
      expect(parseImportDate('03/14/2012')).toBeNull();
      expect(parseImportDate('14 March 2012')).toBeNull();
      expect(parseImportDate('14/03/12')).toBeNull();
      expect(parseImportDate('')).toBeNull();
      expect(parseImportDate(null)).toBeNull();
    });
  });

  it('matches states loosely', () => {
    expect(matchNigerianState('lagos')).toBe('Lagos');
    expect(matchNigerianState('LAGOS STATE')).toBe('Lagos');
    expect(matchNigerianState('Akwa-Ibom')).toBe('Akwa Ibom');
    expect(matchNigerianState('cross river state')).toBe('Cross River');
    expect(matchNigerianState('Abuja')).toBe('FCT');
    expect(matchNigerianState('F.C.T.')).toBe('FCT');
    expect(matchNigerianState('Lagoss')).toBeNull();
    expect(matchNigerianState('')).toBeNull();
  });

  it('matches residency', () => {
    expect(matchResidency('Day')).toBe('DAY');
    expect(matchResidency('')).toBe('DAY');
    expect(matchResidency('BOARDER')).toBe('BOARDING');
    expect(matchResidency('Boarding')).toBe('BOARDING');
    expect(matchResidency('hostel')).toBeNull();
  });
});
