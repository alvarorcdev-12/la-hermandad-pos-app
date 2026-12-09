import { useQuery } from '@tanstack/react-query';
import { getOrdersAction } from '@/actions/orders/get-orders.action';
import { localOrderAccount } from '@/actions/payment/order-account';
import { useAuthStore } from '@/presentation/stores/auth.store';
import { orderKeys } from './order-keys';

export function useOrders(page: number) {
  const user = useAuthStore((s) => s.user);
  return useQuery({
    queryKey: orderKeys.list(user?.id, page),
    queryFn: async () => {
      const data = await getOrdersAction({ page, limit: 20 });
      const results = await Promise.all(
        data.results.map(async (order) => {
          const { remaining } = await localOrderAccount(user!.id, order);
          return { ...order, remaining };
        })
      );
      return { ...data, results };
    },
    enabled: !!user,
    staleTime: 0,
  });
}
