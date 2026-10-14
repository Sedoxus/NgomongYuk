import type { AssistantPhase } from '@ngomongyuk/contracts';
import type { StreamState } from '../voice/useAsrStream';

/** Intro saat halaman dibuka: bot meluncur masuk, menyapa, lalu siap. */
export type BotIntroStage = 'enter' | 'hello' | 'done';

export type BotMode =
  | 'enter'
  | 'hello'
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'confused'
  | 'error'
  | 'happy';

export type BotModeInput = {
  intro: BotIntroStage;
  phase: AssistantPhase | null;
  isSessionLoading: boolean;
  /** Error sesi, mikrofon, atau asisten. */
  hasError: boolean;
  asrState: StreamState;
  isCustomerSpeaking: boolean;
  /** ASR atau asisten sedang memproses ucapan. */
  isProcessing: boolean;
  isAssistantSpeaking: boolean;
  needsClarification: boolean;
};

/**
 * Satu status bot dari data sesi, mikrofon, dan asisten.
 * Urutan pengecekan adalah prioritasnya: suara pelanggan selalu menang atas
 * "berpikir", supaya pelanggan tahu ucapannya sedang didengar.
 */
export function deriveBotMode(input: BotModeInput): BotMode {
  if (input.intro !== 'done') return input.intro;
  if (input.hasError) return 'error';
  if (input.isAssistantSpeaking) return 'speaking';

  const isMicActive = input.asrState === 'connecting' || input.asrState === 'listening';
  if (isMicActive && input.isCustomerSpeaking) return 'listening';
  if (input.isProcessing || input.isSessionLoading) return 'thinking';
  if (input.phase === 'submitted') return 'happy';
  if (input.needsClarification) return 'confused';
  if (isMicActive) return 'listening';
  return 'idle';
}

export type BotStatusTone = 'warm' | 'blue' | 'amber' | 'red' | 'green' | 'grey';

export type BotStatus = {
  label: string;
  tone: BotStatusTone;
  pulse: boolean;
};

/** Label singkat di chip panggung, mengikuti status bot. */
export function describeBotMode(
  mode: BotMode,
  input: Pick<BotModeInput, 'isCustomerSpeaking' | 'isSessionLoading'>,
): BotStatus {
  switch (mode) {
    case 'enter':
    case 'hello':
      return { label: 'Asisten menyapa', tone: 'warm', pulse: true };
    case 'error':
      return { label: 'Ada kendala', tone: 'red', pulse: false };
    case 'speaking':
      return { label: 'Asisten berbicara', tone: 'red', pulse: true };
    case 'thinking':
      return {
        label: input.isSessionLoading ? 'Menyiapkan sesi' : 'Sedang memproses',
        tone: 'amber',
        pulse: true,
      };
    case 'happy':
      return { label: 'Pesanan terkirim', tone: 'green', pulse: false };
    case 'confused':
      return { label: 'Butuh penjelasan', tone: 'amber', pulse: false };
    case 'listening':
      return {
        label: input.isCustomerSpeaking ? 'Suara terdeteksi' : 'Mendengarkan',
        tone: 'blue',
        pulse: true,
      };
    case 'idle':
      return { label: 'Siap membantu', tone: 'grey', pulse: false };
  }
}
