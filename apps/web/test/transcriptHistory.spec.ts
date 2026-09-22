import { describe, expect, it } from 'vitest';
import * as voiceStream from '../src/features/voice/useAsrStream';

function append(history: readonly string[], text: string, limit = 4) {
  expect(voiceStream).toHaveProperty('appendFinalTranscript');
  const appendFinalTranscript = Reflect.get(voiceStream, 'appendFinalTranscript') as (
    current: readonly string[],
    next: string,
    maxItems?: number,
  ) => string[];

  return appendFinalTranscript(history, text, limit);
}

describe('appendFinalTranscript', () => {
  it('keeps only the newest utterances within the visible limit', () => {
    expect(append(['satu', 'dua', 'tiga', 'empat'], 'lima')).toEqual([
      'dua',
      'tiga',
      'empat',
      'lima',
    ]);
  });

  it('does not add an empty final transcript', () => {
    expect(append(['nasi goreng'], '   ')).toEqual(['nasi goreng']);
  });
});
