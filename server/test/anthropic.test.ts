import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { AnthropicInterpreter } from '../src/interpreter/anthropic.js';
import { createTestAnalyst } from './helpers.js';

/** Runs the real SDK against a canned HTTP reply, so no key or network is needed. */
function interpreterReplying(reply: unknown, stopReason = 'end_turn') {
  const requests: Record<string, unknown>[] = [];
  const client = new Anthropic({
    apiKey: 'test',
    maxRetries: 0,
    fetch: async (_url, init) => {
      requests.push(JSON.parse(String(init?.body)));
      return Response.json({
        id: 'msg_1', type: 'message', role: 'assistant', model: 'test-model',
        content: [{ type: 'text', text: JSON.stringify(reply) }],
        stop_reason: stopReason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
      });
    },
  });
  return { interpreter: new AnthropicInterpreter('test-model', client), requests };
}

const plan = {
  dataset: 'applications', metrics: ['application_count'], dimensions: ['segment'],
  filters: [], dateFrom: null, dateTo: null, sort: null, limit: null,
};

describe('AnthropicInterpreter', () => {
  it('runs the plan the model returns and sends it no customer data', async () => {
    const { interpreter, requests } = interpreterReplying({ outcome: 'query', unsupportedReason: null, assumptions: ['Counted all statuses.'], plan });
    const { db, analyst } = createTestAnalyst(interpreter);
    const result = await analyst.ask('Split applications by segment');

    expect(result.table.rows).toHaveLength(3);
    expect(result.warnings).toEqual(['Counted all statuses.']);
    expect(requests[0]).toMatchObject({ model: 'test-model', output_config: { format: { type: 'json_schema' } } });
    const customer = db.prepare('SELECT name FROM customers LIMIT 1').get();
    expect(JSON.stringify(requests[0])).not.toContain(String(customer?.['name']));
  });

  it('rejects a well-formed plan that names something outside the catalog', async () => {
    const { interpreter } = interpreterReplying({
      outcome: 'query', unsupportedReason: null, assumptions: [], plan: { ...plan, metrics: ['(SELECT name FROM customers)'] },
    });
    await expect(createTestAnalyst(interpreter).analyst.ask('x y z')).rejects.toMatchObject({ code: 'UNSUPPORTED_QUESTION' });
  });

  it('passes on the reason when the model declines', async () => {
    const { interpreter } = interpreterReplying({ outcome: 'unsupported', unsupportedReason: 'No weather data.', assumptions: [], plan: null });
    await expect(interpreter.interpret('weather?', { asOf: '2026-12-31' })).rejects.toThrow('No weather data.');
  });

  it('treats an incomplete reply as a provider failure, which triggers the fallback', async () => {
    const { interpreter } = interpreterReplying({ outcome: 'query', unsupportedReason: null, assumptions: [], plan }, 'refusal');
    await expect(interpreter.interpret('anything', { asOf: '2026-12-31' })).rejects.toThrow('no usable plan');
  });
});
