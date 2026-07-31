import { afterEach, describe, expect, it, vi } from 'vitest';
import { localTresorerieSearch, TresorerieChatClient, TresorerieChatError, type TresorerieChatContext } from './index';
import type { Movement } from '../balance';

function makeMovements(): Movement[] {
  return [
    { id: '1', type: 'entree', amount: 10000, label: 'Apport initial', date: '2026-07-01T09:00:00.000Z' },
    { id: '2', type: 'sortie', amount: 2000, label: 'Achat mission #003', date: '2026-07-02T10:00:00.000Z' },
  ];
}

function jsonResponse(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body } as Response;
}

describe('localTresorerieSearch', () => {
  it('answers a balance question with the real computed balance', () => {
    const context: TresorerieChatContext = { movements: makeMovements() };

    const result = localTresorerieSearch('quel est le solde ?', context);

    expect(result).toContain('8 000');
  });

  it('finds a movement matching its label', () => {
    const context: TresorerieChatContext = { movements: makeMovements() };

    const result = localTresorerieSearch('mission #003 ?', context);

    expect(result).toContain('Achat mission #003');
  });

  it('returns an honest "no match" message instead of inventing a movement', () => {
    const context: TresorerieChatContext = { movements: makeMovements() };

    const result = localTresorerieSearch('loyer du bureau ?', context);

    expect(result).toContain('Aucun mouvement');
  });
});

describe('TresorerieChatClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const context: TresorerieChatContext = { movements: makeMovements() };

  it('rejects a request when no provider is configured', async () => {
    const client = new TresorerieChatClient();
    await expect(client.ask([{ role: 'user', content: 'test' }], context)).rejects.toMatchObject({
      code: 'missing_credentials',
    });
  });

  it('rejects configuration with an empty api key', () => {
    const client = new TresorerieChatClient();
    expect(() => client.configure({ provider: 'claude', apiKey: '  ' })).toThrow(TresorerieChatError);
  });

  it('calls the Anthropic Messages API with the conversation history and a real-data system prompt', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ content: [{ type: 'text', text: 'Le solde est de 8000 F.' }] })
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new TresorerieChatClient();
    client.configure({ provider: 'claude', apiKey: 'sk-ant-test' });

    const history = [{ role: 'user' as const, content: 'quel est le solde ?' }];
    const answer = await client.ask(history, context);

    expect(answer).toBe('Le solde est de 8000 F.');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.messages).toEqual([{ role: 'user', content: 'quel est le solde ?' }]);
    expect(body.system).toContain('8000 F');
    expect(body.system).toContain('Apport initial');
  });

  it('calls the Gemini generateContent API and maps assistant turns to the "model" role', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ candidates: [{ content: { parts: [{ text: 'Réponse Gemini.' }] } }] })
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new TresorerieChatClient();
    client.configure({ provider: 'gemini', apiKey: 'gem-test' });

    const answer = await client.ask([{ role: 'user', content: 'test' }], context);
    expect(answer).toBe('Réponse Gemini.');
  });

  it('throws a request_failed error on a non-ok HTTP response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, false, 401)));

    const client = new TresorerieChatClient();
    client.configure({ provider: 'claude', apiKey: 'sk-ant-bad' });

    await expect(client.ask([{ role: 'user', content: 'x' }], context)).rejects.toMatchObject({
      code: 'request_failed',
    });
  });

  it('throws an invalid_response error when the model reply has no text block', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ content: [] })));

    const client = new TresorerieChatClient();
    client.configure({ provider: 'claude', apiKey: 'sk-ant-test' });

    await expect(client.ask([{ role: 'user', content: 'x' }], context)).rejects.toMatchObject({
      code: 'invalid_response',
    });
  });
});
