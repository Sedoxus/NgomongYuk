import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { VoiceCaptions } from '../src/features/voice/VoiceCaptions';

describe('VoiceCaptions', () => {
  it('displays partial inference latency beside the partial label', () => {
    render(
      <VoiceCaptions
        state="listening"
        partial="dua ayam crispy"
        finals={[]}
        latencyMs={405}
        isProcessing={false}
      />,
    );

    expect(screen.getByText('Ucapan sementara')).toBeInTheDocument();
    expect(screen.getByText(/405 ms/)).toBeInTheDocument();
  });

  it('displays final inference latency beside the final label', () => {
    render(
      <VoiceCaptions
        state="listening"
        partial=""
        finals={['dua ayam crispy']}
        latencyMs={1680}
        isProcessing={false}
      />,
    );

    expect(screen.getByText('Ucapan selesai')).toBeInTheDocument();
    expect(screen.getByText(/1680 ms/)).toBeInTheDocument();
  });

  it('omits the latency label when no measurement has arrived yet', () => {
    render(
      <VoiceCaptions
        state="listening"
        partial=""
        finals={['dua ayam crispy']}
        latencyMs={null}
        isProcessing={false}
      />,
    );

    expect(screen.getByText('Ucapan selesai')).toBeInTheDocument();
    expect(screen.queryByText(/ms/)).not.toBeInTheDocument();
  });
});
