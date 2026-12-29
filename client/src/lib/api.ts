import type { ApiError, ApiResponse, CatalogInfo, ChatAnswer, ChatRequest } from '@cda/shared';

export class ApiRequestError extends Error {
  constructor(readonly detail: ApiError) {
    super(detail.message);
    this.name = 'ApiRequestError';
  }
}

const UNREACHABLE: ApiError = {
  code: 'NETWORK_ERROR',
  message: 'I could not reach the server. Check that it is running, then try again.',
};
const TIMEOUT_MS = 75_000;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let body: ApiResponse<T>;
  try {
    const response = await fetch(path, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    // A proxy error page is not JSON, which lands in the catch below.
    body = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiRequestError(UNREACHABLE);
  }
  if (!body.success) throw new ApiRequestError(body.error);
  return body.data;
}

export const fetchCatalog = () => request<CatalogInfo>('/api/catalog');

export const askQuestion = (question: string) =>
  request<ChatAnswer>('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question } satisfies ChatRequest),
  });
