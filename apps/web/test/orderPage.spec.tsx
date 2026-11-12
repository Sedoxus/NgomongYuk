import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AssistantPhase,
  AssistantTurnRequest,
  AssistantTurnResponse,
  MenuListResponse,
  OrderSummary,
} from '@ngomongyuk/contracts';
import { OrderPage } from '../src/pages/OrderPage';
import { VOICE_SESSION_STORAGE_KEY } from '../src/features/session/useVoiceSession';

type FinalEvent = {
  type: 'final';
  text: string;
  committed: string;
  pending: string;
  latency_ms: number;
  turn_id: string;
  connectionId: string;
};

const asrMock = vi.hoisted(() => ({
  onFinal: null as ((event: FinalEvent) => void) | null,
  setFinals: null as ((updater: string[] | ((current: string[]) => string[])) => void) | null,
  snapshot: {
    state: 'idle' as 'idle' | 'connecting' | 'listening' | 'error',
    partial: '',
    finals: [] as string[],
    latencyMs: null as number | null,
    isSpeaking: false,
    isProcessing: false,
    error: null as string | null,
  },
  start: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
}));

vi.mock('../src/features/voice/useAsrStream', async () => {
  const { useState } = await vi.importActual<typeof import('react')>('react');
  return {
    useAsrStream: ({ onFinal }: { onFinal?: (event: FinalEvent) => void }) => {
      asrMock.onFinal = onFinal ?? null;
      const [finals, setFinals] = useState<string[]>(asrMock.snapshot.finals);
      asrMock.setFinals = setFinals;
      return {
        ...asrMock.snapshot,
        finals,
        start: asrMock.start,
        stop: asrMock.stop,
      };
    },
  };
});

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const NEW_SESSION_ID = '22222222-2222-4222-8222-222222222222';
const CATEGORY_ID = '33333333-3333-4333-8333-333333333333';
const ITEM_ID = '44444444-4444-4444-8444-444444444444';
const ORDER_ID = '55555555-5555-4555-8555-555555555555';
const ORDER_ITEM_ID = '66666666-6666-4666-8666-666666666666';

const menu: MenuListResponse = {
  categories: [{ id: CATEGORY_ID, name: 'Makanan', sortOrder: 1, isActive: true }],
  items: [
    {
      id: ITEM_ID,
      categoryId: CATEGORY_ID,
      displayNumber: 7,
      name: 'Ayam Krispi',
      description: 'Ayam renyah',
      priceRupiah: 19_500,
      aliases: [],
      tags: ['pedas'],
      isSpecial: false,
      isAvailable: true,
      imageUrl: null,
    },
  ],
};

const draftOrder: OrderSummary = {
  id: ORDER_ID,
  sessionId: SESSION_ID,
  orderNumber: null,
  status: 'draft',
  totalAmountRupiah: 39_000,
  version: 2,
  confirmedVia: null,
  items: [
    {
      id: ORDER_ITEM_ID,
      menuItemId: ITEM_ID,
      itemNameSnapshot: 'Ayam Krispi',
      unitPriceRupiah: 19_500,
      quantity: 2,
      modifierNotes: 'tanpa sambal',
      lineTotalRupiah: 39_000,
    },
  ],
};

const apiSnapshotOrder: OrderSummary = {
  ...draftOrder,
  totalAmountRupiah: 34_000,
  items: [
    {
      ...draftOrder.items[0],
      itemNameSnapshot: 'Ayam Krispi (harga tersimpan)',
      unitPriceRupiah: 17_000,
      lineTotalRupiah: 34_000,
    },
  ],
};

function makeTurnResponse(
  phase: AssistantPhase,
  responseText: string,
  order: OrderSummary | null,
): AssistantTurnResponse {
  return {
    turnId: 'asr-turn-7',
    prediction: {
      text: 'dua ayam krispi',
      normalized: 'dua ayam krispi',
      tokens: ['dua', 'ayam', 'krispi'],
      intent: 'add_order',
      confidence: 0.97,
      slots: [],
      tags: ['O', 'B-quantity', 'B-menu'],
      needs_review: false,
      engine: 'rules',
    },
    executedTool: 'add_items',
    phase,
    responseText,
    order,
    needsClarification: false,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Service Unavailable',
    json: async () => body,
  } as Response;
}

