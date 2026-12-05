import { useEffect, useState } from 'react';
import {
  ClipboardList, Clock, CookingPot, PackageCheck, PartyPopper, Send, ShoppingBag, Soup, ThumbsUp, XCircle,
} from 'lucide-react';
import { Alert, Badge, Button, Card, Col, Placeholder, Row } from 'react-bootstrap';
import { API_BASE_URL, request } from './api';
import OtpSignIn from './OtpSignIn';
import { startLiveUpdates, UpdatedAt } from './live';

export const orderLabels = {
  PENDING: 'Pending acceptance',
  APPROVED: 'Accepted',
  DECLINED: 'Declined',
  IN_PROGRESS: 'In progress',
  READY: 'Ready for pickup',
};

const REFRESH_MS = 15000;

/**
 * Shows the signed-in customer's orders, or a single order opened from a tracking link.
 * Signed-out visitors without a tracking link are asked to sign in.
 */
// `children` (the signed-in person's craving requests) show under the heading, above their orders.
export default function OrderReceipts({
  accountToken, trackingToken, onSessionExpired, onSignIn, browseLink, justPlaced, children,
}) {
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [updatedAt, setUpdatedAt] = useState(null);
  const source = accountToken ? 'account' : trackingToken ? 'link' : null;

  useEffect(() => {
    if (!source) return undefined;
    let controller;

    async function load() {
      controller?.abort();
      const run = new AbortController();
      controller = run;
      try {
        const result = source === 'account'
          ? await request(`${API_BASE_URL}/orders/mine`, {
            token: accountToken,
            signal: run.signal,
            fallback: 'Could not load your orders.',
          })
          : [await request(`${API_BASE_URL}/orders/track/${encodeURIComponent(trackingToken)}`, {
            signal: run.signal,
            fallback: 'Could not check the order status.',
            errors: { 400: 'This tracking link is invalid.', 404: 'This order could not be found.' },
          })];
        if (!run.signal.aborted) {
          setOrders(result);
          setError('');
          setUpdatedAt(Date.now());
        }
      } catch (loadError) {
        if (run.signal.aborted) return;
        if (loadError.status === 401 && source === 'account') onSessionExpired(accountToken);
        else setError(loadError instanceof TypeError ? 'Could not reach the server. Check your connection.' : loadError.message);
      }
    }

    load();
    const stopLive = startLiveUpdates(load, REFRESH_MS);
    return () => {
      stopLive();
      controller?.abort();
    };
  }, [source, accountToken, trackingToken, onSessionExpired, refresh]);

  const loading = source && orders === null && !error;
  const counts = (orders ?? []).reduce((total, order) => {
    if (order.status === 'READY') total.ready += 1;
    else if (order.status !== 'DECLINED') total.active += 1;
    return total;
  }, { active: 0, ready: 0 });

  return (
    <section className="page orders-page" id="my-orders" aria-labelledby="my-orders-title">
      <header className="orders-header">
        <div className="orders-title">
          <span className="orders-title-icon"><ShoppingBag size={22} aria-hidden="true" /></span>
          <div>
            <h1 id="my-orders-title">{source === 'link' ? 'Your order' : 'My orders'}</h1>
            <p>Follow your food from the cook’s kitchen to your table.</p>
          </div>
        </div>
        {source && <UpdatedAt time={updatedAt} />}
      </header>

      {children}

      {(counts.active > 0 || counts.ready > 0) && (
        <ul className="orders-summary" aria-label="Order summary">
          {counts.active > 0 && <li><Clock size={15} aria-hidden="true" /> {counts.active} in progress</li>}
          {counts.ready > 0 && <li className="is-ready"><PackageCheck size={15} aria-hidden="true" /> {counts.ready} ready to collect</li>}
        </ul>
      )}

      {justPlaced && (
        <div className="order-placed" role="status">
          <span className="order-placed-icon"><PartyPopper size={22} aria-hidden="true" /></span>
          <div>
            <strong>Order sent!</strong>
            <p>The cook will review it soon. This page updates automatically.</p>
          </div>
        </div>
      )}
      {error && <Alert variant="warning">
        {error} <Button variant="link" className="p-0 align-baseline" onClick={() => setRefresh((value) => value + 1)}>Try again</Button>
      </Alert>}

      {!source && (
        <div className="orders-sign-in">
          <p className="text-body-secondary">Sign in with your mobile number to see your orders.</p>
          <OtpSignIn idPrefix="orders" onSignedIn={(session, remember) => onSignIn(session, remember)} />
        </div>
      )}

      {loading && (
        <Row xs={1} md={2} xl={3} className="g-4" aria-hidden="true">
          {[0, 1].map((key) => (
            <Col key={key}>
              <Card className="order-card placeholder-glow">
                <Placeholder xs={7} className="mb-3" /><Placeholder xs={12} className="mb-2" /><Placeholder xs={4} />
              </Card>
            </Col>
          ))}
        </Row>
      )}

      {source && orders?.length === 0 && (
        <div className="empty-state">
          <ClipboardList size={32} aria-hidden="true" />
          <h2>No orders yet</h2>
          <p>When you order a dish, you can follow it here.</p>
          <Button href={browseLink}>Browse dishes</Button>
        </div>
      )}

      {orders?.length > 0 && (
        <Row xs={1} md={2} xl={3} className="g-4">
          {orders.map((order) => (
            <Col key={order.id ?? order.trackingToken}>
              <OrderCard order={order} />
            </Col>
          ))}
        </Row>
      )}
    </section>
  );
}

