import { useState } from 'react';
import { API_BASE_URL, request } from './api';

export default function Profile({ session, onUpdate, onSessionExpired, onLogout }) {
  const { user, token } = session;
  const [email, setEmail] = useState(user.email ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function saveEmail(event) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const updatedUser = await request(`${API_BASE_URL}/auth/me`, {
        method: 'PATCH',
        token,
        body: { email: email.trim() },
        fallback: 'Could not save your email. Try again.',
        errors: { 400: 'Enter a valid email address.', 409: 'That email address is already in use.' },
      });
      setEmail(updatedUser.email);
      onUpdate(token, updatedUser);
      setMessage('Email saved.');
    } catch (error) {
      if (error.status === 401) onSessionExpired(token);
      else setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page" id="profile" aria-labelledby="profile-title">
      <header className="page-heading"><h1 id="profile-title">My profile</h1></header>
      <div className="auth-panel">
        <p><strong>{user.displayName}</strong><br />{user.mobileNumber}</p>
        <form onSubmit={saveEmail}>
          <label htmlFor="profile-email">Email address</label>
          <input id="profile-email" type="email" autoComplete="email" maxLength="254"
            value={email} onChange={(event) => setEmail(event.target.value)} required />
          <button className="primary-button" type="submit" disabled={saving}>
            {saving ? 'Saving…' : user.email ? 'Update email' : 'Add email'}
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <button type="button" className="secondary-button" onClick={onLogout}>Sign out</button>
      </div>
    </section>
  );
}
