import { describe, expect, it } from 'vitest';
import { challengeText } from '../src/report/share';

describe('challengeText', () => {
  it('quotes the leak without its full stop and invites the friend', () => {
    expect(challengeText('You lose to your clock.')).toBe('My biggest chess leak: “You lose to your clock”. Find yours, free, from your own games:');
  });
});
