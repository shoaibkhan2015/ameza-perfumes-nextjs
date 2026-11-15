import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateShipping, validateShippingSettings, shippingAmount, deliveryCityOptions } from '../src/lib/shipping.js';

test('city dropdown includes major cities and respects admin availability and custom cities', () => {
  const config = { defaultFee: 250, allowOtherCities: true, cities: [
    { city: 'Karachi', fee: 200, supported: false },
    { city: ' quetta ', fee: 350, supported: true },
    { city: 'Custom City', fee: 300, supported: true },
  ] };
  const options = deliveryCityOptions(config);
  for (const city of ['Lahore', 'Islamabad', 'Peshawar', 'Multan', 'Custom City', 'quetta']) assert.ok(options.includes(city));
  assert.ok(!options.includes('Karachi'));
  assert.equal(options.filter(city => city.toLowerCase() === 'quetta').length, 1);
  assert.deepEqual(deliveryCityOptions({ ...config, allowOtherCities: false }), ['Custom City', 'quetta']);
  assert.deepEqual(deliveryCityOptions(null), []);
});

const settings = () => validateShippingSettings({ defaultFee: 250, allowOtherCities: true, cities: [
  { city: 'Quetta', fee: 350, supported: true },
  { city: 'Karachi', fee: 150, supported: true },
  { city: 'Lahore', fee: 200, supported: true },
  { city: 'Islamabad', fee: 225.50, supported: true },
  { city: 'Blocked City', fee: 0, supported: false },
] });

test('city rates, whitespace, case normalization, default and zero charges', () => {
  for (const [city, fee] of [['  QUETTA ', 350], ['Karachi', 150], ['Lahore', 200], ['Islamabad', 225.5], ['Multan', 250]]) {
    assert.equal(calculateShipping(settings(), city, 3000), fee);
  }
  assert.equal(calculateShipping({ ...settings(), defaultFee: 0 }, 'Multan', 1000), 0);
});
test('unsupported cities are blocked at every order value', () => {
  for (const subtotal of [1000, 5000, 6000]) {
    assert.throws(() => calculateShipping(settings(), 'Blocked   City', subtotal), /not available/);
    assert.throws(() => calculateShipping({ ...settings(), allowOtherCities: false }, 'Multan', subtotal), /not available/);
  }
});
test('shipping remains payable at and above Rs 5000, including with coupons', () => {
  assert.equal(calculateShipping(settings(), 'Quetta', 4999), 350);
  assert.equal(calculateShipping(settings(), 'Quetta', 5000), 350);
  assert.equal(calculateShipping(settings(), 'Quetta', 5001), 350);
  assert.equal(calculateShipping(settings(), 'Multan', 10000), 250);
  const subtotal = 5000, discount = 750;
  assert.equal(subtotal - discount + calculateShipping(settings(), 'Quetta', subtotal), 4600);
  assert.equal(3000 - 450 + calculateShipping(settings(), 'Islamabad', 3000), 2775.5);
});
test('invalid, negative, excessive and fractional charges are rejected', () => {
  for (const fee of [-1, '', ' ', null, true, Infinity, NaN, 'invalid', 1.001, 10000000]) {
    assert.throws(() => shippingAmount(fee));
    assert.throws(() => validateShippingSettings({ ...settings(), defaultFee: fee }));
    assert.throws(() => validateShippingSettings({ ...settings(), cities: [{ city: 'Quetta', fee, supported: true }] }));
  }
  assert.equal(shippingAmount('225.50'), 225.5);
});
test('duplicates and invalid cities cannot be saved or used at checkout', () => {
  assert.throws(() => validateShippingSettings({ ...settings(), cities: [...settings().cities, { city: ' quetta ', fee: 200, supported: true }] }), /Duplicate/);
  for (const city of ['', 'x', '123', '<script>', 'a'.repeat(81)]) {
    assert.throws(() => calculateShipping(settings(), city, 1000));
    assert.throws(() => validateShippingSettings({ ...settings(), cities: [{ city, fee: 250, supported: true }] }));
  }
});
