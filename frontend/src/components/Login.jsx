import React, { useState } from 'react';
import { createTenant } from '../api';

export default function Login({ onAuthenticated, pushToast }) {
  const [apiKey, setApiKey] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const useKey = (e) => {
    e.preventDefault();
    if (!apiKey.trim()) return;
    onAuthenticated(apiKey.trim());
  };

  const createDemo = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      pushToast('Give your workspace a name first.', 'error');
      return;
    }
    setBusy(true);
    try {
      const tenant = await createTenant(name.trim(), 'pro');
      pushToast(`Workspace "${tenant.name}" created.`, 'success');
      onAuthenticated(tenant.apiKey);
    } catch (err) {
      pushToast(err?.response?.data?.error || 'Could not reach the API.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card glass">
        <div className="auth-card__brand">
          <span className="brand-dot" />
          Workflow Canvas
        </div>
        <p className="auth-card__tagline">
          Multi-tenant distributed workflow &amp; saga orchestration engine.
        </p>

        <div className="auth-card__section">
          <label className="field">
            <span>Have an API key?</span>
            <input
              className="mono"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="tk_live_..."
            />
          </label>
          <button className="btn btn--primary" onClick={useKey}>
            Enter workspace
          </button>
        </div>

        <div className="auth-card__divider">or</div>

        <div className="auth-card__section">
          <label className="field">
            <span>New here? Name a workspace</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Acme Logistics"
            />
          </label>
          <button className="btn btn--ghost" onClick={createDemo} disabled={busy}>
            {busy ? 'Creating…' : 'Create workspace & get a key'}
          </button>
        </div>
      </div>
    </div>
  );
}
