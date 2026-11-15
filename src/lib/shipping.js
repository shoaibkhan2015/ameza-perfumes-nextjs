import { PAKISTAN_CITIES } from '../data/pakistan-cities.js';

export const normalizeCity = value => String(value ?? '').trim().replace(/\s+/g, ' ');

export function deliveryCityOptions(settings) {
  if (!settings) return [];
  const choices = new Map((settings.allowOtherCities ? PAKISTAN_CITIES : []).map(city => [city.toLowerCase(), city]));
  for (const row of settings.cities) {
    const city = normalizeCity(row.city), key = city.toLowerCase();
    if (row.supported) choices.set(key, city);
    else choices.delete(key);
  }
  return [...choices.values()].sort((a, b) => a.localeCompare(b, 'en'));
}
export function shippingAmount(value) {
  if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') throw new Error('Enter a shipping charge.');
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 9999999 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) throw new Error('Shipping charges must be between 0 and 9,999,999 PKR with at most two decimal places.');
  return amount;
}
export function validateShippingSettings(input) {
  if (!input || typeof input.allowOtherCities !== 'boolean' || !Array.isArray(input.cities) || input.cities.length > 500) throw new Error('Invalid shipping settings.');
  const seen = new Set();
  const cities = input.cities.map(row => {
    const city = normalizeCity(row.city);
    const key = city.toLowerCase();
    if (city.length < 2 || city.length > 80 || !/^[\p{L}\p{M} .'-]+$/u.test(city)) throw new Error('Enter a valid city name (2–80 characters).');
    if (seen.has(key)) throw new Error(`Duplicate city: ${city}.`);
    if (typeof row.supported !== 'boolean') throw new Error('Choose whether the city is supported.');
    seen.add(key);
    return { city, fee: shippingAmount(row.fee), supported: row.supported };
  });
  return { defaultFee: shippingAmount(input.defaultFee), allowOtherCities: input.allowOtherCities, cities };
}
export function calculateShipping(settings, city, subtotal) {
  const name = normalizeCity(city);
  if (name.length < 2 || name.length > 80 || !/^[\p{L}\p{M} .'-]+$/u.test(name)) throw new Error('Enter a valid delivery city.');
  const rate = settings.cities.find(row => row.city.toLowerCase() === name.toLowerCase());
  if (rate ? !rate.supported : !settings.allowOtherCities) throw new Error('Delivery is not available for this city. Please select a supported city.');
  if (!Number.isFinite(subtotal) || subtotal < 0) throw new Error('Invalid order subtotal.');
  return shippingAmount(rate ? rate.fee : settings.defaultFee);
}
