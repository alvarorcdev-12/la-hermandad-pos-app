import { laHermandadApi } from '@/infrastructure/api/la-hermandad-api';
import type { OrderDB } from '@/infrastructure/interfaces/orders-response.interface';

export async function getOrderByIdAction(id: string, token?: string) {
  const { data } = await laHermandadApi.get<OrderDB>(`/orders/${encodeURIComponent(id)}`, {
    timeout: 20000,
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
  if (data.id !== id) throw new Error('El detalle recibido corresponde a otro pedido.');
  return data;
}