const STEPS = [
  { status: 'PENDING', label: 'Requested', icon: Send },
  { status: 'APPROVED', label: 'Accepted', icon: ThumbsUp },
  { status: 'IN_PROGRESS', label: 'Cooking', icon: CookingPot },
  { status: 'READY', label: 'Ready', icon: PackageCheck },
];
const DISH_HUES = [210, 28, 140];
const priceFormat = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });
const relativeFormat = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

function OrderCard({ order }) {
  const declined = order.status === 'DECLINED';
  const current = STEPS.findIndex((step) => step.status === order.status);
  const hue = DISH_HUES[[...String(order.foodName)].reduce((sum, char) => sum + char.charCodeAt(0), 0) % DISH_HUES.length];

  return (
    <Card as="article" className={`order-card order-${order.status.toLowerCase()}`}>
      {order.status === 'READY' && <p className="order-ribbon"><PackageCheck size={16} aria-hidden="true" /> Ready to collect!</p>}
      <div className="order-card-top">
        <span className="order-dish" style={{ '--dish-hue': hue }}><Soup size={24} aria-hidden="true" /></span>
        <div className="order-card-title">
          <h3>{order.foodName}</h3>
          {order.cookName && <p>from <strong>{order.cookName}</strong></p>}
        </div>
        <Badge bg="" className={`status-label status-${order.status.toLowerCase()}`}>{orderLabels[order.status]}</Badge>
      </div>

      {declined ? (
        <p className="order-declined-note"><XCircle size={18} aria-hidden="true" /> The cook couldn’t take this order this time.</p>
      ) : (
        <ol className="order-steps" aria-label={`Progress: ${orderLabels[order.status]}`}>
          {STEPS.map(({ status, label, icon: Icon }, index) => (
            <li key={status} className={index < current ? 'is-done' : index === current ? 'is-current' : undefined}
              aria-current={index === current ? 'step' : undefined}>
              <span className="order-step-dot"><Icon size={15} aria-hidden="true" /></span>
              <span className="order-step-label">{label}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="order-card-footer">
        <span>
          {order.orderCount} {order.orderCount === 1 ? 'order' : 'orders'}
          {order.totalPrice != null && <> · <strong>{priceFormat.format(order.totalPrice)}</strong></>}
        </span>
        {order.orderedAt && <time dateTime={order.orderedAt}>{timeAgo(order.orderedAt)}</time>}
      </div>
    </Card>
  );
}

function timeAgo(value) {
  const minutes = Math.round((Date.parse(value) - Date.now()) / 60000);
  if (Math.abs(minutes) < 60) return relativeFormat.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relativeFormat.format(hours, 'hour');
  return relativeFormat.format(Math.round(hours / 24), 'day');
}