function installApi(
  options: {
    turnResponse?: AssistantTurnResponse;
    turnHandler?: (request: AssistantTurnRequest) => Promise<AssistantTurnResponse>;
    newSessionId?: string;
    failSession?: boolean;
  } = {},
) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === '/api/menu') return jsonResponse(menu);
    if (url === '/api/sessions') {
      if (options.failSession) return jsonResponse({ message: 'API sesi tidak tersedia' }, 503);
      return jsonResponse(
        { sessionId: options.newSessionId ?? NEW_SESSION_ID, phase: 'collecting' },
        201,
      );
    }
    if (url === '/api/assistant/turns') {
      const request = JSON.parse(String(init?.body)) as AssistantTurnRequest;
      if (options.turnHandler) {
        const result = await options.turnHandler(request);
        return jsonResponse({ ...result, turnId: request.turnId });
      }
      const result =
        options.turnResponse ?? makeTurnResponse('collecting', 'Pesanan diperbarui.', null);
      return jsonResponse({ ...result, turnId: request.turnId });
    }
    return jsonResponse({ message: 'Endpoint test tidak dikenali' }, 404);
  });
}

function finalEvent(text: string, turnId: string): FinalEvent {
  return {
    type: 'final',
    text,
    committed: text,
    pending: '',
    latency_ms: 120,
    turn_id: turnId,
    connectionId: 'asr-connection-1',
  };
}

function triggerFinal(text = 'dua ayam krispi', turnId = 'asr-turn-7') {
  act(() => {
    asrMock.setFinals?.((current) => [...current, text].slice(-4));
    asrMock.onFinal?.(finalEvent(text, turnId));
  });
}

