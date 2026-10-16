import { describe, expect, it } from 'vitest';
import {
  ORDER_POST_SCRIPT,
  ORDER_POST_START,
  nextOrderPostState,
  wordsOf,
  type OrderPostDemoState,
} from '../src/features/landing/useOrderPostDemo';

describe('nextOrderPostState', () => {
  it('reveals each spoken word, then thinks, then replies', () => {
    let state: OrderPostDemoState = nextOrderPostState(ORDER_POST_START).next;
    expect(state).toEqual({ step: 0, phase: 'listen', words: 0 });

    for (let word = 1; word <= wordsOf(0).length; word += 1) {
      state = nextOrderPostState(state).next;
      expect(state.words).toBe(word);
    }
    state = nextOrderPostState(state).next;
    expect(state.phase).toBe('think');
    state = nextOrderPostState(state).next;
    expect(state.phase).toBe('reply');
  });

  it('moves to the next line after a reply and loops after the last one', () => {
    expect(nextOrderPostState({ step: 0, phase: 'reply', words: 0 }).next).toEqual({
      step: 1,
      phase: 'listen',
      words: 0,
    });

    const lastStep = ORDER_POST_SCRIPT.length - 1;
    expect(nextOrderPostState({ step: lastStep, phase: 'reply', words: 0 }).next).toEqual(
      ORDER_POST_START,
    );
  });
});
