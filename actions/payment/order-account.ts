import { isAxiosError } from 'axios';
import * as SecureStore from 'expo-secure-store';
import { getOrderByIdAction } from '@/actions/orders/get-order-by-id.action';
import { addPaymentAction } from './add-payment.action';
import type { OrderDB } from '@/infrastructure/interfaces/orders-response.interface';
import type { AddPaymentPayload } from '@/infrastructure/interfaces/payload/add-payment-payload.interface';
import { moneyCents, type SavedPayment } from '@/presentation/hooks/payments/checkout-flow';

type Receipts = {
  payments: SavedPayment[];
  remaining: number | null;
  version: string | null;
  sending: boolean;
};

const emptyReceipts = (): Receipts => ({
  payments: [],
  remaining: null,
  version: null,
  sending: false,
});
const storageKey = (user: string, id: string) => `order-payments.${user}.${id}`;
const inFlight = new Set<string>();

export class PaymentNotSentError extends Error {}

async function readReceipts(user: string, id: string): Promise<Receipts> {
  const saved = await SecureStore.getItemAsync(storageKey(user, id));
  return saved ? JSON.parse(saved) : emptyReceipts();
}

function account(order: OrderDB, receipts: Receipts) {
  let remaining = null;
  if (order.status === 'CANCELLED' || order.financialStatus === 'PAID') remaining = 0;
  else if (!receipts.sending) {
    if (order.financialStatus === 'PENDING' && !receipts.payments.length)
      remaining = moneyCents(order.totalPrice);
    else if (
      order.financialStatus === 'PARTIALLY_PAID' &&
      receipts.version &&
      receipts.version === order.updateAt
    )
      remaining = receipts.remaining;
  }
  return { order, remaining, payments: receipts.payments, uncertain: receipts.sending };
}

export async function localOrderAccount(user: string, order: OrderDB) {
  return account(order, await readReceipts(user, order.id));
}

export async function getOrderAccount(user: string, id: string, token: string) {
  const order = await getOrderByIdAction(id, token);
  return localOrderAccount(user, order);
}

export async function payOrder(
  user: string,
  token: string,
  payload: AddPaymentPayload,
  expectedRemaining: number
) {
  const key = storageKey(user, payload.orderId);
  if (inFlight.has(key)) throw new PaymentNotSentError('Ya se está registrando un abono.');
  inFlight.add(key);
  let sent = false;
  try {
    const before = await readReceipts(user, payload.orderId);
    const order = await getOrderByIdAction(payload.orderId, token);
    const { remaining } = account(order, before);
    const amount = moneyCents(String(payload.amount));
    if (
      order.status !== 'OPEN' ||
      before.sending ||
      remaining === null ||
      remaining !== expectedRemaining ||
      amount <= 0 ||
      amount > remaining
    )
      throw new Error('Revisa el estado y el saldo actualizado antes de cobrar.');
    const save = (value: Receipts) => SecureStore.setItemAsync(key, JSON.stringify(value));
    // Guardar antes de enviar también cubre el cierre de Android durante el POST.
    await save({ ...before, sending: true });
    let response;
    try {
      sent = true;
      response = await addPaymentAction(payload, token);
    } catch (error) {
      if (
        isAxiosError(error) &&
        [400, 401, 403, 404, 409, 422, 429].includes(error.response?.status ?? 0)
      )
        await save(before);
      throw error;
    }
    const balance = moneyCents(response.remainingBalance);
    if (
      moneyCents(response.amount) !== amount ||
      response.method !== payload.method ||
      balance > remaining - amount
    )
      throw new Error('El recibo del pago requiere verificación.');
    const confirmed: Receipts = {
      remaining: balance,
      payments: [...before.payments, { amount, method: payload.method === 'CASH' ? 'cash' : 'qr' }],
      sending: false,
      version: null,
    };
    await save(confirmed);
    // Aun si falla la lectura, el recibo ya confirma el abono.
    const updated = await getOrderByIdAction(order.id, token).catch(() => null);
    if (
      updated &&
      balance === remaining - amount &&
      updated.totalPrice === order.totalPrice &&
      updated.financialStatus === (balance === 0 ? 'PAID' : 'PARTIALLY_PAID')
    )
      await save({ ...confirmed, version: updated.updateAt });
    return response;
  } catch (error) {
    if (!sent)
      throw new PaymentNotSentError(
        error instanceof Error ? error.message : 'No se pudo preparar el abono.'
      );
    throw error;
  } finally {
    inFlight.delete(key);
  }
}
