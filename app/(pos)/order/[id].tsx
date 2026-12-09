import { useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { PaymentModal } from '@/presentation/components/payments/payment-preview';
import { Text } from '@/components/ui/text';
import { checkoutError } from '@/actions/orders/order-error';
import { getOrderAccount, payOrder } from '@/actions/payment/order-account';
import {
  PaymentHistory,
  previewMoney,
} from '@/presentation/components/payments/payment-preview-parts';
import { orderKeys } from '@/presentation/hooks/orders/order-keys';
import {
  moneyCents,
  type Checkout,
  type CheckoutCommand,
} from '@/presentation/hooks/payments/checkout-flow';
import { useAuthStore } from '@/presentation/stores/auth.store';
import { Formatter } from '@/utils/formatter';

export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, token } = useAuthStore();
  const client = useQueryClient();
  const [showPayment, setShowPayment] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const detail = useQuery({
    queryKey: orderKeys.detail(user?.id, id),
    queryFn: () => getOrderAccount(user!.id, id, token!),
    enabled: !!user && !!token && !!id,
    refetchOnMount: 'always',
  });
  const current = detail.data;
  const order = current?.order;
  const remaining = current?.remaining ?? null;
  const checkout = useMemo<Checkout | null>(
    () =>
      current
        ? {
            ...current,
            savedUnpaid: false,
            uncertain:
              current.uncertain || current.remaining === null || detail.isError ? 'payment' : null,
          }
        : null,
    [current, detail.isError]
  );
  const canPay =
    !!current &&
    !current.uncertain &&
    order?.status === 'OPEN' &&
    remaining !== null &&
    remaining > 0;
  async function submit(command: CheckoutCommand) {
    if (submitting.current || !user || !token || command.type === 'unpaid') return;
    if (command.type === 'verify') {
      await detail.refetch();
      return;
    }
    if (
      !canPay ||
      detail.isFetching ||
      detail.isError ||
      remaining === null ||
      !current ||
      command.expectedPaymentCount !== current.payments.length ||
      command.expectedTotal !== moneyCents(current.order.totalPrice)
    )
      return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      await payOrder(
        user.id,
        token,
        {
          orderId: id,
          amount: command.amount / 100,
          method: command.method === 'cash' ? 'CASH' : 'QR',
        },
        remaining
      );
    } catch (e) {
      setError(checkoutError(e));
    } finally {
      await client.invalidateQueries({ queryKey: orderKeys.scope(user.id) });
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-4 p-5">
      <Stack.Screen options={{ title: order ? `Pedido #${order.number}` : 'Detalle del pedido' }} />
      {detail.isFetching && <Text>Consultando pedido…</Text>}
      {detail.isError && <Text>No se pudo actualizar el pedido.</Text>}
      {order && current && (
        <>
          <Text className="text-xl font-semibold">Pedido #{order.number}</Text>
          <Text selectable>ID: {order.id}</Text>
          <Text>
            {(
              { PENDING: 'Sin pagar', PARTIALLY_PAID: 'Pago parcial', PAID: 'Pagado' } as Record<
                string,
                string
              >
            )[order.financialStatus] ?? order.financialStatus}
          </Text>
          {order.items.map((item) => (
            <View key={item.id} className="border-b border-border pb-2">
              <Text>{item.title}</Text>
              <Text>
                {item.quantity} × {Formatter.currency(Number(item.unitPrice))} ·{' '}
                {Formatter.currency(Number(item.totalPrice))}
              </Text>
            </View>
          ))}
          <Text>Total del pedido · {Formatter.currency(Number(order.totalPrice))}</Text>
          <Text className="text-lg font-semibold">
            Saldo pendiente · {remaining === null ? 'Por verificar' : previewMoney(remaining)}
          </Text>
          <Text>Pagos confirmados en este dispositivo</Text>
          {current.payments.length ? (
            <PaymentHistory payments={current.payments} />
          ) : (
            <Text>
              {order.financialStatus === 'PENDING' && !current.uncertain
                ? 'Sin pagos registrados'
                : 'Sin recibos locales'}
            </Text>
          )}
          {(remaining === null || current.uncertain) && (
            <Text>
              El servidor no devuelve el historial de pagos. Verifica los abonos antes de continuar.
            </Text>
          )}
          {canPay && (
            <Button
              disabled={detail.isFetching || detail.isError}
              onPress={() => {
                setError('');
                setShowPayment(true);
              }}>
              <Text>Cobrar saldo · {previewMoney(remaining!)}</Text>
            </Button>
          )}
          {showPayment && checkout && (
            <PaymentModal
              existing
              total={Number(order.totalPrice)}
              onClose={() => setShowPayment(false)}
              flow={{ checkout, pending: busy, error, dismissError: () => setError(''), submit }}
            />
          )}
        </>
      )}
      <Button
        variant="outline"
        disabled={busy || detail.isFetching}
        onPress={() => detail.refetch()}>
        <Text>Actualizar pedido</Text>
      </Button>
    </ScrollView>
  );
}
