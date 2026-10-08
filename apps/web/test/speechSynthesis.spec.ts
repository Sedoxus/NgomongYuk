import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSpeechSynthesis } from '../src/features/voice/useSpeechSynthesis';

describe('useSpeechSynthesis', () => {
  let mockSpeechSynthesis: {
    speak: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
    getVoices: ReturnType<typeof vi.fn>;
    speaking: boolean;
  };

  beforeEach(() => {
    localStorage.clear();
    mockSpeechSynthesis = {
      speak: vi.fn(),
      cancel: vi.fn(),
      getVoices: vi.fn(() => [
        { lang: 'id-ID', name: 'Indonesian', default: true } as SpeechSynthesisVoice,
      ]),
      speaking: false,
    };
    Object.defineProperty(window, 'speechSynthesis', {
      value: mockSpeechSynthesis,
      configurable: true,
      writable: true,
    });
    // Stub SpeechSynthesisUtterance
    class MockUtterance {
      text: string;
      lang = '';
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: MockUtterance,
      configurable: true,
      writable: true,
    });
  });

  it('detects when speechSynthesis is supported', () => {
    const { result } = renderHook(() => useSpeechSynthesis());
    expect(result.current.isSupported).toBe(true);
    expect(result.current.isSpeaking).toBe(false);
  });

  it('handles unsupported browser environment gracefully', () => {
    // Delete speechSynthesis
    // @ts-expect-error test unsupported environment
    delete window.speechSynthesis;

    const { result } = renderHook(() => useSpeechSynthesis());
    expect(result.current.isSupported).toBe(false);

    // Speak should not throw
    act(() => {
      result.current.speak('Halo');
    });
    expect(result.current.isSpeaking).toBe(false);
  });

  it('speaks text with Indonesian voice', () => {
    const { result } = renderHook(() => useSpeechSynthesis());

    act(() => {
      result.current.speak('Pesanan Anda sudah masuk');
    });

    expect(mockSpeechSynthesis.cancel).toHaveBeenCalled();
    expect(mockSpeechSynthesis.speak).toHaveBeenCalled();
  });

  it('cancels old playback when new response arrives', () => {
    const { result } = renderHook(() => useSpeechSynthesis());

    act(() => {
      result.current.speak('Kalimat pertama');
    });
    expect(mockSpeechSynthesis.cancel).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.speak('Kalimat kedua');
    });
    expect(mockSpeechSynthesis.cancel).toHaveBeenCalledTimes(2);
  });

  it('barge-in: cancel stops ongoing speech', () => {
    const { result } = renderHook(() => useSpeechSynthesis());

    act(() => {
      result.current.speak('Sedang berbicara...');
    });

    act(() => {
      result.current.cancel();
    });

    expect(mockSpeechSynthesis.cancel).toHaveBeenCalled();
    expect(result.current.isSpeaking).toBe(false);
  });

  it('respects mute preference and persists to localStorage', () => {
    const { result } = renderHook(() => useSpeechSynthesis());

    expect(result.current.isMuted).toBe(false);

    act(() => {
      result.current.toggleMute();
    });

    expect(result.current.isMuted).toBe(true);
    expect(localStorage.getItem('ngomongyuk:tts:muted')).toBe('true');

    // Speaking while muted should do nothing
    act(() => {
      result.current.speak('Jangan dibicarakan');
    });
    expect(mockSpeechSynthesis.speak).not.toHaveBeenCalled();

    // Unmute
    act(() => {
      result.current.toggleMute();
    });
    expect(result.current.isMuted).toBe(false);
    expect(localStorage.getItem('ngomongyuk:tts:muted')).toBe('false');
  });

  it('handles utterance error event cleanly', () => {
    type MockInstance = { onstart: () => void; onerror: (e: unknown) => void };
    let utteranceInstance: MockInstance | undefined;
    // Intercept utterance creation
    const originalUtterance = window.SpeechSynthesisUtterance;
    window.SpeechSynthesisUtterance = class extends originalUtterance {
      constructor(text: string) {
        super(text);
        utteranceInstance = this as unknown as MockInstance;
      }
    };

    const { result } = renderHook(() => useSpeechSynthesis());

    act(() => {
      result.current.speak('Error test');
    });

    expect(utteranceInstance).toBeDefined();

    // Trigger onstart
    act(() => {
      utteranceInstance.onstart();
    });
    expect(result.current.isSpeaking).toBe(true);

    // Trigger onerror
    act(() => {
      utteranceInstance.onerror({ error: 'canceled' });
    });
    expect(result.current.isSpeaking).toBe(false);
  });
});
