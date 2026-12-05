import { useCallback, useEffect, useRef, useState } from 'react';
import { ChefHat, ClipboardList, LogIn, LogOut, Menu, Plus, Soup, UserRound, UtensilsCrossed, X } from 'lucide-react';

import { Button, Col, Container, Dropdown, Form, Modal, Row } from 'react-bootstrap';
import { API_BASE_URL, FOOD_URL, request } from './api';
import CookPanel from './CookPanel';
import BrowsePage from './BrowsePage';
import OrderReceipts from './OrderReceipts';
import { MyRequests } from './Cravings';
import OtpSignIn from './OtpSignIn';
import Profile from './Profile';
import { notify, Toaster } from './toast';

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

const HOUR = 60 * 60 * 1000;
const POST_DEFAULTS_KEY = 'foodshare-post-defaults';

function localParts(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60 * 1000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

// Rounded up to the next 5 minutes so times read nicely (e.g. 18:35, not 18:33).
function roundUp(date) {
  const step = 5 * 60 * 1000;
  return new Date(Math.ceil(date.getTime() / step) * step);
}

function defaultCutoff() {
  return localParts(roundUp(new Date(Date.now() + 3 * HOUR)));
}

// One-tap choices for when orders close. "Tonight 8 pm" only shows while it is still more than an hour away.
function cutoffPresets() {
  const now = new Date();
  const tonight = new Date(now);
  tonight.setHours(20, 0, 0, 0);
  const tomorrowNoon = new Date(now);
  tomorrowNoon.setDate(now.getDate() + 1);
  tomorrowNoon.setHours(12, 0, 0, 0);
  return [
    ['In 2 hours', roundUp(new Date(now.getTime() + 2 * HOUR))],
    ...(tonight.getTime() - now.getTime() > HOUR ? [['Tonight 8 pm', tonight]] : []),
    ['Tomorrow noon', tomorrowNoon],
  ].map(([label, date]) => ({ label, ...localParts(date) }));
}

function readPostDefaults() {
  try {
    return JSON.parse(localStorage.getItem(POST_DEFAULTS_KEY) ?? 'null') ?? {};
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
  const [linkedToken] = useState(() => new URLSearchParams(window.location.search).get('order'));
  const [cookProfile, setCookProfile] = useState(null);
  const [cutoff, setCutoff] = useState(defaultCutoff);
  const [presets, setPresets] = useState(cutoffPresets);
  const [postDefaults, setPostDefaults] = useState(readPostDefaults);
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
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const [pendingOrders, setPendingOrders] = useState(0);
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
    if (!currentSession) setPendingOrders(0);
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
    function handleHashChange(event) {
      setSidebarOpen(false);
      // Signed-out visitors who follow a link to the kitchen get the sign-in popup over the current page.
      if (readView() === 'kitchen' && !sessionToken.current) {
        window.history.replaceState(null, '', event.oldURL);
        setSelectedView(readView());
        setSignInOpen(true);
        return;
      }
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
    setCutoff(defaultCutoff());
    setPresets(cutoffPresets());
    setPostDefaults(readPostDefaults());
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

  // A page opened straight at #kitchen while signed out shows the home page with the sign-in popup.
  useEffect(() => {
    if (authReady && !session && selectedView === 'kitchen') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setSelectedView(null);
      setSignInOpen(true);
    }
  }, [authReady, session, selectedView]);

  function openSignIn(event) {
    event?.preventDefault();
    setSidebarOpen(false);
    setSignInOpen(true);
  }

  function closeSignIn() {
    setSignInOpen(false);
    setAuthError('');
  }

  // Signs in from the dish order form while staying on the page, so the order can complete.
  function signInWhileBrowsing(authenticatedSession, remember) {
    setSelectedView((current) => current ?? 'browse');
    saveSession({ ...authenticatedSession, remember });
    setAuthError('');
  }

  function handleSignedIn(authenticatedSession, remember, isNewAccount) {
    setSignInOpen(false);
    notify(isNewAccount ? `Welcome, ${authenticatedSession.user.displayName}` : `Signed in as ${authenticatedSession.user.displayName}`);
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
    notify('Signed out');
    setNewReceipt(null);
    window.location.hash = 'community';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const closesAt = new Date(`${cutoff.date}T${cutoff.time}`);
    const servingsPerOrder = Number(form.get('servingsPerOrder'));
    const maxOrders = Number(form.get('maxOrders'));
    const price = Number(form.get('price'));
    if (Number.isNaN(closesAt.getTime()) || closesAt.getTime() <= Date.now()) {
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
          orderAcceptUntil: closesAt.toISOString(),
          price,
        },
        fallback: 'Could not publish your dish. Check the details and try again.',
        errors: { 400: 'Check the dish details, price, and order cutoff and try again.' },
      });
      // Pre-fill these next time: most cooks post similar portions at similar prices.
      localStorage.setItem(POST_DEFAULTS_KEY, JSON.stringify({ servingsPerOrder, maxOrders, price }));
      if (!sharedFoodId) setPosts((current) => [newPost, ...current]);
      onCookLoaded(session.token, true);
      refreshPosts();
      setIsFormOpen(false);
      setPublished(newPost);
      notify(`${newPost.foodName} is live`);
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
  const ordersLink = linkedToken ? `${window.location.pathname}#my-orders` : '#my-orders';
  const isHome = view === 'browse';
  const kitchenLabel = pendingOrders > 0
    ? `My kitchen, ${pendingOrders} new ${pendingOrders === 1 ? 'order or request' : 'orders and requests'}` : undefined;
  const newOrdersBadge = pendingOrders > 0
    ? <span className="nav-badge" aria-hidden="true">{pendingOrders > 99 ? '99+' : pendingOrders}</span> : null;

  function accountMenu(drop, toggleClass) {
    return (
      <Dropdown drop={drop} align="end" className="account-menu">
        <Dropdown.Toggle variant="link" className={toggleClass} aria-label={`Account options for ${session.user.displayName}`}>
          <span className="account-avatar" aria-hidden="true">{session.user.displayName.slice(0, 1).toUpperCase()}</span>
          <span className="account-name">{session.user.displayName}</span>
        </Dropdown.Toggle>
        <Dropdown.Menu className="account-options">
          <Dropdown.Item href="#profile" active={view === 'profile'} aria-current={view === 'profile' ? 'page' : undefined}>
            <UserRound size={16} aria-hidden="true" /> Profile
          </Dropdown.Item>
          <Dropdown.Divider />
          <Dropdown.Item as="button" onClick={handleLogout}>
            <LogOut size={16} aria-hidden="true" /> Sign out
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown>
    );
  }

  return (
    <div className={`app-shell${isHome ? ' is-home' : ''}${session ? ' has-tab-bar' : ''}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      {isHome ? (
        <header className="home-bar">
          <a className="brand" href={browseLink} aria-label="Good Neighbour home">
            <span className="brand-mark"><Soup size={16} aria-hidden="true" /></span>
            <span>Good Neighbour</span>
          </a>
          {session ? (
            <nav className="home-bar-actions" aria-label="Main navigation">
              <a className="home-bar-link" href="#kitchen" aria-label={kitchenLabel}><ChefHat size={17} aria-hidden="true" /><span className="home-bar-label">My kitchen</span>{newOrdersBadge}</a>
              <a className="home-bar-link" href={ordersLink}><ClipboardList size={17} aria-hidden="true" /><span className="home-bar-label">My orders</span></a>
              {accountMenu('down', 'home-account')}
            </nav>
          ) : (
            <div className="home-bar-actions">
              <Button className="home-sign-in" href="#kitchen" onClick={openSignIn}><LogIn size={16} aria-hidden="true" /> Sign in</Button>
            </div>
          )}
        </header>
      ) : <>
      <header className="mobile-bar">
        <button type="button" className="sidebar-toggle" onClick={() => setSidebarOpen(true)}
          aria-label="Open menu" aria-expanded={sidebarOpen} aria-controls="app-sidebar">
          <Menu size={20} aria-hidden="true" />
        </button>
        <a className="brand" href={browseLink} aria-label="Good Neighbour home">
          <span className="brand-mark"><Soup size={16} aria-hidden="true" /></span>
          <span>Good Neighbour</span>
        </a>
      </header>

      {sidebarOpen && <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} aria-hidden="true" />}

      <aside id="app-sidebar" className={`sidebar${sidebarOpen ? ' is-open' : ''}`} aria-label="Sidebar">
        <div className="sidebar-head">
          <a className="brand" href={browseLink} aria-label="Good Neighbour home">
            <span className="brand-mark"><Soup size={16} aria-hidden="true" /></span>
            <span>Good Neighbour</span>
          </a>
          <button type="button" className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {session && <button type="button" className="sidebar-new" onClick={() => { setSidebarOpen(false); openPostForm(); }}>
          <span className="sidebar-new-icon"><Plus size={16} aria-hidden="true" /></span> Post a dish
        </button>}

        <nav className="sidebar-nav" aria-label="Main navigation">
          <a href={browseLink} aria-current={view === 'browse' ? 'page' : undefined}>
            <UtensilsCrossed size={17} aria-hidden="true" /> Browse dishes</a>
          {session && <>
            <a href="#kitchen" aria-current={view === 'kitchen' ? 'page' : undefined} aria-label={kitchenLabel}>
              <ChefHat size={17} aria-hidden="true" /> My kitchen{newOrdersBadge}</a>
            <a href={ordersLink}
              aria-current={view === 'orders' ? 'page' : undefined}>
              <ClipboardList size={17} aria-hidden="true" /> My orders</a>
          </>}
        </nav>

        <div className="sidebar-foot">
          {session ? accountMenu('up', 'sidebar-account') : <Button className="w-100" href="#kitchen" onClick={openSignIn}>Sign in</Button>}
        </div>
      </aside>
      </>}

      <div className="app-content">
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
        browseLink={browseLink} justPlaced={Boolean(newReceipt)}>
        {session && !linkedToken && <MyRequests session={session} onSessionExpired={onSessionExpired} />}
      </OrderReceipts>}


      {authReady && session && <CookPanel key={`kitchen:${session.user.id}`} token={session.token} revision={revision}
        onPostUpdated={refreshPosts} onSessionExpired={onSessionExpired} onCookLoaded={onCookLoaded}
        onPendingCount={setPendingOrders} show={view === 'kitchen'} onPublish={openPostForm} published={published} />}
      {view === 'kitchen' && !authReady && <p className="empty-state" role="status">Opening your kitchen…</p>}

      {view === 'profile' && authReady && (session
        ? <Profile key={`profile:${session.user.id}`} session={session} onLogout={handleLogout}
            onSessionExpired={onSessionExpired} onUpdate={(token, user) => {
              if (sessionToken.current === token) saveSession({ ...session, user });
            }} />
        : <div className="empty-state"><p>Sign in to manage your profile.</p><Button href="#kitchen">Sign in</Button></div>)}

      <Modal show={signInOpen && !session} onHide={closeSignIn} centered scrollable className="sign-in-modal"
        aria-labelledby="sign-in-title">
        <Modal.Header closeButton>
          <Modal.Title as="h2" id="sign-in-title">Sign in with your mobile</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="sign-in-intro">No password needed. Post dishes, share them by link, and follow your orders.</p>
          <OtpSignIn idPrefix="modal" notice={authError} onSignedIn={handleSignedIn} />
        </Modal.Body>
      </Modal>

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
            <Row xs={1} sm={3} className="g-3 my-1">
              <Col>
                <Form.Label htmlFor="servingsPerOrder">Servings per order</Form.Label>
                <Form.Control id="servingsPerOrder" name="servingsPerOrder" type="number" min="1" max="1000" required
                  defaultValue={postDefaults.servingsPerOrder ?? 1} />
              </Col>
              <Col>
                <Form.Label htmlFor="maxOrders">Max orders</Form.Label>
                <Form.Control id="maxOrders" name="maxOrders" type="number" min="1" max="1000" placeholder="8" required
                  defaultValue={postDefaults.maxOrders} />
              </Col>
              <Col>
                <Form.Label htmlFor="price">Price per order (€)</Form.Label>
                <Form.Control id="price" name="price" type="number" min="0" max="9999999.99" step="0.01" placeholder="3.50" required
                  defaultValue={postDefaults.price} />
              </Col>
            </Row>
            <fieldset className="cutoff-field">
              <legend className="form-label">Orders close</legend>
              <div className="cutoff-presets" role="group" aria-label="Quick choices for when orders close">
                {presets.map((preset) => {
                  const active = preset.date === cutoff.date && preset.time === cutoff.time;
                  return (
                    <button key={preset.label} type="button" className="cutoff-chip" aria-pressed={active}
                      onClick={() => setCutoff({ date: preset.date, time: preset.time })}>{preset.label}</button>
                  );
                })}
              </div>
              <Row xs={2} className="g-2">
                <Col>
                  <Form.Label htmlFor="cutoffDate" className="visually-hidden">Order cutoff date</Form.Label>
                  <Form.Control id="cutoffDate" type="date" required value={cutoff.date}
                    onChange={(event) => setCutoff((current) => ({ ...current, date: event.target.value }))} />
                </Col>
                <Col>
                  <Form.Label htmlFor="cutoffTime" className="visually-hidden">Order cutoff time (local)</Form.Label>
                  <Form.Control id="cutoffTime" type="time" required value={cutoff.time}
                    onChange={(event) => setCutoff((current) => ({ ...current, time: event.target.value }))} />
                </Col>
              </Row>
            </fieldset>
            {postError && <p className="form-error" role="alert">{postError}</p>}
            <Button className="w-100" type="submit" disabled={isSaving}>{isSaving ? 'Posting…' : <><Plus size={17} /> Post for friends</>}</Button>
          </Form>
        </Modal.Body>
      </Modal>
      </Container>

      <Toaster />

      {session && (
        // Phones only (hidden from 768px up by CSS): the main places, within thumb reach.
        <nav className="tab-bar" aria-label="Main navigation">
          <a href={browseLink} aria-current={view === 'browse' ? 'page' : undefined}>
            <UtensilsCrossed size={21} aria-hidden="true" /><span>Browse</span>
          </a>
          <a href="#kitchen" aria-current={view === 'kitchen' ? 'page' : undefined} aria-label={kitchenLabel}>
            <span className="tab-icon"><ChefHat size={21} aria-hidden="true" />{newOrdersBadge}</span><span>Kitchen</span>
          </a>
          <a href={ordersLink} aria-current={view === 'orders' ? 'page' : undefined}>
            <ClipboardList size={21} aria-hidden="true" /><span>Orders</span>
          </a>
          <a href="#profile" aria-current={view === 'profile' ? 'page' : undefined}>
            <UserRound size={21} aria-hidden="true" /><span>Profile</span>
          </a>
        </nav>
      )}

      <footer className="site-footer">
        <Container className="d-flex flex-wrap justify-content-between gap-2">
          <span><Soup size={16} aria-hidden="true" /> Good Neighbour</span>
          <span>Home-cooked food, shared with the people next door.</span>
        </Container>
      </footer>
      </div>
    </div>
  );
}

export default App;
