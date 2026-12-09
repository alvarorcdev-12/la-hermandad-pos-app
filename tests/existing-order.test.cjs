const assert = require('node:assert/strict');
const { test } = require('node:test');
const load = require('./load-typescript.cjs');
const flow = load('presentation/hooks/payments/checkout-flow.ts');

function fixture() {
  const requests = [];
  const payments = [];
  const storage = new Map();
  let order;
  let loseResponse = false;
  const api = {
    get: async path => {
      requests.push(['GET', path]);
      assert.equal(path, '/orders/original');
      return { data: { ...order } };
    },
    post: async (path, body) => {
      requests.push(['POST', path]);
      if (path === '/orders') {
        assert.equal(order, undefined);
        order = { id: 'original', number: 101, totalPrice: '15', status: 'OPEN', financialStatus: 'PENDING', updateAt: 'v1' };
        return { data: { ...order } };
      }
      assert.equal(path, '/orders/original/payment');
      payments.push(body);
      const remaining = 15 - payments.reduce((sum, payment) => sum + payment.amount, 0);
      Object.assign(order, {
        financialStatus: remaining ? 'PARTIALLY_PAID' : 'PAID',
        status: remaining ? 'OPEN' : 'CLOSED',
        updateAt: 'v' + (payments.length + 1),
      });
      if (loseResponse) throw new Error('timeout');
      return { data: { amount: String(body.amount), method: body.method, remainingBalance: String(remaining) } };
    },
  };
  const mocks = { '@/infrastructure/api/la-hermandad-api': { laHermandadApi: api } };
  const detail = load('actions/orders/get-order-by-id.action.ts', mocks);
  const reopen = () => load('actions/payment/order-account.ts', {
    'expo-secure-store': {
      getItemAsync: async key => storage.get(key) ?? null,
      setItemAsync: async (key, value) => storage.set(key, value),
    },
    '@/actions/orders/get-order-by-id.action': detail,
    './add-payment.action': load('actions/payment/add-payment.action.ts', mocks),
    '@/presentation/hooks/payments/checkout-flow': flow,
  });
  const save = async () => {
    let state = flow.emptyCheckout();
    await flow.runCheckout({
      read: () => state, write: next => { state = next; }, isCurrent: () => true,
      create: load('actions/orders/create-order.action.ts', mocks).createOrderAction,
      getOrder: detail.getOrderByIdAction, isDefiniteRejection: () => false,
    }, { items: [{ productId: 'p', quantity: 1 }] }, { type: 'unpaid' });
    return state.order;
  };
  return { requests, payments, reopen, save, timeout: () => { loseResponse = true; }, changeVersion: () => { order.updateAt += '-changed'; } };
}
const pay = (app, id, amount, method, balance) =>
  app.payOrder('cashier', 'token', { orderId: id, amount, method }, balance);

test('pedido #101 de Bs 15: guardar, abonar 5, reiniciar y completar 10 por QR', async () => {
  const f = fixture();
  const original = await f.save();
  let app = f.reopen();
  const open = () => app.getOrderAccount('cashier', original.id, 'token');
  assert.equal((await open()).remaining, 1500);
  await pay(app, original.id, 5, 'CASH', 1500);
  assert.equal((await open()).remaining, 1000);
  app = f.reopen();
  assert.equal((await open()).order.number, original.number);
  assert.equal((await open()).remaining, 1000);
  await pay(app, original.id, 10, 'QR', 1000);
  const final = await open();
  assert.equal(final.order.id, original.id);
  assert.equal(final.order.financialStatus, 'PAID');
  assert.equal(final.remaining, 0);
  assert.deepEqual(final.payments, [{ method: 'cash', amount: 500 }, { method: 'qr', amount: 1000 }]);
  assert.deepEqual(f.requests.filter(([method]) => method === 'POST').map(([,path]) => path),
    ['/orders', '/orders/original/payment', '/orders/original/payment']);
});

test('doble toque y respuesta perdida bloquean otro POST incluso al reiniciar', async () => {
  const f = fixture();
  const { id } = await f.save();
  const app = f.reopen();
  f.timeout();
  const results = await Promise.allSettled([pay(app, id, 5, 'CASH', 1500), pay(app, id, 5, 'CASH', 1500)]);
  assert.ok(results.every(result => result.status === 'rejected'));
  const restarted = f.reopen();
  const fresh = await restarted.getOrderAccount('cashier', id, 'token');
  assert.equal(fresh.uncertain, true);
  assert.equal(fresh.remaining, null);
  await assert.rejects(pay(restarted, id, 5, 'CASH', 1500));
  assert.equal(f.payments.length, 1);
});

test('un parcial externo o modificado exige verificar los abonos', async () => {
  const f = fixture();
  const { id } = await f.save();
  const app = f.reopen();
  await pay(app, id, 5, 'CASH', 1500);
  assert.equal((await app.getOrderAccount('other', id, 'token')).remaining, null);
  f.changeVersion();
  assert.equal((await app.getOrderAccount('cashier', id, 'token')).remaining, null);
  await assert.rejects(pay(app, id, 5, 'CASH', 1000));
  assert.equal(f.payments.length, 1);
});
