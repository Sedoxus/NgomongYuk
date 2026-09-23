import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

describe('pcm audio worklet', () => {
  it('batches 200ms of PCM before posting it to the main thread', () => {
    const packets: unknown[] = [];
    let Processor: new () => { process: (inputs: Float32Array[][]) => boolean };

    class FakeAudioWorkletProcessor {
      port = {
        postMessage: (packet: unknown) => packets.push(packet),
      };
    }

    const context = vm.createContext({
      AudioWorkletProcessor: FakeAudioWorkletProcessor,
      Float32Array,
      Math,
      registerProcessor: (_name: string, implementation: typeof Processor) => {
        Processor = implementation;
      },
      sampleRate: 16_000,
    });
    const workletPath = path.resolve(import.meta.dirname, '../public/pcm-worklet.js');
    vm.runInContext(fs.readFileSync(workletPath, 'utf8'), context);

    const processor = new Processor!();
    const frame = new Float32Array(128).fill(0.2);

    for (let frameIndex = 0; frameIndex < 24; frameIndex += 1) {
      processor.process([[frame]]);
    }
    expect(packets).toHaveLength(0);

    processor.process([[frame]]);
    expect(packets).toHaveLength(1);
    expect(packets[0]).toMatchObject({ rms: expect.closeTo(0.2, 5) });
    expect(Reflect.get(packets[0] as object, 'pcm')).toHaveLength(3_200);
  });
});
