import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, FileText, RefreshCw, User } from 'lucide-react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { OrderStatusBadge } from '@/presentation/components/orders/order-status-badge';
import { ScreenState } from '@/presentation/components/shared/screen-state';
import { ThemedView } from '@/presentation/components/shared/themed-view';
import { useOrders } from '@/presentation/hooks/orders/use-orders';
import { Formatter } from '@/utils/formatter';

export default function OrdersScreen() {
  const [page, setPage] = useState(1);
  const orders = useOrders(page);

  return (
    <ThemedView safe className="flex-1 bg-background">
      {/* Encabezado */}
      <View className="flex-row items-center justify-between pb-3 pt-2">
        <Text className="text-3xl font-bold tracking-tight text-foreground">Pedidos</Text>
        <Button
          variant="ghost"
          size="icon"
          className="h-10 w-10 rounded-full"
          accessibilityLabel="Refrescar lista de pedidos"
          disabled={orders.isFetching}
          onPress={() => orders.refetch()}>
          <Icon
            as={RefreshCw}
            size={18}
            className={orders.isFetching ? 'text-primary' : 'text-foreground'}
          />
        </Button>
      </View>

      {orders.isError && (
        <View className="mb-3 gap-2 rounded-2xl border border-destructive/20 bg-destructive/10 p-4">
          <Text className="text-sm font-medium text-destructive">
            No se pudieron actualizar los pedidos recientes.
          </Text>
          <Button
            variant="outline"
            size="sm"
            className="self-start rounded-xl"
            onPress={() => orders.refetch()}>
            <Text className="text-xs font-semibold">Reintentar</Text>
          </Button>
        </View>
      )}

      <FlatList
        data={orders.data?.results ?? []}
        keyExtractor={(item) => item.id}
        refreshing={orders.isFetching}
        onRefresh={() => orders.refetch()}
        contentContainerClassName="pb-20 pt-1"
        ItemSeparatorComponent={() => <View className="h-3" />}
        ListEmptyComponent={
          <View className="pt-12">
            <ScreenState
              icon={FileText}
              title={orders.isPending ? 'Cargando pedidos…' : 'Sin pedidos registrados'}
              description={
                orders.isPending
                  ? 'Obteniendo historial de órdenes del servidor…'
                  : 'Aún no hay órdenes registradas en esta página.'
              }
            />
          </View>
        }
        renderItem={({ item }) => {
          const customerName = item.customer
            ? [item.customer.firstName, item.customer.lastName].filter(Boolean).join(' ')
            : null;

          return (
            <View className="gap-2.5 rounded-2xl border border-border/60 bg-card p-4">
              <View className="flex-row items-center justify-between">
                <View className="flex-row items-center gap-2">
                  <Text className="text-base font-bold text-foreground">Pedido #{item.number}</Text>
                  <OrderStatusBadge order={item} />
                </View>
                <Text className="text-base font-bold text-foreground">
                  {Formatter.currency(Number(item.totalPrice))}
                </Text>
              </View>

              <Text>
                Saldo pendiente ·{' '}
                {item.remaining === null
                  ? 'Por verificar'
                  : Formatter.currency(item.remaining / 100)}
              </Text>
              <Button
                variant="outline"
                onPress={() =>
                  router.push({ pathname: '/(pos)/order/[id]', params: { id: item.id } })
                }>
                <Text>Abrir pedido</Text>
              </Button>
              <View className="flex-row items-center justify-between border-t border-border/40 pt-1">
                <Text className="font-mono text-xs text-muted-foreground" numberOfLines={1}>
                  ID: {item.id.slice(0, 14)}…
                </Text>

                {customerName ? (
                  <View className="flex-row items-center gap-1.5">
                    <Icon as={User} size={13} className="text-muted-foreground" />
                    <Text className="text-xs font-medium text-muted-foreground">
                      {customerName}
                    </Text>
                  </View>
                ) : (
                  <Text className="text-xs text-muted-foreground">Cliente anónimo</Text>
                )}
              </View>
            </View>
          );
        }}
      />

      {/* Barra de paginación */}
      <View className="flex-row items-center justify-between border-t border-border/60 bg-card px-5 py-3">
        <Button
          variant="ghost"
          size="sm"
          className="flex-row items-center gap-1 rounded-xl"
          disabled={page === 1 || orders.isFetching}
          onPress={() => setPage((p) => p - 1)}>
          <Icon as={ChevronLeft} size={16} />
          <Text className="text-xs font-semibold">Anterior</Text>
        </Button>

        <Text className="text-xs font-semibold text-muted-foreground">Página {page}</Text>

        <Button
          variant="ghost"
          size="sm"
          className="flex-row items-center gap-1 rounded-xl"
          disabled={!orders.data?.meta.hasNextPage || orders.isFetching}
          onPress={() => setPage((p) => p + 1)}>
          <Text className="text-xs font-semibold">Siguiente</Text>
          <Icon as={ChevronRight} size={16} />
        </Button>
      </View>
    </ThemedView>
  );
}
