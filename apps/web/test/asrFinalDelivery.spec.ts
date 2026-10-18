import { describe, expect, it, vi } from 'vitest';
import { createFinalDelivery } from '../src/features/voice/useAsrStream';

describe('ASR final delivery', () => {
  it('sends each nonempty final once and never sends partial revisions', () => {
    const onFinal = vi.fn();
    const deliver = createFinalDelivery(onFinal, 'asr-connection-1');
    deliver({
      type: 'partial',
      text: 'dua ayam',
      committed: '',
      pending: 'dua ayam',
      latency_ms: 4,
      turn_id: '1',
    });
    deliver({
      type: 'final',
      text: 'dua ayam crispy',
      committed: 'dua ayam crispy',
      pending: '',
      latency_ms: 8,
      turn_id: '1',
    });
    deliver({
      type: 'final',
      text: 'dua ayam crispy',
      committed: 'dua ayam crispy',
      pending: '',
      latency_ms: 8,
      turn_id: '1',
    });
    deliver({ type: 'final', text: ' ', committed: ' ', pending: '', latency_ms: 8, turn_id: '2' });

    expect(onFinal).toHaveBeenCalledOnce();
    expect(onFinal).toHaveBeenCalledWith({
      type: 'final',
      text: 'dua ayam crispy',
      committed: 'dua ayam crispy',
      pending: '',
      latency_ms: 8,
      turn_id: '1',
      connectionId: 'asr-connection-1',
    });
  });

  it('starts fresh on reconnect without replaying the previous connection', () => {
    const onFinal = vi.fn();
    const oldConnection = createFinalDelivery(onFinal, 'asr-connection-old');
    oldConnection({
      type: 'final',
      text: 'pertama',
      committed: 'pertama',
      pending: '',
      latency_ms: 1,
      turn_id: '0',
    });
    const newConnection = createFinalDelivery(onFinal, 'asr-connection-new');
    newConnection({
      type: 'final',
      text: 'kedua',
      committed: 'kedua',
      pending: '',
      latency_ms: 1,
      turn_id: '0',
    });
    expect(onFinal.mock.calls.map(([event]) => event.text)).toEqual(['pertama', 'kedua']);
    expect(onFinal.mock.calls.map(([event]) => event.connectionId)).toEqual([
      'asr-connection-old',
      'asr-connection-new',
    ]);
  });
});
