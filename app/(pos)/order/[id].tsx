import { useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { isAxiosError } from 'axios';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ActionBottomSheet } from '@/presentation/components/shared/action-bottom-sheet';
import { cancelOrderAction } from '@/actions/orders/cancel-order.action';
import type { useOrders } from '@/presentation/hooks/orders/use-orders';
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

const financialLabels: Record<string, string> = {
  PENDING: 'Sin pagar',
  PARTIALLY_PAID: 'Pago parcial',
  PAID: 'Pagado',
};

export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, token } = useAuthStore();
  const client = useQueryClient();
  const [showPayment, setShowPayment] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState('');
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
  const canCancel =
    order?.status === 'OPEN' &&
    order.financialStatus === 'PENDING' &&
    !!current &&
    !current.uncertain &&
    current.payments.length === 0;
  const cancelled = order?.status === 'CANCELLED';

  function closeCancellation() {
    if (submitting.current) return;
    setReason(null);
    setCancelError('');
  }

  async function confirmCancellation() {
    const trimmed = reason?.trim();
    if (
      submitting.current ||
      !trimmed ||
      !user ||
      !canCancel ||
      detail.isFetching ||
      detail.isError
    )
      return;
    submitting.current = true;
    setBusy(true);
    setCancelError('');
    const scope = orderKeys.scope(user.id);
    try {
      const updated = await cancelOrderAction({ id: order.id, reason: trimmed });
      await client.cancelQueries({ queryKey: scope });
      client.setQueryData(orderKeys.detail(user.id, id), {
        ...current,
        order: updated,
        remaining: 0,
      });
      type OrderList = NonNullable<ReturnType<typeof useOrders>['data']>;
      client.setQueriesData<OrderList>(
        { queryKey: [...scope, 'list'] },
        (page) =>
          page && {
            ...page,
            results: page.results.map((item) =>
              item.id === updated.id ? { ...item, ...updated, remaining: 0 } : item
            ),
          }
      );
      setReason(null);
      await client.invalidateQueries({ queryKey: scope });
    } catch (e) {
      const response = isAxiosError(e) ? e.response : undefined;
      if (response && response.status >= 400 && response.status < 500) {
        const message = response.data?.message;
        setCancelError(
          typeof message === 'string'
            ? message
            : 'El servidor rechazó la cancelación. Revisa el estado del pedido.'
        );
        setReason(null);
        await client.invalidateQueries({ queryKey: scope });
      } else {
        setCancelError('No se pudo confirmar la cancelación. Revisa tu conexión y reintenta.');
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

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
            {cancelled
              ? 'Cancelado'
              : (financialLabels[order.financialStatus] ?? order.financialStatus)}
          </Text>
          {order.status === 'CLOSED' && <Text>Cerrado</Text>}
          {cancelled && (
            <View className="gap-1">
              {order.cancelReason && <Text>Motivo de cancelación · {order.cancelReason}</Text>}
              {order.cancelledAt && (
                <Text>
                  Fecha de cancelación · {Formatter.dateTime(new Date(order.cancelledAt))}
                </Text>
              )}
            </View>
          )}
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
              disabled={busy || detail.isFetching || detail.isError}
              onPress={() => {
                setError('');
                setShowPayment(true);
              }}>
              <Text>Cobrar saldo · {previewMoney(remaining!)}</Text>
            </Button>
          )}
          {canCancel && (
            <Button
              variant="destructive"
              disabled={busy || detail.isFetching || detail.isError}
              onPress={() => {
                setCancelError('');
                setReason('');
              }}>
              <Text>Cancelar pedido</Text>
            </Button>
          )}
          {!!cancelError && (reason === null || !canCancel) && (
            <Text accessibilityRole="alert">{cancelError}</Text>
          )}
          {canCancel && reason !== null && (
            <ActionBottomSheet
              visible
              title={`Cancelar pedido #${order.number}`}
              onClose={closeCancellation}>
              <Text>Motivo de cancelación</Text>
              <Input
                accessibilityLabel="Motivo de cancelación"
                value={reason}
                onChangeText={setReason}
                editable={!busy}
              />
              {!!cancelError && <Text accessibilityRole="alert">{cancelError}</Text>}
              <Button variant="outline" disabled={busy} onPress={closeCancellation}>
                <Text>Volver</Text>
              </Button>
              <Button
                variant="destructive"
                disabled={busy || !reason.trim() || detail.isFetching || detail.isError}
                onPress={confirmCancellation}>
                <Text>Confirmar cancelación</Text>
              </Button>
            </ActionBottomSheet>
          )}
          {showPayment && !cancelled && checkout && (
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
