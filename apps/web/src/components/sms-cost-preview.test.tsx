import { countSegments, toGsmSafe } from '@asafa/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SmsCostPreview } from './sms-cost-preview';

/** The value shown next to a label in the preview. */
const value = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe('SmsCostPreview', () => {
  it.each([
    [159, '159 of 160', '1'],
    [160, '160 of 160', '1'],
    [161, '161 of 306', '2'],
  ])('counts %i GSM characters like the API does', (length, characters, units) => {
    const text = 'a'.repeat(length);
    render(<SmsCostPreview text={text} />);
    expect(value('Characters')).toBe(characters);
    expect(value('SMS units per text')).toBe(units);
    expect(Number(units)).toBe(countSegments(text).segments);
  });

  it('counts GSM extension characters twice', () => {
    render(<SmsCostPreview text={'€'.repeat(80)} />);
    expect(value('Characters')).toBe('160 of 160');
    expect(value('SMS units per text')).toBe('1');
  });

  it('switches to Unicode for one emoji and says how to get back to 160', () => {
    const text = `Fees reminder 🙂${'a'.repeat(60)}`;
    render(<SmsCostPreview text={text} />);
    const expected = countSegments(toGsmSafe(text));
    expect(expected).toMatchObject({ encoding: 'UCS2', segments: 2 });
    expect(value('SMS units per text')).toBe('2');
    expect(value('Characters')).toBe(`${expected.characters} of 134`);
    expect(screen.getByText(/🙂 is not in the standard SMS alphabet/)).toBeInTheDocument();
  });

  it('says what was replaced to stay in the cheap alphabet', () => {
    render(<SmsCostPreview text={'PTA meeting – parents’ forum… “Friday”'} />);
    const chips = screen.getByRole('list', { name: /Characters replaced/ });
    expect(chips).toHaveTextContent('Curly quotes were replaced');
    expect(chips).toHaveTextContent('Long dashes were replaced with -');
    expect(chips).toHaveTextContent('… was replaced with three dots');
    // Curly quotes appear three times but are reported once.
    expect(screen.getAllByText('Curly quotes were replaced')).toHaveLength(1);
    expect(value('SMS units per text')).toBe('1');
  });

  it('multiplies units by recipients and suggests shortening over one unit', () => {
    render(<SmsCostPreview text={'a'.repeat(200)} recipients={312} />);
    expect(value('Parents')).toBe('312');
    expect(value('Estimated total')).toBe('about 624 units');
    expect(screen.getByText(/each text costs 2 units/)).toBeInTheDocument();
  });

  it('leaves out recipients and the total for a template', () => {
    render(<SmsCostPreview text="Hello" />);
    expect(screen.queryByText('Parents')).not.toBeInTheDocument();
    expect(screen.queryByText('Estimated total')).not.toBeInTheDocument();
  });
});