describe('OrderPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    sessionStorage.clear();
    sessionStorage.setItem(
      VOICE_SESSION_STORAGE_KEY,
      JSON.stringify({ sessionId: SESSION_ID, phase: 'collecting' }),
    );
    asrMock.onFinal = null;
    Object.assign(asrMock.snapshot, {
      state: 'idle',
      partial: '',
      finals: [],
      isSpeaking: false,
      isProcessing: false,
      error: null,
    });
    asrMock.start.mockReset();
    asrMock.stop.mockReset();
  });

  it('greets the customer with an empty receipt and no menu catalog', async () => {
    const fetchSpy = installApi();

    render(<OrderPage />);

    expect(await screen.findByText('Pesanan sedang dikumpulkan')).toBeInTheDocument();
    expect(screen.getByText('Halo! Mau pesan apa?')).toBeInTheDocument();
    expect(
      screen.getByText('Belum ada pesanan. Sebutkan pesanan Anda lewat suara.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ayam Krispi' })).not.toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([input]) => String(input) === '/api/menu')).toBe(false);
  });

  it.each([
    ['connecting', { state: 'connecting' as const }, 'Meminta izin mikrofon...'],
    ['listening', { state: 'listening' as const }, 'Mendengarkan pesanan Anda'],
    ['processing', { state: 'listening' as const, isProcessing: true }, 'Memproses ucapan...'],
    [
      'permission error',
      { state: 'error' as const, error: 'Izin mikrofon ditolak.' },
      'Izin mikrofon ditolak.',
    ],
  ])('shows microphone %s state', async (_name, state, expectedStatus) => {
    installApi();
    Object.assign(asrMock.snapshot, state);

    render(<OrderPage />);

    expect(await screen.findByText(expectedStatus)).toBeInTheDocument();
  });

  it('shows partial and final transcript as different entries', async () => {
    installApi();
    Object.assign(asrMock.snapshot, {
      state: 'listening',
      partial: 'satu cola',
      finals: ['dua ayam'],
    });

    render(<OrderPage />);

    expect(await screen.findByText('dua ayam')).toBeInTheDocument();
    expect(screen.getByText('satu cola')).toBeInTheDocument();
    expect(screen.getByText('Ucapan sementara')).toBeInTheDocument();
    expect(screen.getByText('Ucapan selesai')).toBeInTheDocument();
  });

  it('sends one assistant turn when a final transcript arrives', async () => {
    const fetchSpy = installApi({
      turnResponse: makeTurnResponse('collecting', 'Dua Ayam Krispi ditambahkan.', draftOrder),
    });

    render(<OrderPage />);
    triggerFinal();

    expect(await screen.findByText('Dua Ayam Krispi ditambahkan.')).toBeInTheDocument();
    const turnCalls = fetchSpy.mock.calls.filter(
      ([input]) => String(input) === '/api/assistant/turns',
    );
    expect(turnCalls).toHaveLength(1);
    expect(JSON.parse(String(turnCalls[0][1]?.body))).toMatchObject({
      sessionId: SESSION_ID,
      turnId: 'asr-turn-7',
      text: 'dua ayam krispi',
    });
  });

  it('renders snapshot item details and totals from the API draft', async () => {
    installApi({
      turnResponse: makeTurnResponse('collecting', 'Pesanan diperbarui.', apiSnapshotOrder),
    });

    render(<OrderPage />);
    triggerFinal();

    expect(await screen.findByText('Ayam Krispi (harga tersimpan)')).toBeInTheDocument();
    expect(screen.getByText('2×')).toBeInTheDocument();
    expect(screen.getByText('tanpa sambal')).toBeInTheDocument();
    expect(screen.getAllByText('Rp34.000')).toHaveLength(2);
    expect(screen.getByText('Total')).toBeInTheDocument();
    expect(screen.getByText('Baru')).toBeInTheDocument();
  });

  it('keeps the API draft visible when a later assistant turn asks for clarification', async () => {
    installApi({
      turnHandler: async (request) =>
        request.turnId === 'add-turn'
          ? makeTurnResponse('collecting', 'Pesanan diperbarui.', apiSnapshotOrder)
          : {
              ...makeTurnResponse('collecting', 'Tambahan pesanan yang mana?', apiSnapshotOrder),
              needsClarification: true,
              executedTool: null,
            },
    });

    render(<OrderPage />);
    triggerFinal('dua ayam', 'add-turn');

    expect(await screen.findByText('Ayam Krispi (harga tersimpan)')).toBeInTheDocument();
    triggerFinal('tambah satu lagi', 'clarification-turn');

    expect(await screen.findByText('Tambahan pesanan yang mana?')).toBeInTheDocument();
    expect(screen.getByText('Mohon perjelas pesanan Anda.')).toBeInTheDocument();
    expect(screen.getByText('Ayam Krispi (harga tersimpan)')).toBeInTheDocument();
    expect(screen.getByText('2×')).toBeInTheDocument();
    expect(screen.getAllByText('Rp34.000')).toHaveLength(2);
    // Order tidak berubah, jadi tidak ada item yang ditandai baru.
    expect(screen.queryByText('Baru')).not.toBeInTheDocument();
  });

  it('shows the spoken confirmation instruction and no confirmation button', async () => {
    installApi({
      turnResponse: makeTurnResponse(
        'awaiting_confirmation',
        'Silakan periksa ringkasan pesanan Anda.',
        { ...draftOrder, status: 'awaiting_confirmation' },
      ),
    });

    render(<OrderPage />);
    triggerFinal();

    expect(
      await screen.findByText('Katakan “iya, kirim” untuk mengonfirmasi pesanan.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /konfirmasi/i })).not.toBeInTheDocument();
  });

  it('shows the submitted order number and starts a fresh session for a new order', async () => {
    installApi({
      turnResponse: makeTurnResponse('submitted', 'Pesanan berhasil dikirim.', {
        ...draftOrder,
        orderNumber: '2026-10-07-0001',
        status: 'submitted',
      }),
    });

    render(<OrderPage />);
    triggerFinal();

    expect(await screen.findByText('2026-10-07-0001')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mulai Pesanan Baru' }));

    await waitFor(() => {
      expect(sessionStorage.getItem(VOICE_SESSION_STORAGE_KEY)).toContain(NEW_SESSION_ID);
    });
    expect(screen.queryByText('2026-10-07-0001')).not.toBeInTheDocument();
    expect(
      screen.getByText('Belum ada pesanan. Sebutkan pesanan Anda lewat suara.'),
    ).toBeInTheDocument();
  });

  it('clears the previous customer transcript when starting a new order', async () => {
    installApi({
      turnResponse: makeTurnResponse('submitted', 'Pesanan berhasil dikirim.', {
        ...draftOrder,
        orderNumber: '2026-10-07-0001',
        status: 'submitted',
      }),
    });
    const user = userEvent.setup();

    render(<OrderPage />);
    triggerFinal('ucapan pelanggan sebelumnya', 'submitted-turn');

    expect(await screen.findByText('2026-10-07-0001')).toBeInTheDocument();
    expect(screen.getByText('ucapan pelanggan sebelumnya')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mulai Pesanan Baru' }));
    await waitFor(() => {
      expect(sessionStorage.getItem(VOICE_SESSION_STORAGE_KEY)).toContain(NEW_SESSION_ID);
    });

    expect(screen.queryByText('ucapan pelanggan sebelumnya')).not.toBeInTheDocument();
  });

  it('isolates assistant queue and errors when a new session starts', async () => {
    let rejectQueuedTurn: ((error: Error) => void) | undefined;
    const fetchSpy = installApi({
      turnHandler: async (request) => {
        if (request.turnId === 'queued-turn') {
          return new Promise<AssistantTurnResponse>((_resolve, reject) => {
            rejectQueuedTurn = reject;
          });
        }
        if (request.turnId === 'fresh-turn') {
          return makeTurnResponse('collecting', 'Sesi baru siap menerima pesanan.', null);
        }
        return makeTurnResponse('submitted', 'Pesanan berhasil dikirim.', {
          ...draftOrder,
          orderNumber: '2026-10-07-0001',
          status: 'submitted',
        });
      },
    });
    const user = userEvent.setup();

    render(<OrderPage />);
    act(() => {
      asrMock.setFinals?.(['iya, kirim', 'tambah cola']);
      asrMock.onFinal?.(finalEvent('iya, kirim', 'confirm-turn'));
      asrMock.onFinal?.(finalEvent('tambah cola', 'queued-turn'));
    });

    expect(await screen.findByText('2026-10-07-0001')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.filter(([input]) => String(input) === '/api/assistant/turns'),
      ).toHaveLength(2);
    });
    await user.click(screen.getByRole('button', { name: 'Mulai Pesanan Baru' }));
    await waitFor(() => {
      expect(sessionStorage.getItem(VOICE_SESSION_STORAGE_KEY)).toContain(NEW_SESSION_ID);
    });

    triggerFinal('satu cola', 'fresh-turn');
    try {
      await waitFor(() => {
        const turnCalls = fetchSpy.mock.calls.filter(
          ([input]) => String(input) === '/api/assistant/turns',
        );
        expect(turnCalls).toHaveLength(3);
        expect(JSON.parse(String(turnCalls[2][1]?.body))).toMatchObject({
          sessionId: NEW_SESSION_ID,
          turnId: 'fresh-turn',
        });
      });
    } finally {
      await act(async () => rejectQueuedTurn?.(new Error('Old session request failed')));
    }

    expect(await screen.findByText('Sesi baru siap menerima pesanan.')).toBeInTheDocument();
    expect(screen.queryByText('Old session request failed')).not.toBeInTheDocument();
    expect(
      screen.getByText('Belum ada pesanan. Sebutkan pesanan Anda lewat suara.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('2026-10-07-0001')).not.toBeInTheDocument();
  });

  it('ignores a successful response from the previous session after a new order starts', async () => {
    let resolveQueuedTurn: ((response: AssistantTurnResponse) => void) | undefined;
    const installSpy = installApi({
      turnHandler: async (request) => {
        if (request.turnId === 'queued-turn') {
          return new Promise<AssistantTurnResponse>((resolve) => {
            resolveQueuedTurn = resolve;
          });
        }
        return makeTurnResponse('submitted', 'Pesanan berhasil dikirim.', {
          ...draftOrder,
          orderNumber: '2026-10-07-0001',
          status: 'submitted',
        });
      },
    });
    const user = userEvent.setup();

    render(<OrderPage />);
    act(() => {
      asrMock.onFinal?.(finalEvent('iya, kirim', 'confirm-turn'));
      asrMock.onFinal?.(finalEvent('tambah cola', 'queued-turn'));
    });

    expect(await screen.findByText('2026-10-07-0001')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        installSpy.mock.calls.filter(([input]) => String(input) === '/api/assistant/turns'),
      ).toHaveLength(2);
    });
    await user.click(screen.getByRole('button', { name: 'Mulai Pesanan Baru' }));
    await waitFor(() => {
      expect(sessionStorage.getItem(VOICE_SESSION_STORAGE_KEY)).toContain(NEW_SESSION_ID);
    });

    await act(async () => {
      resolveQueuedTurn?.(
        makeTurnResponse('submitted', 'Respons lama.', {
          ...draftOrder,
          orderNumber: '2026-10-07-0001',
          status: 'submitted',
        }),
      );
    });

    expect(screen.getByText('Pesanan sedang dikumpulkan')).toBeInTheDocument();
    expect(
      screen.getByText('Belum ada pesanan. Sebutkan pesanan Anda lewat suara.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('2026-10-07-0001')).not.toBeInTheDocument();
    expect(screen.queryByText('Respons lama.')).not.toBeInTheDocument();
  });

  it('disables microphone controls until the session is ready', async () => {
    sessionStorage.clear();
    installApi({ failSession: true });

    render(<OrderPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('API sesi tidak tersedia');
    expect(screen.getByRole('button', { name: 'Mulai mendengarkan' })).toBeDisabled();
  });

  it('hides the debug text input outside development', async () => {
    vi.stubEnv('DEV', false);
    installApi();

    render(<OrderPage />);

    expect(await screen.findByText('Pesanan sedang dikumpulkan')).toBeInTheDocument();
    expect(screen.queryByLabelText('Uji pesanan dengan teks')).not.toBeInTheDocument();
  });

  it('routes development debug text through the same assistant turn flow', async () => {
    const fetchSpy = installApi();
    const user = userEvent.setup();

    render(<OrderPage />);

    await user.type(await screen.findByLabelText('Uji pesanan dengan teks'), 'satu cola');
    await user.click(screen.getByRole('button', { name: 'Kirim teks uji' }));

    await screen.findByText('Pesanan diperbarui.');
    const turnCalls = fetchSpy.mock.calls.filter(
      ([input]) => String(input) === '/api/assistant/turns',
    );
    expect(turnCalls).toHaveLength(1);
    expect(JSON.parse(String(turnCalls[0][1]?.body))).toMatchObject({
      sessionId: SESSION_ID,
      text: 'satu cola',
    });
  });
});
