import { estimateRemaining } from './analysisClient';

describe('estimateRemaining', () => {
  it('extrapolates from the average speed', () => {
    expect(estimateRemaining(0.25, 10_000)).toBeCloseTo(30);
    expect(estimateRemaining(0.5, 60_000)).toBeCloseTo(60);
  });

  it('waits for enough progress before guessing', () => {
    expect(estimateRemaining(0.01, 5_000)).toBeNull();
    expect(estimateRemaining(0.5, 500)).toBeNull();
    expect(estimateRemaining(1, 5_000)).toBeNull();
  });
});
