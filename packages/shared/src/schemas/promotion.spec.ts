import { promotionDecisionInputSchema, savePromotionDecisionsRequestSchema } from './promotion.js';

const enrollmentId = '7d4f0c1e-2b3a-4c5d-8e9f-0a1b2c3d4e5f';
const nextClassId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const parse = (input: object) => promotionDecisionInputSchema.safeParse({ enrollmentId, ...input });

describe('promotionDecisionInputSchema', () => {
  it('needs a next class for PROMOTED', () => {
    expect(parse({ outcome: 'PROMOTED' }).success).toBe(false);
    expect(parse({ outcome: 'PROMOTED', nextClassId }).success).toBe(true);
  });

  it('lets REPEATED leave the next class out (the current class is used)', () => {
    const result = parse({ outcome: 'REPEATED' });
    expect(result.success && result.data.nextClassId).toBeNull();
    expect(parse({ outcome: 'REPEATED', nextClassId }).success).toBe(true);
  });

  it('refuses a next class for GRADUATED and WITHDRAWN', () => {
    for (const outcome of ['GRADUATED', 'WITHDRAWN']) {
      const refused = parse({ outcome, nextClassId });
      expect(refused.success).toBe(false);
      expect(refused.error?.issues[0]?.path).toEqual(['nextClassId']);
      expect(parse({ outcome }).success).toBe(true);
    }
  });

  it('refuses an unknown outcome', () => {
    expect(parse({ outcome: 'FAILED' }).success).toBe(false);
  });
});

describe('savePromotionDecisionsRequestSchema', () => {
  it('refuses the same student twice', () => {
    const row = { enrollmentId, outcome: 'GRADUATED' };
    expect(savePromotionDecisionsRequestSchema.safeParse({ decisions: [row, row] }).success).toBe(
      false,
    );
    expect(savePromotionDecisionsRequestSchema.safeParse({ decisions: [row] }).success).toBe(true);
  });
});
