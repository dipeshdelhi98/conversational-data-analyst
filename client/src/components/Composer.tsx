import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';

const MAX_LENGTH = 300;

interface Props {
  busy: boolean;
  onAsk: (question: string) => void;
}

export function Composer({ busy, onAsk }: Props) {
  const [text, setText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const canSend = !busy && text.trim().length >= 3;

  useEffect(() => {
    if (!busy) input.current?.focus();
  }, [busy]);

  const send = () => {
    if (!canSend) return;
    onAsk(text.trim());
    setText('');
  };
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  };

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <textarea
        ref={input}
        rows={1}
        value={text}
        maxLength={MAX_LENGTH}
        placeholder="Ask about applications, transactions or customers"
        aria-label="Your question"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      <button type="submit" disabled={!canSend}>
        Ask
      </button>
    </form>
  );
}
