import { useCallback, useEffect, useRef, useState } from 'react';
import { ChefHat, ClipboardList, LogOut, Plus, Soup, UserRound } from 'lucide-react';

import { Button, Col, Container, Dropdown, Form, Modal, Nav, Row } from 'react-bootstrap';
import { API_BASE_URL, FOOD_URL, request } from './api';
import CookPanel from './CookPanel';
import BrowsePage from './BrowsePage';
import OrderReceipts from './OrderReceipts';
import OtpSignIn from './OtpSignIn';
import Profile from './Profile';

const AUTH_URL = `${API_BASE_URL}/auth`;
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

function App() {
  const [session, setSession] = useState(readSession);
  const [authReady, setAuthReady] = useState(false);
  const [selectedView, setSelectedView] = useState(readView);
  const [posts, setPosts] = useState([]);
  const [sharedFoodId] = useState(() => new URLSearchParams(window.location.search).get('food'));
  const [linkedToken] = useState(() => new URLSearchParams(window.location.search).get('order'));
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
  const [newReceipt, setNewReceipt] = useState(null);
  const [published, setPublished] = useState(null);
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

  function closePostForm() {
    if (!isSaving) setIsFormOpen(false);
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

  useEffect(() => {
    // Orders now live on the account; drop the per-device order list older versions kept.
    localStorage.removeItem('foodshare-order-receipts');
  }, []);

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

  // Signs in from the dish order form while staying on the page, so the order can complete.
  function signInWhileBrowsing(authenticatedSession, remember) {
    setSelectedView((current) => current ?? 'browse');
    saveSession({ ...authenticatedSession, remember });
    setAuthError('');
  }

  function handleSignedIn(authenticatedSession, remember, isNewAccount) {
    saveSession({ ...authenticatedSession, remember });
    setAuthError('');
    if (isNewAccount) window.location.hash = 'kitchen';
    else {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setSelectedView(null);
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
      setIsFormOpen(false);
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
  const defaultView = linkedToken ? 'orders' : sharedFoodId ? 'browse' : isCook ? 'kitchen' : session ? 'orders' : 'browse';
  const view = selectedView ?? (cookLoading && !sharedFoodId && !linkedToken ? 'loading' : defaultView);
  const visiblePosts = posts.filter((post) => post.status === 'ACTIVE'
    && post.remainingOrders > 0 && post.orderAcceptUntil && Date.parse(post.orderAcceptUntil) > now);
  const browseLink = sharedFoodId || linkedToken ? `${window.location.pathname}#community` : '#community';

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="topbar">
        <Container className="topbar-inner">
          <a className="brand" href={browseLink} aria-label="Good Neighbour home">
            <span className="brand-mark"><Soup size={20} aria-hidden="true" /></span>
            <span>Good Neighbour</span>
          </a>

          {session && <Nav as="nav" className="app-nav" aria-label="Main navigation">
            <Nav.Link href="#kitchen" aria-current={view === 'kitchen' ? 'page' : undefined}>
              <ChefHat size={20} aria-hidden="true" /> <span className="nav-label">My kitchen</span></Nav.Link>
            <Nav.Link href={linkedToken ? `${window.location.pathname}#my-orders` : '#my-orders'}
              aria-current={view === 'orders' ? 'page' : undefined}>
              <ClipboardList size={20} aria-hidden="true" /> <span className="nav-label">My orders</span></Nav.Link>
          </Nav>}

          {session ? (
            <Dropdown align="end" className="account-menu">
              <Dropdown.Toggle variant="link" className="top-account" aria-label={`Account options for ${session.user.displayName}`}>
                <span className="account-avatar" aria-hidden="true">{session.user.displayName.slice(0, 1).toUpperCase()}</span>
                <span className="account-name">{session.user.displayName}</span>
              </Dropdown.Toggle>
              <Dropdown.Menu className="account-options">
                <Dropdown.Item href="#profile" active={view === 'profile'} aria-current={view === 'profile' ? 'page' : undefined}>
                  <UserRound size={18} aria-hidden="true" /> Profile
                </Dropdown.Item>
                <Dropdown.Divider />
                <Dropdown.Item as="button" onClick={handleLogout}>
                  <LogOut size={18} aria-hidden="true" /> Sign out
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown>
          ) : (
            <div className="guest-actions">
              <Button variant="link" className="sign-in-link" href="#kitchen">Sign in</Button>
            </div>
          )}
        </Container>
      </header>

      <Container as="main" id="main-content" tabIndex={-1} className="app-main">

      {view === 'loading' && <p className="empty-state" role="status">Opening Good Neighbour…</p>}

      {view === 'browse' && <BrowsePage sharedFoodId={sharedFoodId} session={session} posts={visiblePosts}
        isLoading={isLoading} feedError={feedError} onRetry={refreshPosts} browseLink={browseLink} now={now}
        onSessionExpired={onSessionExpired} onPostDish={openPostForm} onSignIn={signInWhileBrowsing} onOrderPlaced={(token) => {
          setNewReceipt(token);
          refreshPosts();
          window.location.hash = 'my-orders';
        }} />}

      {view === 'orders' && <OrderReceipts key={`orders:${session?.user.id ?? 'guest'}`}
        accountToken={linkedToken && !newReceipt ? null : session?.token} trackingToken={linkedToken}
        onSessionExpired={onSessionExpired} onSignIn={signInWhileBrowsing}
        browseLink={browseLink} justPlaced={Boolean(newReceipt)} />}

      {view === 'kitchen' && !session && authReady && (
        <section className="page auth-page" aria-labelledby="auth-title">
          <header className="page-heading">
            <h1 id="auth-title">Sign in with your mobile</h1>
            <p>No password needed. Post dishes, share them by link, and follow your orders.</p>
          </header>
          <OtpSignIn notice={authError} onSignedIn={handleSignedIn} />
        </section>
      )}

      {authReady && session && <CookPanel key={`kitchen:${session.user.id}`} token={session.token} revision={revision}
        onPostUpdated={refreshPosts} onSessionExpired={onSessionExpired} onCookLoaded={onCookLoaded}
        show={view === 'kitchen'} onPublish={openPostForm} published={published} />}
      {view === 'kitchen' && !authReady && <p className="empty-state" role="status">Opening your kitchen…</p>}

      {view === 'profile' && authReady && (session
        ? <Profile key={`profile:${session.user.id}`} session={session} onLogout={handleLogout}
            onSessionExpired={onSessionExpired} onUpdate={(token, user) => {
              if (sessionToken.current === token) saveSession({ ...session, user });
            }} />
        : <div className="empty-state"><p>Sign in to manage your profile.</p><Button href="#kitchen">Sign in</Button></div>)}

      <Modal show={isFormOpen && Boolean(session)} onHide={closePostForm} centered scrollable fullscreen="sm-down"
        backdrop={isSaving ? 'static' : true} keyboard={!isSaving} aria-labelledby="modal-title">
        <Modal.Header closeButton={!isSaving}>
          <Modal.Title as="h2" id="modal-title">Post a dish</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form onSubmit={handleSubmit}>
            <Form.Label htmlFor="foodName">Dish name</Form.Label>
            <Form.Control id="foodName" name="foodName" maxLength="100" placeholder="e.g. Sunday tomato soup" required autoFocus />
            <Form.Label htmlFor="description">Description (optional)</Form.Label>
            <Form.Control as="textarea" id="description" name="description" maxLength="500" placeholder="Ingredients or pickup details" rows="3" />
            <Row xs={1} sm={2} className="g-3 my-1">
              <Col>
                <Form.Label htmlFor="servingsPerOrder">Servings per order</Form.Label>
                <Form.Control id="servingsPerOrder" name="servingsPerOrder" type="number" defaultValue="1" min="1" max="1000" required />
              </Col>
              <Col>
                <Form.Label htmlFor="maxOrders">Max orders</Form.Label>
                <Form.Control id="maxOrders" name="maxOrders" type="number" min="1" max="1000" placeholder="8" required />
              </Col>
              <Col>
                <Form.Label htmlFor="cutoffDate">Order cutoff date</Form.Label>
                <Form.Control id="cutoffDate" name="cutoffDate" type="date" defaultValue={cutoffDefaults.date} required />
              </Col>
              <Col>
                <Form.Label htmlFor="cutoffTime">Order cutoff time (local)</Form.Label>
                <Form.Control id="cutoffTime" name="cutoffTime" type="time" defaultValue={cutoffDefaults.time} required />
              </Col>
              <Col>
                <Form.Label htmlFor="price">Price per order (€)</Form.Label>
                <Form.Control id="price" name="price" type="number" min="0" max="9999999.99" step="0.01" placeholder="3.50" required />
              </Col>
            </Row>
            {postError && <p className="form-error" role="alert">{postError}</p>}
            <Button className="w-100" type="submit" disabled={isSaving}>{isSaving ? 'Posting…' : <><Plus size={17} /> Post for friends</>}</Button>
          </Form>
        </Modal.Body>
      </Modal>
      </Container>

      <footer className="site-footer">
        <Container className="d-flex flex-wrap justify-content-between gap-2">
          <span><Soup size={16} aria-hidden="true" /> Good Neighbour</span>
          <span>Home-cooked food, shared with the people next door.</span>
        </Container>
      </footer>
    </div>
  );
}

export default App;
