import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LandingPage } from '../src/pages/LandingPage';

function renderLanding() {
  return render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );
}

describe('LandingPage', () => {
  it('states the offer and sends every demo button to the ordering screen', () => {
    renderLanding();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Ngomong aja. Kami catat.' }),
    ).toBeInTheDocument();
    const demoLinks = screen.getAllByRole('link', { name: 'Coba demo' });
    expect(demoLinks).toHaveLength(3);
    for (const link of demoLinks) {
      expect(link).toHaveAttribute('href', '/order');
    }
    expect(screen.getByRole('link', { name: 'Buka layar dapur' })).toHaveAttribute(
      'href',
      '/kitchen',
    );
  });

  it('lets visitors pause and resume the animation', async () => {
    const user = userEvent.setup();
    renderLanding();

    await user.click(screen.getByRole('button', { name: 'Jeda' }));
    expect(screen.getByRole('button', { name: 'Putar' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Putar' }));
    expect(screen.getByRole('button', { name: 'Jeda' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('answers the questions owners ask, with the first one open', () => {
    renderLanding();

    const first = screen.getByText('Menu yang dikenali datang dari mana?').closest('details');
    expect(first).toHaveAttribute('open');
    expect(screen.getByText('Bagaimana kalau pelanggan batal?')).toBeInTheDocument();
  });
});
