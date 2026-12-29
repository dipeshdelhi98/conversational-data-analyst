import { useEffect, useState } from 'react';

interface Props {
  label: string;
  /** Resolves to what happened, for example "Copied". */
  onCopy: () => Promise<string>;
}

export function CopyButton({ label, onCopy }: Props) {
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(null), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  const handleClick = async () => {
    try {
      setStatus(await onCopy());
    } catch {
      setStatus('Copy failed');
    }
  };

  return (
    <button type="button" className="copy-button" onClick={() => void handleClick()}>
      <span aria-live="polite">{status ?? label}</span>
    </button>
  );
}

export async function copyText(text: string): Promise<string> {
  await navigator.clipboard.writeText(text);
  return 'Copied';
}
