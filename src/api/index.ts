import { ApiError } from './client';
import type { ApiClient } from './client';
import { HttpApi } from './http';
import { MockApi } from './mock/mockApi';

export { ApiError };
export type { ApiClient, DashboardStats, ReturnableRow } from './client';

const mode = (import.meta.env.VITE_API_MODE as string | undefined) ?? 'mock';

/** The whole UI talks to this single object, so the mock can be swapped for the
 *  group's REST backend without touching any page component. */
export const api: ApiClient = mode === 'real' ? new HttpApi() : new MockApi();

export const apiMode = mode;
