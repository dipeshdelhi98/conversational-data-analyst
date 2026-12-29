import { useEffect, useRef, useState } from 'react';
import type { CatalogInfo } from '@cda/shared';
import { AnswerCard } from './components/AnswerCard';
import { Composer } from './components/Composer';
import { ErrorCard } from './components/ErrorCard';
import { fetchCatalog } from './lib/api';
import { type Turn, useChat } from './useChat';

export function App() {
  const { turns, busy, ask, clear } = useChat();
  const [catalog, setCatalog] = useState<CatalogInfo | null>(null);
  const [offline, setOffline] = useState(false);
  const latest = useRef<HTMLElement>(null);

  useEffect(() => {
    fetchCatalog().then(setCatalog, () => setOffline(true));
  }, []);
  useEffect(() => {
    latest.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [turns]);

  const handleAsk = (question: string) => void ask(question);

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>Conversational Data Analyst</h1>
          {catalog && (
            <p className="note">
              Sample data up to {catalog.asOf} · {catalog.provider}
            </p>
          )}
        </div>
        {turns.length > 0 && (
          <button type="button" className="chip" onClick={clear} disabled={busy}>
            New chat
          </button>
        )}
      </header>

      <main className="conversation">
        {turns.length === 0 ? (
          <Welcome catalog={catalog} offline={offline} onAsk={handleAsk} />
        ) : (
          turns.map((turn, index) => (
            <article className="turn" key={turn.id} ref={index === turns.length - 1 ? latest : undefined}>
              <p className="question">{turn.question}</p>
              <ReplyView turn={turn} busy={busy} onAsk={handleAsk} />
            </article>
          ))
        )}
      </main>

      <Composer busy={busy} onAsk={handleAsk} />
    </div>
  );
}

function ReplyView({ turn, busy, onAsk }: { turn: Turn; busy: boolean; onAsk: (question: string) => void }) {
  switch (turn.reply.status) {
    case 'pending':
      return (
        <p className="pending" role="status">
          Looking at the data…
        </p>
      );
    case 'answered':
      return <AnswerCard result={turn.reply.result} />;
    case 'failed':
      return <ErrorCard error={turn.reply.error} disabled={busy} onAsk={onAsk} onRetry={() => onAsk(turn.question)} />;
  }
}

function Welcome({ catalog, offline, onAsk }: { catalog: CatalogInfo | null; offline: boolean; onAsk: (question: string) => void }) {
  if (offline) {
    return (
      <p className="error" role="alert">
        I could not reach the server. Check that it is running, then reload the page.
      </p>
    );
  }
  if (!catalog) return null;
  return (
    <div className="welcome">
      <h2>What would you like to know?</h2>
      <div className="chips">
        {catalog.suggestions.map((suggestion) => (
          <button type="button" className="chip" key={suggestion} onClick={() => onAsk(suggestion)}>
            {suggestion}
          </button>
        ))}
      </div>
      <div className="datasets">
        {catalog.datasets.map((dataset) => (
          <section key={dataset.id}>
            <h3>{dataset.label}</h3>
            <p>{dataset.description}</p>
            <p className="note">Break down by {dataset.dimensions.join(', ').toLowerCase()}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
