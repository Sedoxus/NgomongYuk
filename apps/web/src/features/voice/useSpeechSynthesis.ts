import { useCallback, useRef, useState } from 'react';

const MUTE_STORAGE_KEY = 'ngomongyuk:tts:muted';

export type UseSpeechSynthesisOptions = {
  lang?: string;
  defaultMuted?: boolean;
};

export function useSpeechSynthesis({
  lang = 'id-ID',
  defaultMuted = false,
}: UseSpeechSynthesisOptions = {}) {
  const isSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(() => {
    try {
      const stored = localStorage.getItem(MUTE_STORAGE_KEY);
      return stored !== null ? stored === 'true' : defaultMuted;
    } catch {
      return defaultMuted;
    }
  });

  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const cancel = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      utteranceRef.current = null;
    } catch {
      // ignore
    }
  }, []);

  const setMuted = useCallback(
    (muted: boolean) => {
      setIsMuted(muted);
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, String(muted));
      } catch {
        // ignore storage error
      }
      if (muted) {
        cancel();
      }
    },
    [cancel],
  );

  const toggleMute = useCallback(() => {
    setMuted(!isMuted);
  }, [isMuted, setMuted]);

  const speak = useCallback(
    (text: string) => {
      if (!text || isMuted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }

      // Selalu batalkan ucapan lama jika ada (Step 1: new response replacing old playback)
      cancel();

      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang;

        // Pilih voice Bahasa Indonesia bila tersedia di browser
        const voices = window.speechSynthesis.getVoices();
        const indonesianVoice = voices.find(
          (v) =>
            v.lang === lang ||
            v.lang.startsWith('id') ||
            v.lang.replace('_', '-').startsWith('id'),
        );
        if (indonesianVoice) {
          utterance.voice = indonesianVoice;
        }

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => {
          setIsSpeaking(false);
          utteranceRef.current = null;
        };
        utterance.onerror = () => {
          setIsSpeaking(false);
          utteranceRef.current = null;
        };

        utteranceRef.current = utterance;
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
        utteranceRef.current = null;
      }
    },
    [cancel, isMuted, lang],
  );

  return {
    isSupported,
    isSpeaking,
    isMuted,
    setMuted,
    toggleMute,
    speak,
    cancel,
  };
}
