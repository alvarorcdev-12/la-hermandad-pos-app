const assert = require('node:assert/strict');
const { test } = require('node:test');
const load = require('./load-typescript.cjs');

test('editar un pedido guardado conserva el contrato de cada operación', async () => {
  const calls = [];
  const serverOrder = { id: 'original', number: 101 };
  const request = method => async (path, body) => {
    calls.push([method, path, body]);
    return { data: serverOrder };
  };
  const { editOrderAction } = load('actions/orders/edit-order.action.ts', {
    '@/infrastructure/api/la-hermandad-api': {
      laHermandadApi: { post: request('POST'), patch: request('PATCH') },
    },
  });
  for (const edit of [
    { type: 'update', changes: { note: 'Retirar en caja' } },
    { type: 'update', changes: { customerId: null } },
    { type: 'update', changes: { discountAmount: 0 } },
    { type: 'quantity', itemId: 'linea', quantity: 3 },
    { type: 'quantity', itemId: 'linea', quantity: 0 },
    { type: 'add', productIds: ['producto'] },
  ]) assert.equal(await editOrderAction(serverOrder.id, edit), serverOrder);
  assert.deepEqual(calls, [
    ['PATCH', '/orders/original', { note: 'Retirar en caja' }],
    ['PATCH', '/orders/original', { customerId: null }],
    ['PATCH', '/orders/original', { discountAmount: 0 }],
    ['PATCH', '/orders/original/items/linea', { quantity: 3, restock: true }],
    ['PATCH', '/orders/original/items/linea', { quantity: 0, restock: true }],
    ['POST', '/orders/original/items', { productIds: ['producto'] }],
  ]);
});
