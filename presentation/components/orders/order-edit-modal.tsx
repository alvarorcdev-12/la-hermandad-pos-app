import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DebounceSearchInput } from '@/presentation/components/shared/debounce-search-input';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { ActionBottomSheet } from '@/presentation/components/shared/action-bottom-sheet';
import { getCustomersPaginationAction } from '@/actions/customers/get-customers-pagination.action';
import { useProducts } from '@/presentation/hooks/products/use-products';
import type { Order, Item } from '@/domain/entities/order.entity';
import type {
  OrderEdit,
  UpdateOrderPayload,
} from '@/infrastructure/interfaces/payload/edit-order-payload.interface';
import { Formatter } from '@/utils/formatter';

type Form =
  { type: 'menu' | 'data' | 'discount' | 'add' } | { type: 'quantity' | 'remove'; item: Item };
interface Props {
  order: Order;
  userId: string;
  busy: boolean;
  needsReload: boolean;
  error: string;
  onClose: () => void;
  onReload: () => void;
  onSave: (edit: OrderEdit) => void;
}

function ProductSearch({
  order,
  disabled,
  onPick,
}: {
  order: Order;
  disabled: boolean;
  onPick: (id: string) => void;
}) {
  const [q, setQuery] = useState('');
  const { data, isLoading, isError, refetch } = useProducts({ q, limit: 20 });
  return (
    <>
      <DebounceSearchInput placeholder="Buscar producto" onValueChange={setQuery} />
      {isLoading && <Text>Buscando productos…</Text>}
      {isError && (
        <Button variant="outline" onPress={() => refetch()}>
          <Text>Reintentar búsqueda</Text>
        </Button>
      )}
      {data?.length === 0 && <Text>Sin coincidencias</Text>}
      {data?.map((product) => {
        const exists = order.items.some((item) => item.productId === product.id);
        return (
          <Button
            key={product.id}
            variant="outline"
            disabled={
              disabled || exists || (product.trackInventory && product.inventoryQuantity < 1)
            }
            onPress={() => onPick(product.id)}>
            <Text>
              {product.title} · {exists ? 'Ya agregado' : Formatter.currency(product.price)}
            </Text>
          </Button>
        );
      })}
    </>
  );
}

function CustomerSearch({
  userId,
  onPick,
}: {
  userId: string;
  onPick: (customer: { id: string; displayName: string }) => void;
}) {
  const [q, setQuery] = useState('');
  const query = useQuery({
    queryKey: ['customers', userId, { q, limit: 15 }],
    queryFn: () => getCustomersPaginationAction({ q, limit: 15 }),
  });
  return (
    <>
      <DebounceSearchInput placeholder="Buscar cliente" onValueChange={setQuery} />
      {query.isLoading && <Text>Buscando clientes…</Text>}
      {query.isError && (
        <Button onPress={() => query.refetch()}>
          <Text>Reintentar búsqueda</Text>
        </Button>
      )}
      {query.data?.length === 0 && <Text>Sin coincidencias</Text>}
      {query.data?.map((customer) => (
        <Button variant="outline" key={customer.id} onPress={() => onPick(customer)}>
          <Text>{customer.displayName}</Text>
        </Button>
      ))}
    </>
  );
}

