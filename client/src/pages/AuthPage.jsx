import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../services/api.js';
import { useApp } from '../context/AppContext.jsx';

export function AuthPage() {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { setSession, notify } = useApp();
  const navigate = useNavigate();

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({ name, email, password });

      setSession(res.token, res.user);
      notify('Welcome', `Signed in as ${res.user.name}.`);
      navigate(res.user.role === 'admin' ? '/admin' : '/');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Authentication failed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fd-panel" style={{ maxWidth: 440, margin: '24px auto' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 18 }}>
        <button
          type="button"
          className={`fd-btn ${mode === 'login' ? 'fd-btn-primary' : 'fd-btn-secondary'}`}
          onClick={() => {
            setMode('login');
            setError('');
          }}
        >
          Sign In
        </button>
        <button
          type="button"
          className={`fd-btn ${mode === 'register' ? 'fd-btn-primary' : 'fd-btn-secondary'}`}
          onClick={() => {
            setMode('register');
            setError('');
          }}
        >
          Register
        </button>
      </div>

      <h2 style={{ margin: '0 0 6px' }}>
        {mode === 'login' ? 'Sign In to FlashDrop' : 'Create Customer Account'}
      </h2>
      <p style={{ margin: '0 0 16px', fontSize: 13, color: '#475569' }}>
        {mode === 'login'
          ? 'Log in with your customer or administrator credentials.'
          : 'Register to reserve flash sale inventory and track orders.'}
      </p>

      {error ? (
        <div className="fd-alert-err" style={{ marginBottom: 12 }}>
          {error}
        </div>
      ) : null}

      <form className="fd-form" onSubmit={handleSubmit}>
        {mode === 'register' ? (
          <div className="fd-field">
            <label htmlFor="auth-name">Full Name</label>
            <input
              id="auth-name"
              type="text"
              required
              className="fd-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        ) : null}

        <div className="fd-field">
          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            type="email"
            required
            className="fd-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="fd-field">
          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            required
            className="fd-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <button type="submit" className="fd-btn fd-btn-primary" disabled={submitting}>
          {submitting
            ? 'Submitting…'
            : mode === 'login'
            ? 'Sign In'
            : 'Create Account'}
        </button>
      </form>
    </div>
  );
}
