import { useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { isAxiosError } from 'axios';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { OrderStatusBadge } from '@/presentation/components/orders/order-status-badge';
import { EllipsisVertical, RefreshCw, CircleX, EllipsisIcon } from 'lucide-react-native';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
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
      <Stack.Screen options={{ title: 'Detalle del pedido' }} />
      <Card className="gap-2 rounded-2xl p-4">
        <View className="flex-row items-center justify-between gap-3">
          <Text accessibilityRole="header" className="flex-1 text-2xl font-bold text-foreground">
            {order ? `Pedido #${order.number}` : 'Pedido'}
          </Text>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-12 w-12 rounded-full"
                accessibilityLabel="Más acciones del pedido">
                <Icon as={EllipsisIcon} size={18} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={4} className="min-w-52 rounded-xl">
              <DropdownMenuItem
                className="min-h-12"
                disabled={busy || detail.isFetching}
                onPress={() => detail.refetch()}>
                <Icon as={RefreshCw} size={16} className="text-muted-foreground" />
                <Text>Actualizar pedido</Text>
              </DropdownMenuItem>
              {canCancel && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    className="min-h-12"
                    disabled={busy || detail.isFetching || detail.isError}
                    onPress={() => {
                      setCancelError('');
                      setReason('');
                    }}>
                    <Icon as={CircleX} size={16} className="text-destructive" />
                    <Text>Cancelar pedido</Text>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </View>
        {order && (
          <>
            <View className="flex-row flex-wrap gap-2">
              <OrderStatusBadge order={order} />
              {order.status === 'CLOSED' && (
                <Badge variant="secondary">
                  <Text>Cerrado</Text>
                </Badge>
              )}
            </View>
            <Text selectable className="font-mono text-xs text-muted-foreground">
              ID: {order.id}
            </Text>
          </>
        )}
      </Card>
      {detail.isFetching && (
        <Text className="text-sm text-muted-foreground">Consultando pedido…</Text>
      )}
      {detail.isError && <Text className="text-destructive">No se pudo actualizar el pedido.</Text>}
      {order && current && (
        <>
          {cancelled && (
            <View className="gap-1 rounded-xl border border-destructive/20 bg-destructive/5 p-4">
              {order.cancelReason && <Text>Motivo de cancelación · {order.cancelReason}</Text>}
              {order.cancelledAt && (
                <Text>
                  Fecha de cancelación · {Formatter.dateTime(new Date(order.cancelledAt))}
                </Text>
              )}
            </View>
          )}
          <Card className="gap-3 rounded-2xl p-4">
            <Text className="font-semibold">Productos</Text>
            {order.items.map((item) => (
              <View
                key={item.id}
                className="flex-row items-center justify-between gap-3 border-b border-border pb-2">
                <View className="flex-1">
                  <Text className="font-medium">{item.title}</Text>
                  <Text className="text-sm text-muted-foreground">
                    {item.quantity} × {Formatter.currency(Number(item.unitPrice))}
                  </Text>
                </View>
                <Text className="font-semibold">{Formatter.currency(Number(item.totalPrice))}</Text>
              </View>
            ))}
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <Text>Total del pedido</Text>
              <Text className="font-semibold">{Formatter.currency(Number(order.totalPrice))}</Text>
            </View>
            <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-xl bg-primary/10 p-3">
              <Text className="font-medium">Saldo pendiente</Text>
              <Text className="text-lg font-bold text-primary">
                {remaining === null ? 'Por verificar' : previewMoney(remaining)}
              </Text>
            </View>
          </Card>
          <Card className="gap-2 rounded-2xl p-4">
            <Text className="font-semibold">Pagos confirmados en este dispositivo</Text>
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
                El servidor no devuelve el historial de pagos. Verifica los abonos antes de
                continuar.
              </Text>
            )}
          </Card>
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
          {!!cancelError && (reason === null || !canCancel) && (
            <Text accessibilityRole="alert" className="text-destructive">
              {cancelError}
            </Text>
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
              {!!cancelError && (
                <Text accessibilityRole="alert" className="text-destructive">
                  {cancelError}
                </Text>
              )}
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
    </ScrollView>
  );
}
