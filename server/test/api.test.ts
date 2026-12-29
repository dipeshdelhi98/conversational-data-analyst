import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/http/app.js';
import { createTestAnalyst } from './helpers.js';

const { analyst } = createTestAnalyst();
const options = { corsOrigins: ['http://localhost:5173'], rateLimitPerMinute: 100 };
const app = createApp(analyst, options);

describe('POST /api/chat', () => {
  it('returns a structured answer', async () => {
    const response = await request(app).post('/api/chat').send({ question: 'Compare retail and SME onboarding volumes' });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ success: true, data: { chart: { type: 'bar' }, table: { truncated: false } } });
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
  });

  it.each([
    ['a missing question', {}],
    ['a blank question', { question: '   ' }],
    ['the wrong type', { question: 42 }],
    ['an overlong question', { question: 'a'.repeat(301) }],
  ])('rejects %s', async (_name, body) => {
    const response = await request(app).post('/api/chat').send(body);
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ success: false, error: { code: 'VALIDATION_ERROR' } });
  });

  it('rejects malformed JSON', async () => {
    const response = await request(app).post('/api/chat').set('Content-Type', 'application/json').send('{oops');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('offers suggestions for a question it cannot answer', async () => {
    const response = await request(app).post('/api/chat').send({ question: 'Tell me a joke' });
    expect(response.status).toBe(422);
    expect(response.body.error.suggestions.length).toBeGreaterThan(0);
  });

  it('hides internal error details', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = createTestAnalyst();
    broken.db.close();
    const response = await request(createApp(broken.analyst, options)).post('/api/chat').send({ question: 'How many customers?' });
    expect(response.status).toBe(500);
    expect(response.body.error).toEqual({ code: 'INTERNAL_ERROR', message: expect.any(String) });
    expect(JSON.stringify(response.body)).not.toMatch(/database|sqlite/i);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('limits the request rate', async () => {
    const limited = createApp(analyst, { ...options, rateLimitPerMinute: 1 });
    await request(limited).post('/api/chat').send({ question: 'How many customers?' });
    const response = await request(limited).post('/api/chat').send({ question: 'How many customers?' });
    expect(response.status).toBe(429);
    expect(response.body.error.code).toBe('RATE_LIMITED');
  });
});
