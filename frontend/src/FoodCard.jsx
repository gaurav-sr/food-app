import { useState } from 'react';
import { CalendarClock, Clock, Package, ShoppingBag, Soup, Users } from 'lucide-react';
import { Badge, Button, Card, Form } from 'react-bootstrap';
import { FOOD_URL, request } from './api';
import CopyLink, { foodLink } from './CopyLink';
import OtpSignIn from './OtpSignIn';

const priceFormat = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function FoodCard({ post, session, onSessionExpired, onSignIn, onOrderPlaced, now }) {
  const [ordering, setOrdering] = useState(false);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [quantity, setQuantity] = useState(1);
  const ownPost = session?.user.id === post.ownerId;
  const canOrder = post.orderAcceptUntil && Date.parse(post.orderAcceptUntil) > now;
  const orderCount = Math.min(quantity, post.remainingOrders);

  async function placeOrder(account) {
    if (ordering || !canOrder) return;
    setOrdering(true);
    setOrderError('');
    try {
      const tracking = await request(`${FOOD_URL}/${post.id}/guest-orders`, {
        method: 'POST',
        token: account.token,
        body: { mobileNumber: account.user.mobileNumber, orderCount },
        fallback: 'Could not place your order. Please try again.',
        errors: {
          400: 'Choose one or two orders and try again.',
          404: 'This dish is no longer available.',
          409: 'This dish is closed, sold out, or you’ve reached the two-order limit.',
        },
      });
      setShowOrderForm(false);
      onOrderPlaced(tracking.trackingToken);
    } catch (error) {
      if (error.status === 401) onSessionExpired(account.token);
      else setOrderError(error.message);
    } finally {
      setOrdering(false);
    }
  }

  // A guest confirms their number with a one-time code: they are signed in (or their account is
  // created), then the order is placed on that account so it appears under My orders.
  async function signInAndOrder(account, remember) {
    onSignIn(account, remember);
    await placeOrder(account);
  }

  const minutesLeft = post.orderAcceptUntil ? Math.max(0, Math.round((Date.parse(post.orderAcceptUntil) - now) / 60000)) : null;
  const closingSoon = minutesLeft != null && minutesLeft <= 60;

  return (
    <Card as="article" className="post-card h-100">
      <div className="dish-media" style={{ '--dish-hue': dishHue(post.id) }}>
        <Soup size={48} strokeWidth={1.5} aria-hidden="true" />
        {post.price != null && <span className="dish-price">{priceFormat.format(post.price)}<small> / order</small></span>}
        {minutesLeft != null && <Badge bg="" className={`dish-deadline${closingSoon ? ' is-urgent' : ''}`}>
          <Clock size={14} aria-hidden="true" /> {closesIn(minutesLeft)}
        </Badge>}
      </div>
      <Card.Body className="post-card-body">
        <h3>{post.foodName}</h3>
        <p className="dish-cook">
          <span className="cook-avatar" aria-hidden="true">{post.ownerName?.slice(0, 1).toUpperCase()}</span>
          <span>by <strong>{post.ownerName}</strong></span>
        </p>
        {post.description && <p className="post-description">{post.description}</p>}
        <ul className="dish-meta" aria-label="Dish details">
          {post.servingsPerOrder != null && <li><Users size={15} aria-hidden="true" />
            {post.servingsPerOrder} {post.servingsPerOrder === 1 ? 'serving' : 'servings'} per order</li>}
          {post.orderAcceptUntil && <li><CalendarClock size={15} aria-hidden="true" />
            Order by <time dateTime={post.orderAcceptUntil}>{dateFormat.format(new Date(post.orderAcceptUntil))}</time></li>}
          {ownPost && <li><Package size={15} aria-hidden="true" /> {post.remainingOrders} orders remaining</li>}
        </ul>
        <div className="dish-actions">
          {canOrder && !ownPost && <Button type="button" disabled={ordering} variant={showOrderForm ? 'outline-secondary' : 'primary'}
            aria-expanded={showOrderForm} onClick={() => setShowOrderForm((value) => !value)}>
            {showOrderForm ? 'Cancel' : <><ShoppingBag size={17} aria-hidden="true" /> Order now</>}
          </Button>}
          {ownPost && <Button variant="outline-secondary" href="#kitchen">Manage post</Button>}
          <CopyLink url={foodLink(post.id)} label="Share" />
        </div>
        {canOrder && showOrderForm && <div className="guest-order-form">
          <Form.Group controlId={`count-${post.id}`}>
            <Form.Label>Number of orders</Form.Label>
            <Form.Select value={orderCount} onChange={(event) => setQuantity(Number(event.target.value))}>
              <option value="1">1</option>
              {post.remainingOrders >= 2 && <option value="2">2</option>}
            </Form.Select>
          </Form.Group>
          <div className="order-summary"><span>Total for {orderCount} {orderCount === 1 ? 'order' : 'orders'}</span>
            <strong>{priceFormat.format(post.price * orderCount)}</strong>
          </div>
          {session ? <>
            <p className="field-hint">
              Ordering as <strong>{session.user.displayName}</strong> ({session.user.mobileNumber}).
              The cook will see this number and needs to approve your order.
            </p>
            {orderError && <p className="dish-feedback action-error" role="alert">{orderError}</p>}
            <Button disabled={ordering} onClick={() => placeOrder(session)}>
              {ordering ? 'Sending order…' : 'Request order'}
            </Button>
          </> : (
            <OtpSignIn compact idPrefix={`order-${post.id}`} onSignedIn={signInAndOrder}
              actionLabel={(newUser) => (newUser ? 'Create account & order' : 'Verify & order')} />
          )}
        </div>}
      </Card.Body>
    </Card>
  );
}

function closesIn(minutes) {
  if (minutes < 1) return 'Closing now';
  if (minutes < 60) return `Closes in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Closes in ${hours} h`;
  const days = Math.round(hours / 24);
  return `Closes in ${days} ${days === 1 ? 'day' : 'days'}`;
}

const DISH_HUES = [210, 28, 140]; // light blue, light orange, light green

export function dishHue(id) {
  let hash = 0;
  for (const char of String(id)) hash = (hash * 31 + char.charCodeAt(0)) % 997;
  return DISH_HUES[hash % DISH_HUES.length];
}
