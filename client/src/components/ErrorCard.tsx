import type { ApiError } from '@cda/shared';

interface Props {
  error: ApiError;
  disabled: boolean;
  onAsk: (question: string) => void;
  onRetry: () => void;
}

const RETRYABLE = new Set<ApiError['code']>(['NETWORK_ERROR', 'INTERNAL_ERROR', 'RATE_LIMITED']);

export function ErrorCard({ error, disabled, onAsk, onRetry }: Props) {
  return (
    <div className="error" role="alert">
      <p>{error.message}</p>
      {RETRYABLE.has(error.code) && (
        <button type="button" className="chip" disabled={disabled} onClick={onRetry}>
          Try again
        </button>
      )}
      {error.suggestions && (
        <>
          <p className="note">You could ask:</p>
          <div className="chips">
            {error.suggestions.slice(0, 4).map((suggestion) => (
              <button type="button" className="chip" key={suggestion} disabled={disabled} onClick={() => onAsk(suggestion)}>
                {suggestion}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
