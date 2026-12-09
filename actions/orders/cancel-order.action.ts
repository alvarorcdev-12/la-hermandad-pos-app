import { laHermandadApi } from '@/infrastructure/api/la-hermandad-api';
import type { OrderDB } from '@/infrastructure/interfaces/orders-response.interface';

export const cancelOrderAction = async (payload: { id: string; reason: string }) => {
  const { data } = await laHermandadApi.post<OrderDB>(
    `/orders/${encodeURIComponent(payload.id)}/cancel`,
    { reason: payload.reason },
    { timeout: 20000 }
  );
  return data;
};
