import { useState } from 'react';
import { Soup } from 'lucide-react';
import { Button, Card, Form } from 'react-bootstrap';
import { FOOD_URL, request } from './api';
import CopyLink, { foodLink } from './CopyLink';

const priceFormat = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function FoodCard({ post, session, onSessionExpired, onOrderPlaced, now }) {
  const [ordering, setOrdering] = useState(false);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [quantity, setQuantity] = useState(1);
  const ownPost = session?.user.id === post.ownerId;
  const canOrder = post.orderAcceptUntil && Date.parse(post.orderAcceptUntil) > now;
  const orderCount = Math.min(quantity, post.remainingOrders);

  async function order(event) {
    event.preventDefault();
    if (ordering || !canOrder) return;
    const form = new FormData(event.currentTarget);
    setOrdering(true);
    setOrderError('');
    try {
      const tracking = await request(`${FOOD_URL}/${post.id}/guest-orders`, {
        method: 'POST',
        token: session?.token,
        body: {
          mobileNumber: form.get('mobileNumber').trim(),
          orderCount,
        },
        fallback: 'Could not place your order. Please try again.',
        errors: {
          400: 'Enter a valid mobile number and choose one or two orders.',
          404: 'This dish is no longer available.',
          409: 'This dish is closed, sold out, or you’ve reached the two-order limit.',
        },
      });
      onOrderPlaced(tracking.trackingToken);
      setShowOrderForm(false);
    } catch (error) {
      if (error.status === 401 && session) onSessionExpired(session.token);
      else setOrderError(error.message);
    } finally {
      setOrdering(false);
    }
  }

  return (
    <Card as="article" className="post-card h-100">
      <div className="post-card-top">
        <span className="dish-icon"><Soup size={21} aria-hidden="true" /></span>
        {post.price != null && <span className="dish-price">{priceFormat.format(post.price)} / order</span>}
      </div>
      <h3>{post.foodName}</h3>
      {post.description && <p className="post-description">{post.description}</p>}
      <dl className="dish-details">
        <div><dt>Cook</dt><dd>{post.ownerName}</dd></div>
        {post.servingsPerOrder != null && <div><dt>Servings per order</dt><dd>{post.servingsPerOrder}</dd></div>}
        {ownPost && <div><dt>Orders remaining</dt><dd>{post.remainingOrders}</dd></div>}
        {post.orderAcceptUntil && <div><dt>Order by</dt><dd><time dateTime={post.orderAcceptUntil}>{dateFormat.format(new Date(post.orderAcceptUntil))}</time></dd></div>}
      </dl>
      <div className="dish-actions">
        {canOrder && !ownPost && <Button type="button" disabled={ordering}
          aria-expanded={showOrderForm} onClick={() => setShowOrderForm((value) => !value)}>
          {showOrderForm ? 'Cancel' : 'Place order'}
        </Button>}
        {ownPost && <Button variant="outline-secondary" href="#kitchen">Manage post</Button>}
        <CopyLink url={foodLink(post.id)} label="Share dish" />
      </div>
      {canOrder && showOrderForm && <Form className="guest-order-form" onSubmit={order}>
        <label>Mobile number
          <Form.Control type="tel" name="mobileNumber" autoComplete="tel" defaultValue={session?.user.mobileNumber ?? ''} minLength="7" maxLength="32" required />
        </label>
        <label>Order count
          <Form.Select name="orderCount" value={orderCount} onChange={(event) => setQuantity(Number(event.target.value))}>
            <option value="1">1</option>
            {post.remainingOrders >= 2 && <option value="2">2</option>}
          </Form.Select>
        </label>
        <div className="order-summary"><span>Total for {orderCount} {orderCount === 1 ? 'order' : 'orders'}</span>
          <strong>{priceFormat.format(post.price * orderCount)}</strong>
        </div>
        <p className="field-hint">The cook will see this number and needs to approve your order.</p>
        {orderError && <p className="dish-feedback action-error" role="alert">{orderError}</p>}
        <Button type="submit" disabled={ordering}>
          {ordering ? 'Sending order…' : 'Request order'}
        </Button>
      </Form>}
    </Card>
  );
}
