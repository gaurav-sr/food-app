import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Card, Col, Row } from 'react-bootstrap';
import { API_BASE_URL, request } from './api';

export const orderLabels = {
  PENDING: 'Pending approval',
  APPROVED: 'Approved',
  DECLINED: 'Declined',
  IN_PROGRESS: 'In progress',
  READY: 'Ready for pickup',
};

export default function OrderReceipts({ tokens, accountToken, onSessionExpired, browseLink, justPlaced }) {
  const [receipts, setReceipts] = useState({});
  const [accountOrders, setAccountOrders] = useState(null);
  const [accountError, setAccountError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!accountToken && tokens.length === 0) return;
    let controller;

    async function load() {
      controller?.abort();
      const run = new AbortController();
      controller = run;
      if (accountToken) {
        try {
          const orders = await request(`${API_BASE_URL}/orders/mine`, {
            token: accountToken,
            signal: run.signal,
            fallback: 'Could not load your orders. Try refreshing.',
            errors: { 404: 'This backend does not have order history. Restart it from the current checkout, then sign in again.' },
          });
          if (!run.signal.aborted) {
            setAccountOrders(orders);
            setAccountError('');
          }
        } catch (error) {
          if (!run.signal.aborted) {
            if (error.status === 401) onSessionExpired(accountToken);
            else setAccountError(error instanceof TypeError ? 'Could not reach the backend. Check that it is running, then refresh.' : error.message);
          }
        }
        return;
      }
      const entries = await Promise.all(tokens.map(async (token) => {
        try {
          const order = await request(`${API_BASE_URL}/orders/track/${encodeURIComponent(token)}`, {
            signal: run.signal,
            fallback: 'Could not check the order status.',
            errors: { 400: 'This tracking link is invalid.', 404: 'This tracking link could not be found.' },
          });
          return [token, { order }];
        } catch (error) {
          return [token, { error: error.message }];
        }
      }));
      if (!run.signal.aborted) setReceipts(Object.fromEntries(entries));
    }

    load();
    const timer = window.setInterval(load, 15000);
    return () => {
      window.clearInterval(timer);
      controller?.abort();
    };
  }, [tokens, accountToken, onSessionExpired, refresh]);

  const entries = accountToken ? (accountOrders ?? []).map((order) => ({ key: order.id, order }))
    : tokens.map((token) => ({ key: token, ...receipts[token] }));
  const loadingAccount = accountToken && !accountOrders && !accountError;

  return (
    <section className="page" id="my-orders" aria-labelledby="my-orders-title">
      <header className="page-heading page-heading-actions">
        <div><h1 id="my-orders-title">My orders</h1><p>Check whether the cook has approved your order or it’s ready to collect.</p></div>
        {(accountToken || tokens.length > 0) &&
        <Button variant="outline-secondary" onClick={() => setRefresh((value) => value + 1)}>
          Refresh status
        </Button>}
      </header>
      {justPlaced && <p className="success-banner" role="status">Order sent. Check back here for updates.</p>}
      {accountError && <Alert variant="warning">{accountError}</Alert>}
      {loadingAccount && <p role="status">Loading your orders…</p>}
      {!entries.length && !loadingAccount && !accountError && <div className="empty-state">
        <p>{accountToken ? 'You haven’t placed an order with this account yet.' : 'No orders are saved on this device.'}</p>
        <Button href={browseLink}>Browse dishes</Button>
      </div>}
      <Row xs={1} sm={2} lg={3} className="g-3">
        {entries.map((receipt) => (
            <Col key={receipt.key}>
              <Card as="article" className="receipt-item h-100">
              {receipt?.order ? (
                <>
                  <div className="kitchen-item-heading">
                    <h3>{receipt.order.foodName}</h3>
                    <Badge bg="" className={`status-label status-${receipt.order.status.toLowerCase()}`} role="status">
                      {orderLabels[receipt.order.status]}
                    </Badge>
                  </div>
                  <p>Order count: {receipt.order.orderCount}</p>
                </>
              ) : receipt?.error ? <p role="alert">{receipt.error}</p> : <p role="status">Checking order status…</p>}
            </Card>
            </Col>
        ))}
      </Row>
    </section>
  );
}
