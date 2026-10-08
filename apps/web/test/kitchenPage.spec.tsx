import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { KitchenOrder } from '@ngomongyuk/contracts';
import { KitchenPage } from '../src/pages/KitchenPage';
import { kitchenRepository } from '../src/features/kitchen';

vi.mock('../src/features/kitchen', () => ({
  kitchenRepository: {
    list: vi.fn(),
    updateStatus: vi.fn(),
    subscribe: vi.fn(() => vi.fn()),
  },
  isMockDataSource: false,
}));

const mockOrder: KitchenOrder = {
  id: 'order-1',
  sessionId: 'sess-1',
  orderNumber: 'K101',
  status: 'submitted',
  version: 1,
  totalAmountRupiah: 35000,
  createdAt: new Date().toISOString(),
  confirmedAt: new Date().toISOString(),
  needsReview: false,
  items: [
    {
      id: 'item-1',
      menuItemId: 'm-1',
      displayNumber: 5,
      itemNameSnapshot: 'Paket Ayam Gurih',
      priceRupiahSnapshot: 35000,
      quantity: 2,
      modifierNotes: 'saus extra',
    },
  ],
};

describe('KitchenPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders kitchen header and empty slots when no orders are available', async () => {
    vi.mocked(kitchenRepository.list).mockResolvedValue([]);

    render(<KitchenPage />);

    expect(screen.getByText('DAPUR')).toBeInTheDocument();
    await waitFor(() => {
      expect(kitchenRepository.list).toHaveBeenCalled();
    });
  });

  it('renders order details including number, items, notes, status, and action label', async () => {
    vi.mocked(kitchenRepository.list).mockResolvedValue([mockOrder]);

    render(<KitchenPage />);

    await waitFor(() => {
      expect(screen.getByText('K101')).toBeInTheDocument();
    });

    expect(screen.getByText(/Paket Ayam Gurih/)).toBeInTheDocument();
    expect(screen.getByText(/2×/)).toBeInTheDocument();
    expect(screen.getByText('saus extra')).toBeInTheDocument();
    expect(screen.getByText('Pesanan Masuk')).toBeInTheDocument();
    expect(screen.getByText('Mulai Masak')).toBeInTheDocument();
  });

  it('triggers status update when clicking order tile', async () => {
    const user = userEvent.setup();
    vi.mocked(kitchenRepository.list).mockResolvedValue([mockOrder]);
    vi.mocked(kitchenRepository.updateStatus).mockResolvedValue({
      ...mockOrder,
      status: 'preparing',
      version: 2,
    });

    render(<KitchenPage />);

    await waitFor(() => {
      expect(screen.getByText('K101')).toBeInTheDocument();
    });

    const tile = screen.getByRole('button', { name: /K101/i });
    await user.click(tile);

    expect(kitchenRepository.updateStatus).toHaveBeenCalledWith('order-1', 'preparing', 1);
  });

  it('displays error banner when fetching or updating fails', async () => {
    vi.mocked(kitchenRepository.list).mockRejectedValue(new Error('Gagal memuat order dapur (500)'));

    render(<KitchenPage />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Gagal memuat order dapur (500)');
    });
  });
});
