import { laHermandadApi } from '@/infrastructure/api/la-hermandad-api';
import { OrdersResponse } from '@/infrastructure/interfaces/orders-response.interface';

interface Options {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  sort?: string;
  direction?: string;
}

export const getOrdersAction = async (options: Options) => {
  const { page = 1, limit = 10 } = options;

  try {
    const { data } = await laHermandadApi.get<OrdersResponse>('/orders', {
      params: {
        page,
        limit,
      },
    });
    return data;
  } catch (error) {
    throw new Error('Error al obtener las ordenes');
  }
};