export function OrderEditModal({
  order,
  userId,
  busy,
  needsReload,
  error,
  onClose,
  onReload,
  onSave,
}: Props) {
  const insets = useSafeAreaInsets();
  const [form, setForm] = useState<Form>({ type: 'menu' });
  const [original] = useState(order);
  const [customer, setCustomer] = useState(
    original.customer
      ? {
          id: original.customer.id,
          displayName: [original.customer.firstName, original.customer.lastName]
            .filter(Boolean)
            .join(' '),
        }
      : null
  );
  const [chooseCustomer, setChooseCustomer] = useState(false);
  const [email, setEmail] = useState(original.email ?? '');
  const [phone, setPhone] = useState(original.phone ?? '');
  const [note, setNote] = useState(original.note ?? '');
  const [amount, setAmount] = useState(original.discountAmount ?? '0');
  const [reason, setReason] = useState(original.discountReason ?? '');
  const [quantity, setQuantity] = useState('');
  const locked = busy || needsReload;
  const changes: UpdateOrderPayload = {};
  if (form.type === 'data') {
    if (customer?.id !== original.customer?.id) changes.customerId = customer?.id ?? null;
    for (const [key, value] of [
      ['email', email],
      ['phone', phone],
      ['note', note],
    ] as const) {
      if (value !== (original[key] ?? '')) changes[key] = value.trim() || null;
    }
  } else if (form.type === 'discount') {
    if (Number(amount.replace(',', '.')) !== Number(original.discountAmount))
      changes.discountAmount = Number(amount.replace(',', '.'));
    if (reason !== (original.discountReason ?? '')) changes.discountReason = reason.trim() || null;
  }
  const validQuantity =
    /^\d+$/.test(quantity) && Number(quantity) > 0 && Number(quantity) <= 2147483647;
  const validDiscount = /^\d+([.,]\d{1,2})?$/.test(amount);
  const title = {
    menu: 'Editar pedido',
    data: 'Datos del pedido',
    discount: 'Editar descuento',
    add: 'Agregar una unidad',
    quantity: 'Cambiar cantidad',
    remove: 'Quitar producto',
  }[form.type];

  const heading = `${title} · #${order.number}`;
  const fields = (
    <>
      {!!error && (
        <Text accessibilityRole="alert" className="text-destructive">
          {error}
        </Text>
      )}
      {needsReload && (
        <Button disabled={busy} onPress={onReload}>
          <Text>Recargar pedido</Text>
        </Button>
      )}
      {form.type === 'menu' && (
        <>
          <Button variant="outline" onPress={() => setForm({ type: 'data' })}>
            <Text>Editar datos</Text>
          </Button>
          <Button variant="outline" onPress={() => setForm({ type: 'discount' })}>
            <Text>Editar descuento</Text>
          </Button>
          <Button variant="outline" onPress={() => setForm({ type: 'add' })}>
            <Text>Agregar producto</Text>
          </Button>
          {order.items.map((item) => (
            <View key={item.id} className="gap-2 border-t border-border pt-3">
              <Text>
                {item.title} · {item.quantity} × {Formatter.currency(item.unitPrice)}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                <Button
                  variant="outline"
                  onPress={() => {
                    setQuantity(String(item.quantity));
                    setForm({ type: 'quantity', item });
                  }}>
                  <Text>Cambiar cantidad</Text>
                </Button>
                <Button variant="ghost" onPress={() => setForm({ type: 'remove', item })}>
                  <Text className="text-destructive">Quitar</Text>
                </Button>
              </View>
            </View>
          ))}
        </>
      )}
      {form.type === 'data' && (
        <>
          <Text>Cliente · {customer?.displayName ?? 'Sin cliente'}</Text>
          <Button
            variant="outline"
            disabled={locked}
            onPress={() => setChooseCustomer(!chooseCustomer)}>
            <Text>{chooseCustomer ? 'Cerrar búsqueda' : 'Elegir cliente'}</Text>
          </Button>
          {chooseCustomer && !locked && (
            <CustomerSearch
              userId={userId}
              onPick={(value) => {
                setCustomer(value);
                setChooseCustomer(false);
              }}
            />
          )}
          {customer && (
            <Button variant="ghost" disabled={locked} onPress={() => setCustomer(null)}>
              <Text>Quitar cliente</Text>
            </Button>
          )}
          <Text>Correo</Text>
          <Input
            accessibilityLabel="Correo"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            editable={!locked}
            onChangeText={setEmail}
          />
          <Text>Teléfono</Text>
          <Input
            accessibilityLabel="Teléfono"
            keyboardType="phone-pad"
            value={phone}
            editable={!locked}
            onChangeText={setPhone}
          />
          <Text>Nota</Text>
          <Input
            accessibilityLabel="Nota"
            value={note}
            multiline
            editable={!locked}
            onChangeText={setNote}
          />
        </>
      )}
      {form.type === 'discount' && (
        <>
          <Text>Descuento (Bs)</Text>
          <Input
            accessibilityLabel="Descuento"
            keyboardType="decimal-pad"
            value={amount}
            editable={!locked}
            onChangeText={setAmount}
          />
          <Text>Motivo del descuento</Text>
          <Input
            accessibilityLabel="Motivo del descuento"
            value={reason}
            maxLength={250}
            editable={!locked}
            onChangeText={setReason}
          />
        </>
      )}
      {form.type === 'add' && (
        <ProductSearch
          order={order}
          disabled={locked}
          onPick={(id) => onSave({ type: 'add', productIds: [id] })}
        />
      )}
      {form.type === 'quantity' && (
        <>
          <Text>Cantidad final · {form.item.title}</Text>
          <Input
            accessibilityLabel="Cantidad final"
            keyboardType="number-pad"
            value={quantity}
            editable={!locked}
            onChangeText={setQuantity}
          />
          <Button
            disabled={locked || !validQuantity || Number(quantity) === form.item.quantity}
            onPress={() =>
              onSave({ type: 'quantity', itemId: form.item.id, quantity: Number(quantity) })
            }>
            <Text>Guardar cantidad</Text>
          </Button>
        </>
      )}
      {form.type === 'remove' && (
        <>
          <Text>
            ¿Quitar {form.item.title} del pedido? Se repondrán las unidades con inventario
            controlado.
          </Text>
          <Button
            variant="destructive"
            disabled={locked}
            onPress={() => onSave({ type: 'quantity', itemId: form.item.id, quantity: 0 })}>
            <Text>Confirmar retiro</Text>
          </Button>
        </>
      )}
      {(form.type === 'data' || form.type === 'discount') && (
        <Button
          disabled={
            locked || !Object.keys(changes).length || (form.type === 'discount' && !validDiscount)
          }
          onPress={() => onSave({ type: 'update', changes })}>
          <Text>{form.type === 'data' ? 'Guardar datos' : 'Guardar descuento'}</Text>
        </Button>
      )}
      <Button variant="outline" disabled={busy} onPress={onClose}>
        <Text>Volver</Text>
      </Button>
    </>
  );
  if (form.type === 'menu' || form.type === 'remove') {
    return (
      <ActionBottomSheet visible title={heading} onClose={onClose}>
        {fields}
      </ActionBottomSheet>
    );
  }
  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
      <KeyboardAvoidingView
        className="flex-1 bg-background"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        style={{
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="mx-auto w-full max-w-lg gap-4 p-5">
          <Text accessibilityRole="header" className="text-xl font-semibold">
            {heading}
          </Text>
          {fields}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
