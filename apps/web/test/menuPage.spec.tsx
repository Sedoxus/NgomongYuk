import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MenuListResponse } from '@ngomongyuk/contracts';
import { MenuPage } from '../src/pages/MenuPage';

const menu: MenuListResponse = {
  categories: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Makanan',
      sortOrder: 1,
      isActive: true,
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Minuman',
      sortOrder: 2,
      isActive: true,
    },
  ],
  items: [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      categoryId: '11111111-1111-4111-8111-111111111111',
      displayNumber: 21,
      name: 'Roti Baru',
      description: 'Roti panggang hangat',
      priceRupiah: 19_500,
      aliases: [],
      tags: ['gurih'],
      isSpecial: true,
      isAvailable: true,
      imageUrl: null,
    },
    {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      categoryId: '22222222-2222-4222-8222-222222222222',
      displayNumber: 22,
      name: 'Es Teh Manis',
      description: null,
      priceRupiah: 6_000,
      aliases: [],
      tags: ['manis'],
      isSpecial: false,
      isAvailable: false,
      imageUrl: null,
    },
  ],
};

function response(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

describe('MenuPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a loading state while the menu request is pending', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => new Promise<Response>(() => {}));

    render(<MenuPage />);

    expect(screen.getByText('Memuat menu...')).toBeInTheDocument();
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith('/api/menu', expect.anything()));
  });

  it('groups API items and shows their number, price, tags, special status, and availability', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(response(menu));

    render(<MenuPage />);

    expect(await screen.findByRole('heading', { name: 'Roti Baru' })).toBeInTheDocument();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Makanan', 'Minuman']);
    expect(screen.getByText('No. 21')).toBeInTheDocument();
    expect(screen.getByText('Rp19.500')).toBeInTheDocument();
    expect(screen.getByText('Roti panggang hangat')).toBeInTheDocument();
    expect(screen.getByText('gurih')).toBeInTheDocument();
    expect(screen.getByText('Spesial')).toBeInTheDocument();
    expect(screen.getByText('Tidak tersedia')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Es Teh Manis' }).closest('article')).toHaveClass(
      'opacity-60',
    );
  });

  it('shows an empty state when the API has no menu items', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(response({ categories: [], items: [] }));

    render(<MenuPage />);

    expect(await screen.findByText('Menu belum tersedia.')).toBeInTheDocument();
  });

  it('shows an error and retries the request when asked', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
        json: async () => ({ message: 'Katalog sedang bermasalah' }),
      } as Response)
      .mockResolvedValueOnce(response(menu));

    render(<MenuPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Katalog sedang bermasalah');
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByRole('heading', { name: 'Roti Baru' })).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
