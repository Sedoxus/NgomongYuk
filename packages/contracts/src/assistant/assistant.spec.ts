/// <reference types="node" />

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  AssistantTurnRequestSchema,
  AssistantTurnResponseSchema,
  NluIntentSchema,
  NluPredictionSchema,
} from './assistant.js';

const id = '550e8400-e29b-41d4-a716-446655440000';
const sharedFixture = JSON.parse(
  readFileSync(
    new URL('../../../../services/nlu/tests/fixtures/contract_examples.json', import.meta.url),
    'utf8',
  ),
) as {
  canonical_intents: string[];
  examples: Array<{ case: string; prediction: unknown }>;
};

const prediction = {
  text: 'saya pesan ayam crispy',
  normalized: 'saya pesan ayam crispy',
  tokens: ['saya', 'pesan', 'ayam', 'crispy'],
  intent: 'add_order',
  confidence: 0.9,
  slots: [
    {
      type: 'menu',
      value: 'ayam crispy',
      score: 0.9,
      start: 2,
      end: 4,
      menu_item_id: null,
      display_number: null,
    },
  ],
  tags: ['O', 'O', 'B-menu', 'I-menu'],
  needs_review: false,
  engine: 'rules',
};

describe('assistant contracts', () => {
  it('uses the same canonical NLU intent list as the Python service', () => {
    expect(NluIntentSchema.options).toEqual(sharedFixture.canonical_intents);
  });

  it.each(['update_variant', 'open_question', 'contextual_followup', 'unknown'])(
    'rejects legacy NLU intent %s',
    (intent) => {
      expect(NluIntentSchema.safeParse(intent).success).toBe(false);
    },
  );

  it.each(sharedFixture.examples)(
    'accepts the shared $case parse fixture in Zod',
    ({ prediction }) => {
      expect(NluPredictionSchema.parse(prediction)).toEqual(prediction);
    },
  );

  it('accepts an ASR utterance ID after it is serialized as a turn ID string', () => {
    expect(
      AssistantTurnRequestSchema.safeParse({
        sessionId: id,
        turnId: '0',
        requestId: id,
        text: 'saya pesan ayam crispy',
      }).success,
    ).toBe(true);
  });

  it('rejects malformed session and request UUIDs', () => {
    expect(
      AssistantTurnRequestSchema.safeParse({
        sessionId: 'not-a-uuid',
        turnId: '0',
        requestId: id,
        text: 'pesan ayam',
      }).success,
    ).toBe(false);
    expect(
      AssistantTurnRequestSchema.safeParse({
        sessionId: id,
        turnId: '0',
        requestId: 'not-a-uuid',
        text: 'pesan ayam',
      }).success,
    ).toBe(false);
  });

  it('rejects a turn request with empty text', () => {
    expect(
      AssistantTurnRequestSchema.safeParse({
        sessionId: id,
        turnId: id,
        requestId: id,
        text: '   ',
      }).success,
    ).toBe(false);
  });

  it.each([-0.01, 1.01])('rejects NLU confidence outside 0..1: %s', (confidence) => {
    expect(NluPredictionSchema.safeParse({ ...prediction, confidence }).success).toBe(false);
  });

  it('rejects an assistant response that omits its phase', () => {
    expect(
      AssistantTurnResponseSchema.safeParse({
        turnId: id,
        prediction,
        executedTool: null,
        responseText: 'Ada lagi yang mau dipesan?',
        order: null,
        needsClarification: false,
      }).success,
    ).toBe(false);
  });

  it('accepts a valid assistant response with an ASR turn ID', () => {
    expect(
      AssistantTurnResponseSchema.safeParse({
        turnId: '0',
        prediction,
        executedTool: null,
        phase: 'collecting',
        responseText: 'Ada lagi yang mau dipesan?',
        order: null,
        needsClarification: false,
      }).success,
    ).toBe(true);
  });
});
