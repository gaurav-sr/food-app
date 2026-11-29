import { useCallback, useEffect, useRef, useState } from 'react';
import { ChefHat, ChevronDown, ClipboardList, Plus, Soup, UserRound, X } from 'lucide-react';

import { API_BASE_URL, FOOD_URL, request } from './api';
import CookPanel from './CookPanel';
import FoodCard from './FoodCard';
import OrderReceipts from './OrderReceipts';
import Profile from './Profile';

const AUTH_URL = `${API_BASE_URL}/auth`;
const EMPTY_TOKENS = [];
const views = { '#community': 'browse', '#my-orders': 'orders', '#kitchen': 'kitchen', '#profile': 'profile' };

function readView() {
  return views[window.location.hash] ?? null;
}

function readSession() {
  try {
    return JSON.parse(sessionStorage.getItem('foodshare-session') ?? localStorage.getItem('foodshare-session') ?? 'null');
  } catch {
    return null;
  }
}

function defaultCutoff() {
  const future = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const local = new Date(future.getTime() - future.getTimezoneOffset() * 60 * 1000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

function readTrackingTokens() {
  try {
    const stored = JSON.parse(localStorage.getItem('foodshare-order-receipts') ?? '{}');
    return stored && typeof stored === 'object' ? stored : {};
  } catch {
    return {};
  }
}

function App() {
  const [session, setSession] = useState(readSession);
  const [authReady, setAuthReady] = useState(false);
  const [selectedView, setSelectedView] = useState(readView);
  const [posts, setPosts] = useState([]);
  const [sharedFoodId] = useState(() => new URLSearchParams(window.location.search).get('food'));
  const [linkedTokens] = useState(() => {
    const token = new URLSearchParams(window.location.search).get('order');
    return token ? [token] : null;
  });
  const [trackingTokens, setTrackingTokens] = useState(readTrackingTokens);
  const [cookProfile, setCookProfile] = useState(null);
  const [cutoffDefaults, setCutoffDefaults] = useState(defaultCutoff);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [feedError, setFeedError] = useState('');
  const [postError, setPostError] = useState('');
  const [authError, setAuthError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [newReceipt, setNewReceipt] = useState(null);
  const [published, setPublished] = useState(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef(null);
  const accountButtonRef = useRef(null);
  const dialogRef = useRef(null);
  const sessionToken = useRef(session?.token);

  function saveSession(currentSession) {
    sessionToken.current = currentSession?.token;
    sessionStorage.removeItem('foodshare-session');
    localStorage.removeItem('foodshare-session');
    if (currentSession) {
      const storage = currentSession.remember ? localStorage : sessionStorage;
      storage.setItem('foodshare-session', JSON.stringify(currentSession));
    }
    setSession(currentSession);
  }

  const onSessionExpired = useCallback((token) => {
    if (sessionToken.current !== token) return;
    saveSession(null);
    setIsFormOpen(false);
    setAuthError('Your session has expired. Please sign in again.');
    window.location.hash = 'kitchen';
  }, []);

  function refreshPosts() {
    setRevision((value) => value + 1);
  }

  useEffect(() => {
    function handleHashChange() {
      setSelectedView(readView());
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    if (!accountMenuOpen) return;

    function closeOutside(event) {
      if (!accountMenuRef.current?.contains(event.target)) setAccountMenuOpen(false);
    }

    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [accountMenuOpen]);

  useEffect(() => {
    if (isFormOpen && session && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [isFormOpen, session]);

  function closePostForm() {
    dialogRef.current?.close();
    setIsFormOpen(false);
  }

  function openPostForm() {
    setCutoffDefaults(defaultCutoff());
    setPostError('');
    setIsFormOpen(true);
  }

  const onCookLoaded = useCallback((token, isCook) => {
    if (sessionToken.current === token) {
      setCookProfile((current) => ({ token, isCook: isCook ?? (current?.token === token && current.isCook) }));
    }
  }, []);

  const receiptScope = session?.user.id ?? 'guest';
  function rememberOrder(token) {
    setTrackingTokens((current) => ({
      ...current,
      [receiptScope]: [...new Set([token, ...(current[receiptScope] ?? [])])],
    }));
  }

  useEffect(() => {
    try {
      localStorage.setItem('foodshare-order-receipts', JSON.stringify(trackingTokens));
    } catch {
      // The tracking link remains available in the order confirmation.
    }
  }, [trackingTokens]);

  useEffect(() => {
    const controller = new AbortController();
    setFeedError('');
    setIsLoading(true);
    const url = sharedFoodId ? `${FOOD_URL}/${encodeURIComponent(sharedFoodId)}` : FOOD_URL;
    request(url, {
      signal: controller.signal,
      fallback: 'Could not load dishes. Check that the API is running and try again.',
      errors: sharedFoodId ? { 400: 'This share link is invalid.', 404: 'This dish is no longer available.' } : {},
    })
      .then((result) => {
        if (!controller.signal.aborted) setPosts(sharedFoodId ? [result] : result);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setPosts([]);
          setFeedError(error instanceof TypeError ? 'Could not reach the API. Try again.' : error.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [sharedFoodId, revision]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!session?.token) {
      setAuthReady(true);
      return;
    }

    fetch(`${AUTH_URL}/me`, { headers: { Authorization: `Bearer ${session.token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error('Your session has expired. Please sign in again.');
        const user = await response.json();
        const currentSession = { ...session, user };
        saveSession(currentSession);
      })
      .catch(() => {
        saveSession(null);
      })
      .finally(() => setAuthReady(true));
  }, []);

  async function handleAuthentication(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      mobileNumber: form.get('mobileNumber').trim(),
      password: form.get('password'),
    };
    if (isRegistering) payload.displayName = form.get('displayName');

    setIsAuthenticating(true);
    setAuthError('');
    try {
      const authenticatedSession = await request(`${AUTH_URL}/${isRegistering ? 'register' : 'login'}`, {
        method: 'POST',
        body: payload,
        fallback: isRegistering ? 'Could not create your account. Try again.' : 'Could not sign in. Try again.',
        errors: {
          400: 'Check the mobile number and password.',
          401: 'The mobile number or password is incorrect.',
          409: 'An account already uses that mobile number. Sign in instead.',
        },
      });
      saveSession({ ...authenticatedSession, remember: form.get('remember') === 'on' });
      setAuthError('');
      if (isRegistering) window.location.hash = 'kitchen';
      else {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        setSelectedView(null);
      }
    } catch (authenticationError) {
      setAuthError(authenticationError.message || 'Please try again.');
    } finally {
      setIsAuthenticating(false);
    }
  }

  async function handleLogout() {
    setAuthError('');
    if (session?.token) {
      try {
        await fetch(`${AUTH_URL}/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.token}` },
        });
      } catch {
        setAuthError('Could not contact the server to end your session. Your local session was cleared.');
      }
    }
    saveSession(null);
    setIsFormOpen(false);
    setPublished(null);
    setNewReceipt(null);
    window.location.hash = 'community';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const cutoff = new Date(`${form.get('cutoffDate')}T${form.get('cutoffTime')}`);
    const servingsPerOrder = Number(form.get('servingsPerOrder'));
    const maxOrders = Number(form.get('maxOrders'));
    if (Number.isNaN(cutoff.getTime()) || cutoff.getTime() <= Date.now()) {
      setPostError('Choose an order cutoff in the future.');
      return;
    }

    setIsSaving(true);
    setPostError('');
    try {
      const newPost = await request(FOOD_URL, {
        method: 'POST',
        token: session.token,
        body: {
          foodName: form.get('foodName').trim(),
          description: form.get('description').trim(),
          servingsPerOrder,
          maxOrders,
          orderAcceptUntil: cutoff.toISOString(),
          price: Number(form.get('price')),
        },
        fallback: 'Could not publish your dish. Check the details and try again.',
        errors: { 400: 'Check the dish details, price, and order cutoff and try again.' },
      });
      if (!sharedFoodId) setPosts((current) => [newPost, ...current]);
      onCookLoaded(session.token, true);
      refreshPosts();
      closePostForm();
      setPublished(newPost);
      window.location.hash = 'kitchen';
    } catch (error) {
      if (error.status === 401) onSessionExpired(session.token);
      else setPostError(error.message);
    } finally {
      setIsSaving(false);
    }
  }

  const cookLoading = session && cookProfile?.token !== session.token;
  const isCook = Boolean(session && !cookLoading && cookProfile?.isCook);
  const defaultView = linkedTokens ? 'orders' : sharedFoodId ? 'browse' : isCook ? 'kitchen' : session ? 'orders' : 'browse';
  const view = selectedView ?? (cookLoading && !sharedFoodId && !linkedTokens ? 'loading' : defaultView);
  const visiblePosts = posts.filter((post) => post.status === 'ACTIVE'
    && post.remainingOrders > 0 && post.orderAcceptUntil && Date.parse(post.orderAcceptUntil) > now);
  const savedTokens = trackingTokens[receiptScope] ?? EMPTY_TOKENS;
  const receiptTokens = linkedTokens && !newReceipt ? linkedTokens : savedTokens;
  const browseLink = sharedFoodId || linkedTokens ? `${window.location.pathname}#community` : '#community';

  return (
    <main>
      <header className="topbar">
        <a className="brand" href={browseLink} aria-label="Good Neighbour home">
          <span className="brand-mark"><Soup size={20} aria-hidden="true" /></span>
          <span>Good Neighbour</span>
        </a>
        {session && (
          <div className="account-menu" ref={accountMenuRef}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setAccountMenuOpen(true);
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse' && document.activeElement?.id !== 'account-profile-link') {
                setAccountMenuOpen(false);
              }
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setAccountMenuOpen(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && accountMenuOpen) {
                setAccountMenuOpen(false);
                accountButtonRef.current?.focus();
              }
            }}>
            <button type="button" className="top-account" ref={accountButtonRef}
              aria-label={`Account options for ${session.user.displayName}`}
              aria-expanded={accountMenuOpen} aria-controls="account-options"
              onClick={() => setAccountMenuOpen((open) => !open)}>
              <span className="account-avatar" aria-hidden="true">{session.user.displayName.slice(0, 1).toUpperCase()}</span>
              <span className="account-name">{session.user.displayName}</span>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            <div className="account-options" id="account-options" hidden={!accountMenuOpen}>
              <a href="#profile" id="account-profile-link" aria-current={view === 'profile' ? 'page' : undefined}
                onClick={() => { accountButtonRef.current?.focus(); setAccountMenuOpen(false); }}>
                <UserRound size={18} aria-hidden="true" /> Profile
              </a>
            </div>
          </div>
        )}
      </header>

      <nav className="app-nav" aria-label="Main navigation">
        <a href={browseLink} aria-current={view === 'browse' ? 'page' : undefined}><Soup size={20} aria-hidden="true" /> Browse</a>
        <a href={linkedTokens ? `${window.location.pathname}#my-orders` : '#my-orders'}
          aria-current={view === 'orders' ? 'page' : undefined}><ClipboardList size={20} aria-hidden="true" /> My orders</a>
        <a href="#kitchen" aria-current={view === 'kitchen' ? 'page' : undefined}><ChefHat size={20} aria-hidden="true" /> Kitchen</a>
      </nav>

      {view === 'loading' && <p className="empty-state" role="status">Opening Good Neighbour…</p>}

      {view === 'browse' && <section className="page" id="community" aria-labelledby="browse-title">
        <header className="page-heading">
          <h1 id="browse-title">{sharedFoodId ? 'Shared dish' : 'On the table today'}</h1>
          <p>{sharedFoodId ? 'Order directly from the cook.' : 'Find food from local cooks. Order with your mobile number.'}</p>
        </header>
        {feedError && <div className="notice" role="alert">{feedError} <button onClick={refreshPosts}>Try again</button></div>}
        {isLoading && visiblePosts.length === 0 ? (
          <p className="empty-state" role="status">Loading dishes…</p>
        ) : feedError ? null : visiblePosts.length === 0 ? (
          <div className="empty-state">
            <p>{sharedFoodId ? 'This dish is closed for orders or sold out.' : 'No dishes are open for orders right now.'}</p>
            {sharedFoodId
              ? <a className="secondary-button" href={browseLink}>Browse other dishes</a>
              : <button className="secondary-button" type="button" onClick={refreshPosts}>Refresh dishes</button>}
          </div>
        ) : (
          <div className="post-grid">
            {visiblePosts.map((post) => (
              <FoodCard key={`${post.id}:${session?.user.id ?? 'guest'}`} post={post}
                session={session} now={now} onSessionExpired={onSessionExpired} onOrderPlaced={(token) => {
                  rememberOrder(token);
                  setNewReceipt(token);
                  refreshPosts();
                  window.location.hash = 'my-orders';
                }} />
            ))}
          </div>
        )}
      </section>}

      {view === 'orders' && <OrderReceipts key={session?.user.id ?? 'guest'} tokens={receiptTokens}
        accountToken={linkedTokens && !newReceipt ? null : session?.token} onSessionExpired={onSessionExpired}
        browseLink={browseLink} justPlaced={Boolean(newReceipt)} />}

      {view === 'kitchen' && !session && authReady && (
        <section className="page auth-page" aria-labelledby="auth-title">
          <header className="page-heading">
            <h1 id="auth-title">Cook for your neighbourhood</h1>
            <p>Post a dish, share its link, and manage orders from your kitchen.</p>
          </header>
          <section className="auth-panel" aria-label="Cook account">
            <div className="segmented">
              <button type="button" aria-pressed={!isRegistering} onClick={() => { setIsRegistering(false); setAuthError(''); }}>Sign in</button>
              <button type="button" aria-pressed={isRegistering} onClick={() => { setIsRegistering(true); setAuthError(''); }}>Create account</button>
            </div>
            <form onSubmit={handleAuthentication}>
              {isRegistering && <>
                <label htmlFor="displayName">Your name</label>
                <input id="displayName" name="displayName" maxLength="70" autoComplete="name" required />
              </>}
              <label htmlFor="mobileNumber">Mobile number</label>
              <input id="mobileNumber" name="mobileNumber" type="tel" minLength="7" maxLength="32" autoComplete="username" required />
              <label htmlFor="password">Password</label>
              <div className="password-field">
                <input id="password" name="password" type={showPassword ? 'text' : 'password'} minLength="8" maxLength="72"
                  autoComplete={isRegistering ? 'new-password' : 'current-password'} required />
                <button type="button" onClick={() => setShowPassword((value) => !value)}>{showPassword ? 'Hide' : 'Show'}</button>
              </div>
              {isRegistering && <p className="field-hint">Use at least 8 characters.</p>}
              <label className="remember-session"><input type="checkbox" name="remember" /> Keep me signed in on this device</label>
              {authError && <p className="form-error" role="alert">{authError}</p>}
              <button className="primary-button submit-button" type="submit" disabled={isAuthenticating}>
                {isAuthenticating ? 'Please wait…' : isRegistering ? 'Create account' : 'Sign in'}
              </button>
            </form>
          </section>
        </section>
      )}

      {authReady && session && <CookPanel key={session.user.id} token={session.token} revision={revision}
        onPostUpdated={refreshPosts} onSessionExpired={onSessionExpired} onCookLoaded={onCookLoaded}
        show={view === 'kitchen'} onPublish={openPostForm} published={published} />}
      {view === 'kitchen' && !authReady && <p className="empty-state" role="status">Opening your kitchen…</p>}

      {view === 'profile' && authReady && (session
        ? <Profile key={session.user.id} session={session} onLogout={handleLogout}
            onSessionExpired={onSessionExpired} onUpdate={(token, user) => {
              if (sessionToken.current === token) saveSession({ ...session, user });
            }} />
        : <div className="empty-state"><p>Sign in to manage your profile.</p><a className="primary-button" href="#kitchen">Sign in</a></div>)}

      {isFormOpen && session && (
        <dialog ref={dialogRef} className="post-modal" aria-labelledby="modal-title" onCancel={(event) => {
          event.preventDefault();
          if (!isSaving) closePostForm();
        }}>
          <div className="modal-heading">
            <h2 id="modal-title">Post a dish</h2>
            <button type="button" className="close-button" aria-label="Close" disabled={isSaving} onClick={closePostForm}>
              <X size={22} aria-hidden="true" />
            </button>
          </div>
          <form onSubmit={handleSubmit}>
              <label htmlFor="foodName">Dish name</label>
              <input id="foodName" name="foodName" maxLength="100" placeholder="e.g. Sunday tomato soup" required autoFocus />
              <label htmlFor="description">Description (optional)</label>
              <textarea id="description" name="description" maxLength="500" placeholder="Ingredients or pickup details" rows="3" />
              <div className="post-field-grid">
                <div>
                  <label htmlFor="servingsPerOrder">Servings per order</label>
                  <input id="servingsPerOrder" name="servingsPerOrder" type="number" defaultValue="1" min="1" max="1000" required />
                </div>
                <div>
                  <label htmlFor="maxOrders">Max orders</label>
                  <input id="maxOrders" name="maxOrders" type="number" min="1" max="1000" placeholder="8" required />
                </div>
                <div>
                  <label htmlFor="cutoffDate">Order cutoff date</label>
                  <input id="cutoffDate" name="cutoffDate" type="date" defaultValue={cutoffDefaults.date} required />
                </div>
                <div>
                  <label htmlFor="cutoffTime">Order cutoff time (local)</label>
                  <input id="cutoffTime" name="cutoffTime" type="time" defaultValue={cutoffDefaults.time} required />
                </div>
                <div>
                  <label htmlFor="price">Price per order (€)</label>
                  <input id="price" name="price" type="number" min="0" max="9999999.99" step="0.01" placeholder="3.50" required />
                </div>
              </div>
              {postError && <p className="form-error" role="alert">{postError}</p>}
              <button className="primary-button submit-button" type="submit" disabled={isSaving}>{isSaving ? 'Posting…' : <><Plus size={17} /> Post for friends</>}</button>
          </form>
        </dialog>
      )}
    </main>
  );
}

export default App;
