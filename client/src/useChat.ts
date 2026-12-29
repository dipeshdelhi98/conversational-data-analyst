import { useCallback, useRef, useState } from 'react';
import type { ApiError, ChatAnswer } from '@cda/shared';
import { ApiRequestError, askQuestion } from './lib/api';

export type Reply =
  | { status: 'pending' }
  | { status: 'answered'; result: ChatAnswer }
  | { status: 'failed'; error: ApiError };

export interface Turn {
  id: number;
  question: string;
  reply: Reply;
}

export function useChat() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const nextId = useRef(1);
  const inFlight = useRef(false);

  const ask = useCallback(async (question: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    const id = nextId.current++;
    setTurns((current) => [...current, { id, question, reply: { status: 'pending' } }]);

    let reply: Reply;
    try {
      reply = { status: 'answered', result: await askQuestion(question) };
    } catch (error) {
      const detail: ApiError =
        error instanceof ApiRequestError ? error.detail : { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' };
      reply = { status: 'failed', error: detail };
    }
    setTurns((current) => current.map((turn) => (turn.id === id ? { ...turn, reply } : turn)));
    inFlight.current = false;
    setBusy(false);
  }, []);

  const clear = useCallback(() => setTurns([]), []);
  return { turns, busy, ask, clear };
}
