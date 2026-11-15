import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

test('order API computes city rates and ignores forged totals for COD and wallets', async () => {
  let saved, unavailable = false;
  const settings = { defaultFee: 250, allowOtherCities: true, cities: [{ city: 'Quetta', fee: 350, supported: true }, { city: 'Karachi', fee: 150, supported: true }, { city: 'Blocked City', fee: 0, supported: false }] };
  const fixtures = {
    store: {
      getShippingSettings: async () => { if (unavailable) throw new Error('Database unavailable'); return settings; },
      getDiscount: async () => ({ code: 'SAVE', active: true, minSubtotal: 0, percent: 10 }),
      createOrder: async order => { saved = order; return { id: 'test-order', ...order }; },
    },
    catalog: async () => ({ products: [{ id: 'p1', handle: 'test', title: 'Perfume', variants: [{ id: 'v1', price: 1000, inventory: 100, available: true }] }] }),
  };
  globalThis.__shippingApiFixtures = fixtures;
  const hooks = registerHooks({
    resolve(specifier, context, next) { return next(specifier === 'next/server' ? 'next/server.js' : specifier, context); },
    load(url, context, next) {
      const sources = {
        '/server/store/index.js': 'export const store = globalThis.__shippingApiFixtures.store; export const storeName = "test";',
        '/server/lib/catalog.js': 'export const catalog = globalThis.__shippingApiFixtures.catalog; export const findCollection = () => {}; export const SORTS = []; export const sortProducts = () => {}; export const searchProducts = () => {};',
        '/server/lib/order-notification.js': 'export const sendNewOrderNotification = async () => {};',
        '/server/lib/payment-methods.js': 'export const isPaymentMethodAvailable = () => true; export const paymentMethods = () => ({});',
      };
      for (const [suffix, source] of Object.entries(sources)) if (url.endsWith(suffix)) return { format: 'module', shortCircuit: true, source };
      return next(url, context);
    },
  });
  const oldThreshold = process.env.FREE_SHIPPING_OVER;
  process.env.FREE_SHIPPING_OVER = '5000';
  try {
    const { createOrder, getShipping } = await import('../src/server/api.js');
    const order = async (city, quantity = 3, paymentMethod = 'cod', extra = {}) => {
      saved = undefined;
      return createOrder(new Request('https://ameza.example/api/orders', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': crypto.randomUUID() },
        body: JSON.stringify({ email: 'test@example.com', phone: '03001234567', address: { firstName: 'Test', address1: 'Test street', city }, lines: [{ variantId: 'v1', quantity }], paymentMethod, paymentReference: 'wallet-ref', shipping: 0, total: 1, ...extra }),
      }));
    };
    for (const method of ['cod', 'jazzcash', 'easypaisa']) {
      const response = await order(' quetta ', 3, method, { code: 'SAVE' });
      assert.equal(response.status, 201);
      assert.equal(saved.shipping, 350);
      assert.equal(saved.total, 3050);
      assert.equal(saved.shippingAddress.city, 'Quetta');
      assert.equal(saved.paymentMethod, method);
    }
    assert.equal((await order('Karachi')).status, 201);
    assert.equal(saved.total, 3150);
    assert.equal((await order('Multan')).status, 201);
    assert.equal(saved.shipping, 250);
    assert.equal((await order('Quetta', 5, 'cod', { code: 'SAVE' })).status, 201);
    assert.equal(saved.shipping, 350);
    assert.equal(saved.total, 4850);
    assert.equal((await order('Blocked City', 6)).status, 400);
    assert.equal(saved, undefined);
    settings.allowOtherCities = false;
    assert.equal((await order('Multan')).status, 400);
    assert.equal(saved, undefined);
    settings.cities[0].fee = 425;
    assert.equal((await order('Quetta')).status, 201);
    assert.equal(saved.shipping, 425);
    const config = await getShipping();
    assert.equal(config.headers.get('cache-control'), 'no-store');
    unavailable = true;
    assert.equal((await order('Quetta')).status, 503);
    assert.equal(saved, undefined);
  } finally {
    hooks.deregister(); delete globalThis.__shippingApiFixtures;
    if (oldThreshold === undefined) delete process.env.FREE_SHIPPING_OVER; else process.env.FREE_SHIPPING_OVER = oldThreshold;
  }
});
