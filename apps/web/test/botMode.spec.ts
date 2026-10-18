import { describe, expect, it } from 'vitest';
import {
  deriveBotMode,
  describeBotMode,
  type BotModeInput,
} from '../src/features/assistant/botMode';

const base: BotModeInput = {
  intro: 'done',
  phase: 'collecting',
  isSessionLoading: false,
  hasError: false,
  asrState: 'idle',
  isCustomerSpeaking: false,
  isProcessing: false,
  isAssistantSpeaking: false,
  needsClarification: false,
};

describe('deriveBotMode', () => {
  it('plays the intro before anything else', () => {
    expect(deriveBotMode({ ...base, intro: 'enter', hasError: true })).toBe('enter');
    expect(deriveBotMode({ ...base, intro: 'hello' })).toBe('hello');
  });

  it('is idle when nothing is happening', () => {
    expect(deriveBotMode(base)).toBe('idle');
  });

  it('shows errors over every other state', () => {
    expect(
      deriveBotMode({ ...base, hasError: true, isAssistantSpeaking: true, asrState: 'listening' }),
    ).toBe('error');
  });

  it('speaks while assistant audio plays', () => {
    expect(deriveBotMode({ ...base, isAssistantSpeaking: true, isProcessing: true })).toBe(
      'speaking',
    );
  });

  it('prefers listening while the customer talks, even if a turn is processing', () => {
    expect(
      deriveBotMode({
        ...base,
        asrState: 'listening',
        isCustomerSpeaking: true,
        isProcessing: true,
      }),
    ).toBe('listening');
  });

  it('thinks while processing or preparing a session', () => {
    expect(deriveBotMode({ ...base, asrState: 'listening', isProcessing: true })).toBe('thinking');
    expect(deriveBotMode({ ...base, phase: null, isSessionLoading: true })).toBe('thinking');
  });

  it('celebrates a submitted order', () => {
    expect(deriveBotMode({ ...base, phase: 'submitted' })).toBe('happy');
  });

  it('looks confused when the assistant needs clarification', () => {
    expect(deriveBotMode({ ...base, asrState: 'listening', needsClarification: true })).toBe(
      'confused',
    );
  });

  it('listens whenever the microphone is active', () => {
    expect(deriveBotMode({ ...base, asrState: 'connecting' })).toBe('listening');
    expect(deriveBotMode({ ...base, asrState: 'listening' })).toBe('listening');
  });
});

describe('describeBotMode', () => {
  it('labels listening by whether the customer is talking', () => {
    const quiet = { isCustomerSpeaking: false, isSessionLoading: false };
    expect(describeBotMode('listening', quiet).label).toBe('Mendengarkan');
    expect(describeBotMode('listening', { ...quiet, isCustomerSpeaking: true }).label).toBe(
      'Suara terdeteksi',
    );
  });
});
