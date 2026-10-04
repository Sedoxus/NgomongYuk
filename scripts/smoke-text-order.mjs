import { randomUUID } from 'node:crypto';
import { error as logError, log as logMessage } from 'node:console';
import * as process from 'node:process';
import { URL } from 'node:url';

const apiBaseUrl = new URL(process.env.API_BASE_URL ?? 'http://localhost:3001/api');
const isLocal = ['localhost', '127.0.0.1', '::1'].includes(apiBaseUrl.hostname);

if (!isLocal && process.env.ALLOW_REMOTE_SMOKE !== '1') {
  throw new Error(
    'Remote smoke tests create a submitted order. Set ALLOW_REMOTE_SMOKE=1 to continue.',
  );
}

async function postJson(path, payload) {
  const response = await globalThis.fetch(
    new URL(path.replace(/^\//, ''), ensureTrailingSlash(apiBaseUrl)),
    {
      method: 'POST',
      ...(payload === undefined
        ? {}
        : {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          }),
    },
  );
  const body = await response.text();

  if (!response.ok) {
    throw new Error(`POST ${path} returned ${response.status}: ${body}`);
  }

  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`POST ${path} did not return JSON`);
  }
}

function ensureTrailingSlash(url) {
  return url.href.endsWith('/') ? url : new URL(`${url.href}/`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function turn(sessionId, text) {
  return {
    sessionId,
    turnId: randomUUID(),
    requestId: randomUUID(),
    text,
  };
}

try {
  const session = await postJson('/sessions');
  assert(typeof session.sessionId === 'string', 'Session response is missing sessionId');

  const added = await postJson(
    '/assistant/turns',
    turn(session.sessionId, 'Saya mau dua ayam crispy.'),
  );
  assert(added.prediction?.intent === 'add_order', 'NLU did not identify the add-order request');
  assert(added.order?.status === 'draft', 'Expected the order to be a draft');
  assert(added.order?.totalAmountRupiah === 36_000, 'Expected total Rp36.000');
  assert(
    added.order?.items?.some(
      (item) => item.itemNameSnapshot === 'Ayam Crispy' && item.quantity === 2,
    ),
    'Expected quantity 2 of Ayam Crispy',
  );

  const summary = await postJson('/assistant/turns', turn(session.sessionId, 'Bacain pesanannya.'));
  assert(
    summary.order?.status === 'awaiting_confirmation',
    'Expected the order to await confirmation',
  );

  const confirmed = await postJson('/assistant/turns', turn(session.sessionId, 'Iya, kirim.'));
  assert(confirmed.order?.status === 'submitted', 'Expected the order to be submitted');
  assert(confirmed.order?.confirmedVia === 'voice', 'Expected voice confirmation');
  assert(typeof confirmed.order?.orderNumber === 'string', 'Expected an order number');

  logMessage(
    `Text-order smoke passed: 2 Ayam Crispy, Rp36.000, order ${confirmed.order.orderNumber}.`,
  );
} catch (error) {
  logError(error instanceof Error ? error.message : error);
  process.exit(1);
}
