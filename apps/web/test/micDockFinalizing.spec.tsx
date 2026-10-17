import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MicDock } from '../src/features/voice/MicDock';

function renderDock(overrides: Partial<Parameters<typeof MicDock>[0]> = {}) {
  const onToggle = vi.fn();
  render(
    <MicDock
      state="finalizing"
      isSpeaking={false}
      isProcessing
      isAssistantSpeaking={false}
      error={null}
      disabled
      isTerminal={false}
      onToggle={onToggle}
      {...overrides}
    />,
  );
  return { onToggle };
}

describe('MicDock while finalizing', () => {
  it('tells the customer the last utterance is still being processed', () => {
    renderDock();

    expect(screen.getByText('Memproses ucapan terakhir...')).toBeInTheDocument();
    expect(
      screen.getByText('Mikrofon sudah mati. Tunggu sebentar sebelum menyalakannya lagi.'),
    ).toBeInTheDocument();
  });

  it('keeps the mic button locked until the flush is finished', () => {
    renderDock();

    expect(screen.getByRole('button', { name: 'Mulai mendengarkan' })).toBeDisabled();
  });
});
