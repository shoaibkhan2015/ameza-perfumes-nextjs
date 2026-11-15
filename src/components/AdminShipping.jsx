'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { validateShippingSettings } from '../lib/shipping.js';

export default function AdminShipping() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function load() {
    setLoading(true); setError('');
    try {
      const { data, error: readError } = await supabase.rpc('get_shipping_settings');
      if (readError || !data) throw new Error('Could not load shipping settings. Ensure supabase/shipping.sql has been applied.');
      setSettings(validateShippingSettings(data));
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  const change = next => { setSettings(next); setNotice(''); };
  const updateCity = (index, patch) => change({ ...settings, cities: settings.cities.map((row, i) => i === index ? { ...row, ...patch } : row) });
  async function save(event) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const valid = validateShippingSettings(settings);
      const { error: saveError } = await supabase.rpc('admin_save_shipping', { p_default_fee: valid.defaultFee, p_allow_other_cities: valid.allowOtherCities, p_cities: valid.cities });
      if (saveError) throw saveError;
      setSettings(valid); setNotice('Shipping settings saved. New orders will use these rates.');
    } catch (err) {
      setError(/DELETE requires a WHERE clause/i.test(err.message)
        ? 'The shipping database function needs updating. Re-run supabase/shipping.sql in the Supabase SQL Editor, then save again. Your entered rates have been kept.'
        : err.message);
    }
    finally { setSaving(false); }
  }
  return <section className="admin-panel admin-content-editor">
    <div className="admin-panel__heading"><div><p className="admin-eyebrow">Delivery</p><h2>Shipping Settings</h2><p className="admin-muted">Set delivery charges in PKR. Shipping is charged at the configured city or default rate regardless of order value. Unsupported cities cannot order.</p></div></div>
    {error && <p className="admin-alert admin-alert--error" role="alert">{error}</p>}
    {notice && <p className="admin-alert admin-alert--success" role="status">{notice}</p>}
    {loading ? <p role="status">Loading shipping settings…</p> : !settings ? <button className="admin-button" onClick={load}>Retry</button> :
      <form onSubmit={save} className="admin-content-form admin-shipping-form"><fieldset disabled={saving} style={{ border: 0, padding: 0, minWidth: 0 }}>
        <div className="admin-content-group">
        <label>Default shipping charge (PKR)<input type="number" min="0" max="9999999" step="0.01" required value={settings.defaultFee} onChange={e => change({ ...settings, defaultFee: e.target.value })} /></label>
        <label className="admin-checkbox"><input type="checkbox" checked={settings.allowOtherCities} onChange={e => change({ ...settings, allowOtherCities: e.target.checked })} />Deliver to other cities at the default rate</label>
        <p className="admin-muted">Turn this off to deliver only to listed supported cities. Removing a city makes it follow the default rule; mark it unsupported to block delivery explicitly.</p>
        </div>
        {settings.cities.map((row, index) => <div className="admin-content-group" key={index}>
          <div className="admin-fields-row"><label>City<input required maxLength={80} value={row.city} onChange={e => updateCity(index, { city: e.target.value })} /></label>
          <label>Shipping charge (PKR)<input type="number" min="0" max="9999999" step="0.01" required value={row.fee} onChange={e => updateCity(index, { fee: e.target.value })} /></label></div>
          <label className="admin-checkbox"><input type="checkbox" checked={row.supported} onChange={e => updateCity(index, { supported: e.target.checked })} />Delivery supported</label>
          <button className="admin-text-button admin-text-button--danger" type="button" onClick={() => change({ ...settings, cities: settings.cities.filter((_, i) => i !== index) })}>Remove city</button>
        </div>)}
        <div className="admin-header__actions"><button className="admin-button admin-button--quiet" type="button" disabled={settings.cities.length >= 500} onClick={() => change({ ...settings, cities: [...settings.cities, { city: '', fee: settings.defaultFee, supported: true }] })}>Add city</button>
        <button className="admin-button" type="submit">{saving ? 'Saving…' : 'Save shipping settings'}</button></div>
      </fieldset></form>}
  </section>;
}
