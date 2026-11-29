import { useEffect, useState } from 'react';
import { API_BASE_URL, FOOD_URL, request } from './api';
import { orderLabels } from './OrderReceipts';
import CopyLink, { foodLink } from './CopyLink';

const ORDERS_URL = `${API_BASE_URL}/cook/orders`;
const orderActions = {
  PENDING: [['APPROVED', 'Approve'], ['DECLINED', 'Decline']],
  APPROVED: [['IN_PROGRESS', 'Start preparing']],
  IN_PROGRESS: [['READY', 'Mark ready']],
};
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function CookPanel({ token, revision, onPostUpdated, onSessionExpired, onCookLoaded, show, onPublish, published }) {
  const [posts, setPosts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState('open');
  const [deleteId, setDeleteId] = useState(null);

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

  const postNames = new Map(posts.map((post) => [post.id, post.foodName]));

  return (
    <section className="page kitchen" id="kitchen" aria-labelledby="kitchen-title">
      <header className="page-heading page-heading-actions">
        <div>
          <h1 id="kitchen-title">My kitchen</h1>
          <p>Publish dishes and manage incoming orders.</p>
        </div>
        <button className="primary-button" type="button" onClick={onPublish}>Post a dish</button>
      </header>
      {published && posts.some((post) => post.id === published.id && post.status === 'ACTIVE') && (
        <div className="success-banner"><span><strong>{published.foodName}</strong> is posted.</span>
          <CopyLink url={foodLink(published.id)} label="Share dish" />
        </div>
      )}
      <div className="kitchen-controls">
        <div className="segmented" aria-label="Kitchen view">
          <button type="button" aria-pressed={tab === 'open'} onClick={() => setTab('open')}>Open ({openOrders.length})</button>
          <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>History</button>
          <button type="button" aria-pressed={tab === 'posts'} onClick={() => setTab('posts')}>My dishes</button>
        </div>
        <button className="secondary-button" type="button" disabled={loading || busy} onClick={() => {
          setError('');
          setReload((value) => value + 1);
        }}>Refresh</button>
      </div>
      {error && <p className="notice" role="alert">{error}</p>}
      {message && <p className="kitchen-message" role="status">{message}</p>}
      {loading && <p role="status">Loading your kitchen…</p>}
      <div className="kitchen-grid">
        {tab === 'posts' ? <section aria-labelledby="my-posts-title">
          <h2 id="my-posts-title">My dishes</h2>
          {!loading && posts.length === 0 && <p>You haven’t posted a dish yet.</p>}
          {posts.map((post) => (
            <article className="kitchen-item" key={post.id}>
              <div className="kitchen-item-heading">
                <h4>{post.foodName}</h4>
                <span className="status-label">{post.status === 'ACTIVE' ? 'Active' : 'Inactive'}</span>
              </div>
              <p>{post.remainingOrders} of {post.maxOrders} orders remaining</p>
              {deleteId === post.id ? (
                <>
                  <p>Delete this post permanently?</p>
                  <div className="dish-actions">
                    <button type="button" className="secondary-button danger-button" disabled={busy || loading}
                      onClick={() => updateStatus(post.id, 'DELETED', 'Post deleted.', true)}>Confirm delete</button>
                    <button type="button" className="secondary-button" disabled={busy} onClick={() => setDeleteId(null)}>Cancel</button>
                  </div>
                </>
              ) : (
                <div className="dish-actions">
                  <button type="button" className="secondary-button" disabled={busy || loading} onClick={() =>
                    post.status === 'ACTIVE'
                      ? updateStatus(post.id, 'INACTIVE', 'Post hidden from the community.', true)
                      : updateStatus(post.id, 'ACTIVE', 'Post visible in the community.', true)}>
                    {post.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                  </button>
                  <button type="button" className="secondary-button danger-button" disabled={busy || loading}
                    onClick={() => setDeleteId(post.id)}>Delete</button>
                  {post.status === 'ACTIVE' && <CopyLink url={foodLink(post.id)} label="Share dish" />}
                </div>
              )}
            </article>
          ))}
        </section> : <section aria-labelledby="cook-orders-title">
          <h2 id="cook-orders-title">{tab === 'history' ? 'Order history' : 'Incoming orders'}</h2>
          {!loading && visibleOrders.length === 0 && <p>{tab === 'history' ? 'Ready and declined orders will appear here.' : 'No open orders. Orders will appear here when customers place them.'}</p>}
          {visibleOrders.map((order) => (
            <article className="kitchen-item" key={order.id}>
              <div className="kitchen-item-heading">
                <h4>{postNames.get(order.foodId) || 'Deleted post'}</h4>
                <span className={`status-label status-${order.status.toLowerCase()}`}>{orderLabels[order.status]}</span>
              </div>
              <p>{order.orderCount} {order.orderCount === 1 ? 'order' : 'orders'}
                {order.mobileNumber && <> · <a href={`tel:${order.mobileNumber}`}>{order.mobileNumber}</a></>}
              </p>
              <p>Order {order.id.slice(0, 8)} · <time dateTime={order.createdAt}>{dateFormat.format(new Date(order.createdAt))}</time></p>
              {orderActions[order.status] && <div className="dish-actions">
                {orderActions[order.status].map(([status, label]) => (
                  <button key={status} type="button"
                    className={status === 'DECLINED' ? 'secondary-button danger-button' : 'primary-button'}
                    disabled={busy || loading} onClick={() =>
                      updateStatus(order.id, status, `Order updated: ${orderLabels[status]}.`, false)}>
                    {label}
                  </button>
                ))}
              </div>}
            </article>
          ))}
        </section>}
      </div>
    </section>
  );
}
