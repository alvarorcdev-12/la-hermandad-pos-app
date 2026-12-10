import { laHermandadApi } from '@/infrastructure/api/la-hermandad-api';
import type { OrderEdit } from '@/infrastructure/interfaces/payload/edit-order-payload.interface';
import type { OrderDB } from '@/infrastructure/interfaces/orders-response.interface';

export async function editOrderAction(id: string, edit: OrderEdit) {
  const path = `/orders/${encodeURIComponent(id)}`;
  const options = { timeout: 20000 };
  switch (edit.type) {
    case 'update':
      return (await laHermandadApi.patch<OrderDB>(path, edit.changes, options)).data;
    case 'add':
      return (
        await laHermandadApi.post<OrderDB>(
          `${path}/items`,
          { productIds: edit.productIds },
          options
        )
      ).data;
    case 'quantity':
      return (
        await laHermandadApi.patch<OrderDB>(
          `${path}/items/${encodeURIComponent(edit.itemId)}`,
          { quantity: edit.quantity, restock: true },
          options
        )
      ).data;
  }
}
