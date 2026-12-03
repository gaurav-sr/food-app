import { useEffect, useState } from 'react';
import {
  Check, ChefHat, Clock, CookingPot, Eye, EyeOff, History, Inbox, Package, PackageCheck, PartyPopper, Phone, Plus,
  RefreshCw, Soup, Tag, Trash2, X,
} from 'lucide-react';
import { Alert, Badge, Button } from 'react-bootstrap';
import { API_BASE_URL, FOOD_URL, request } from './api';
import { orderLabels } from './OrderReceipts';
import CopyLink, { foodLink } from './CopyLink';
import { dishHue } from './FoodCard';

const ORDERS_URL = `${API_BASE_URL}/cook/orders`;
const orderActions = {
  PENDING: [['APPROVED', 'Approve'], ['DECLINED', 'Decline']],
  APPROVED: [['IN_PROGRESS', 'Start preparing']],
  IN_PROGRESS: [['READY', 'Mark ready']],
};
const actionIcons = { APPROVED: Check, DECLINED: X, IN_PROGRESS: CookingPot, READY: PackageCheck };
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const priceFormat = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });

export default function CookPanel({ token, revision, onPostUpdated, onSessionExpired, onCookLoaded, show, onPublish, published }) {
  const [posts, setPosts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState('posts');
  const [deleteId, setDeleteId] = useState(null);

  useEffect(() => {
    // After a dish is posted, show it at the top of My dishes.
    if (published) setTab('posts');
  }, [published]);

  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    const options = { token, signal: controller.signal, fallback: 'Could not load your kitchen. Try refreshing.' };

    let fetching = false;

    async function load(background = false) {
      if (fetching) return;
      fetching = true;
      if (!background) setLoading(true);
      try {
        const [ownedPosts, incomingOrders] = await Promise.all([
          request(`${FOOD_URL}/mine`, options),
          request(ORDERS_URL, options),
        ]);
        if (controller.signal.aborted) return;
        setPosts(ownedPosts);
        setOrders(incomingOrders);
        onCookLoaded(token, ownedPosts.length > 0 || incomingOrders.length > 0);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.status === 401) onSessionExpired(token);
        else if (!background) {
          setError(error.message);
          onCookLoaded(token, null);
        }
      } finally {
        fetching = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    load();
    const timer = show ? window.setInterval(() => load(true), 15000) : null;
    return () => {
      controller.abort();
      if (timer !== null) window.clearInterval(timer);
    };
  }, [token, revision, reload, show, busy, onSessionExpired, onCookLoaded]);

  async function updateStatus(id, status, success, isPost) {
    const baseUrl = isPost ? FOOD_URL : ORDERS_URL;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await request(`${baseUrl}/${id}/status`, {
        token,
        method: 'PATCH',
        body: { status },
        errors: {
          404: 'This item is no longer available. Refresh to see the latest list.',
          409: 'This order has changed. Refresh to see what you can do next.',
        },
        fallback: 'Could not update the status. Please try again.',
      });
      setMessage(success);
      setDeleteId(null);
      if (isPost) {
        setPosts((current) => status === 'DELETED'
          ? current.filter((post) => post.id !== id)
          : current.map((post) => post.id === id ? { ...post, status } : post));
        onPostUpdated();
      } else {
        setOrders((current) => current.map((order) =>
          order.id === id ? { ...order, status } : order));
        if (status === 'DECLINED') onPostUpdated();
      }
    } catch (error) {
      if (error.status === 401) onSessionExpired(token);
      else setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (!show) return null;

  const openOrders = orders.filter((order) => orderActions[order.status]);
  const closedOrders = orders.filter((order) => !orderActions[order.status]);
  const visibleOrders = (tab === 'history' ? closedOrders : openOrders).slice().sort((first, second) =>
    Number(second.status === 'PENDING') - Number(first.status === 'PENDING'));
  // Newest dishes first; a dish that was just posted always leads the list.
  const sortedPosts = posts.slice().sort((first, second) =>
    Number(second.id === published?.id) - Number(first.id === published?.id)
    || Date.parse(second.createdAt ?? 0) - Date.parse(first.createdAt ?? 0));
  const postNames = new Map(posts.map((post) => [post.id, post.foodName]));
  const tabs = [
    ['posts', 'My dishes', posts.length],
    ['open', 'Open', openOrders.length],
    ['history', 'History', closedOrders.length],
  ];

  return (
    <section className="page kitchen" id="kitchen" aria-labelledby="kitchen-title">
      <header className="orders-header">
        <div className="orders-title">
          <span className="orders-title-icon kitchen-title-icon"><ChefHat size={22} aria-hidden="true" /></span>
          <div>
            <h1 id="kitchen-title">My kitchen</h1>
            <p>Share your dishes and keep track of every order.</p>
          </div>
        </div>
        <Button className="kitchen-post" onClick={onPublish}><Plus size={18} aria-hidden="true" /> Post a dish</Button>
      </header>

      {published && posts.some((post) => post.id === published.id && post.status === 'ACTIVE') && (
        <div className="order-placed kitchen-published" role="status">
          <span className="order-placed-icon"><PartyPopper size={22} aria-hidden="true" /></span>
          <div className="flex-grow-1">
            <strong>{published.foodName} is live!</strong>
            <p>Share the link so neighbours can order.</p>
          </div>
          <CopyLink url={foodLink(published.id)} label="Share" size="sm" />
        </div>
      )}

      <div className="kitchen-controls">
        <div className="segmented kitchen-tabs" role="group" aria-label="Kitchen view">
          {tabs.map(([key, label, count]) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
              {label} <span className="tab-count">({count})</span>
            </button>
          ))}
        </div>
        <Button variant="outline-secondary" size="sm" disabled={loading || busy} onClick={() => {
          setError('');
          setReload((value) => value + 1);
        }} aria-label="Refresh"><RefreshCw size={15} aria-hidden="true" /> <span className="refresh-label">Refresh</span></Button>
      </div>
      {error && <Alert variant="warning">{error}</Alert>}
      {message && <p className="kitchen-message" role="status">{message}</p>}
      {loading && <p role="status" className="text-body-secondary">Loading your kitchen…</p>}

      {tab === 'posts' ? (
        <section className="dish-list" aria-label="My dishes">
          {!loading && posts.length === 0 && (
            <div className="empty-state">
              <CookingPot size={32} aria-hidden="true" />
              <h2>No dishes yet</h2>
              <p>Post your first dish and share it with your neighbours.</p>
              <Button onClick={onPublish}><Plus size={18} aria-hidden="true" /> Post a dish</Button>
            </div>
          )}
          {sortedPosts.map((post) => {
            const closed = post.orderAcceptUntil && Date.parse(post.orderAcceptUntil) <= Date.now();
            const state = post.status !== 'ACTIVE' ? 'inactive' : closed ? 'closed' : 'active';
            return (
              <article className={`dish-row dish-${state}${post.id === published?.id ? ' is-new' : ''}`} key={post.id}>
                <span className="order-dish" style={{ '--dish-hue': dishHue(post.id) }}><Soup size={22} aria-hidden="true" /></span>
                <div className="dish-row-main">
                  <h3>
                    {post.foodName}
                    <Badge bg="" className={`dish-state dish-state-${state}`}>
                      {state === 'active' ? 'Live' : state === 'closed' ? 'Closed' : 'Hidden'}
                    </Badge>
                  </h3>
                  <p className="dish-row-meta">
                    <span><Package size={14} aria-hidden="true" /> {post.remainingOrders} of {post.maxOrders} left</span>
                    {post.price != null && <span><Tag size={14} aria-hidden="true" /> {priceFormat.format(post.price)}</span>}
                    {post.orderAcceptUntil && <span><Clock size={14} aria-hidden="true" />
                      {closed ? 'Closed ' : 'Until '}{dateFormat.format(new Date(post.orderAcceptUntil))}</span>}
                  </p>
                </div>
                <div className="dish-row-actions">
                  {deleteId === post.id ? (
                    <>
                      <span className="dish-confirm">Delete for good?</span>
                      <Button size="sm" variant="danger" disabled={busy || loading}
                        onClick={() => updateStatus(post.id, 'DELETED', 'Dish deleted.', true)}>Delete</Button>
                      <Button size="sm" variant="outline-secondary" disabled={busy} onClick={() => setDeleteId(null)}>Cancel</Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" variant="outline-secondary" disabled={busy || loading} onClick={() =>
                        post.status === 'ACTIVE'
                          ? updateStatus(post.id, 'INACTIVE', 'Dish hidden from the community.', true)
                          : updateStatus(post.id, 'ACTIVE', 'Dish visible in the community.', true)}>
                        {post.status === 'ACTIVE'
                          ? <><EyeOff size={15} aria-hidden="true" /> Deactivate</>
                          : <><Eye size={15} aria-hidden="true" /> Reactivate</>}
                      </Button>
                      <Button size="sm" variant="outline-danger" disabled={busy || loading}
                        onClick={() => setDeleteId(post.id)}><Trash2 size={15} aria-hidden="true" /> Delete</Button>
                      {post.status === 'ACTIVE' && <CopyLink url={foodLink(post.id)} label="Share" size="sm" />}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="dish-list" aria-label={tab === 'history' ? 'Order history' : 'Open orders'}>
          {!loading && visibleOrders.length === 0 && (
            <div className="empty-state">
              {tab === 'history' ? <History size={32} aria-hidden="true" /> : <Inbox size={32} aria-hidden="true" />}
              <h2>{tab === 'history' ? 'No past orders yet' : 'No open orders'}</h2>
              <p>{tab === 'history'
                ? 'Orders you mark ready or decline will appear here.'
                : 'New orders will appear here as soon as neighbours place them.'}</p>
            </div>
          )}
          {visibleOrders.map((order) => {
            const status = order.status.toLowerCase();
            return (
              <article className={`dish-row order-row order-row-${status}`} key={order.id}>
                <span className="order-dish" style={{ '--dish-hue': dishHue(order.foodId) }}><Soup size={22} aria-hidden="true" /></span>
                <div className="dish-row-main">
                  <h3>
                    {postNames.get(order.foodId) || 'Deleted dish'}
                    <Badge bg="" className={`dish-state status-${status}`}>{orderLabels[order.status]}</Badge>
                  </h3>
                  <p className="dish-row-meta">
                    <span><Package size={14} aria-hidden="true" /> {order.orderCount} {order.orderCount === 1 ? 'order' : 'orders'}</span>
                    {order.mobileNumber && <span><Phone size={14} aria-hidden="true" />
                      <a href={`tel:${order.mobileNumber}`}>{order.mobileNumber}</a></span>}
                    <span><Clock size={14} aria-hidden="true" />
                      <time dateTime={order.createdAt}>{dateFormat.format(new Date(order.createdAt))}</time></span>
                    <span className="order-ref">#{order.id.slice(0, 8)}</span>
                  </p>
                </div>
                {orderActions[order.status] && (
                  <div className="dish-row-actions">
                    {orderActions[order.status].map(([next, label]) => {
                      const Icon = actionIcons[next];
                      return (
                        <Button key={next} type="button" size="sm"
                          variant={next === 'DECLINED' ? 'outline-danger' : 'primary'}
                          disabled={busy || loading} onClick={() =>
                            updateStatus(order.id, next, `Order updated: ${orderLabels[next]}.`, false)}>
                          <Icon size={15} aria-hidden="true" /> {label}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}
    </section>
  );
}
