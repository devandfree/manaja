import { authFetch } from './firebase.ts';

export class ApiError extends Error {
  status: number;
  code?: string;
  accountStatus?: string;
  statusNote?: string;
  requiredPlan?: string;
  currentPlan?: string;

  constructor(
    message: string,
    status: number,
    options?: {
      code?: string;
      accountStatus?: string;
      statusNote?: string;
      requiredPlan?: string;
      currentPlan?: string;
    },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = options?.code;
    this.accountStatus = options?.accountStatus;
    this.statusNote = options?.statusNote;
    this.requiredPlan = options?.requiredPlan;
    this.currentPlan = options?.currentPlan;
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError((data && data.error) || `Erreur serveur (${res.status})`, res.status, {
      code: typeof data?.code === 'string' ? data.code : undefined,
      accountStatus: typeof data?.accountStatus === 'string' ? data.accountStatus : undefined,
      statusNote: typeof data?.statusNote === 'string' ? data.statusNote : undefined,
      requiredPlan: typeof data?.requiredPlan === 'string' ? data.requiredPlan : undefined,
      currentPlan: typeof data?.currentPlan === 'string' ? data.currentPlan : undefined,
    });
  }
  return data as T;
}

export const api = {
  async get<T>(url: string): Promise<T> {
    const res = await authFetch(url, { method: 'GET' });
    return parseResponse<T>(res);
  },
  async post<T>(url: string, body?: unknown): Promise<T> {
    const res = await authFetch(url, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return parseResponse<T>(res);
  },
  async patch<T>(url: string, body: unknown): Promise<T> {
    const res = await authFetch(url, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    return parseResponse<T>(res);
  },
  async put<T>(url: string, body: unknown): Promise<T> {
    const res = await authFetch(url, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    return parseResponse<T>(res);
  },
  async del<T>(url: string): Promise<T> {
    const res = await authFetch(url, { method: 'DELETE' });
    return parseResponse<T>(res);
  },
};
