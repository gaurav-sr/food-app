import { useEffect, useRef, useState } from 'react';
import {
  CalendarClock, Check, ChefHat, ClipboardList, Hourglass, Megaphone, MessageSquareText, Search, Send, Soup, Users, X,
} from 'lucide-react';
import { Alert, Badge, Button, Col, Form, Row } from 'react-bootstrap';
import { API_BASE_URL, FOOD_URL, request } from './api';
import FoodCard from './FoodCard';
import OtpSignIn from './OtpSignIn';
import { compactDate, fullDateTime } from './dates';
import { startLiveUpdates } from './live';
import { notify } from './toast';

export const REQUESTS_URL = `${API_BASE_URL}/requests`;
export const priceFormat = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });
const HOUR = 60 * 60 * 1000;

const cravingIdeas = ['Rajma chawal', 'Dal and roti', 'Biryani', 'Idli sambhar'];

// "What are you craving today?" — the visitor types what they'd like in plain English and we look for it.
export function CravingBox({ onSearch, initial = '' }) {
  const [craving, setCraving] = useState(initial);

  function submit(event) {
    event.preventDefault();
    const text = craving.trim();
    if (text) onSearch(text);
  }

  return (
    <form className="craving" onSubmit={submit} role="search">
      <label htmlFor="craving-input" className="craving-label">What are you craving today?</label>
      <div className="craving-field">
        <input id="craving-input" type="text" value={craving} maxLength={160} autoComplete="off"
          placeholder="e.g. roti, dal and a simple veg sabzi" onChange={(event) => setCraving(event.target.value)} />
        <button type="submit" className="craving-send" disabled={!craving.trim()} aria-label="Find it">
          <Send size={17} aria-hidden="true" /><span className="craving-send-text">Find it</span>
        </button>
      </div>
      <div className="craving-ideas" aria-label="Ideas">
        {cravingIdeas.map((idea) => (
          <button type="button" key={idea} onClick={() => { setCraving(idea); onSearch(idea); }}>{idea}</button>
        ))}
      </div>
    </form>
  );
}

// Dishes open for orders that match the craving; when there are none, says so.
export function CravingResults({
  craving, searchId, session, now, onClose, onBrowseAll, onSessionExpired, onSignIn, onOrderPlaced, onAsked,
}) {
  const [matches, setMatches] = useState(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const section = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setMatches(null);
    setError('');
    setAsking(false);
    request(`${FOOD_URL}/search?q=${encodeURIComponent(craving)}`, {
      signal: controller.signal, fallback: 'Could not search dishes right now.',
    })
      .then((found) => setMatches(found))
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [craving, searchId, retry]);

  // Bring the answer into view each time the visitor searches.
  useEffect(() => {
    section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [searchId]);

  return (
    <section className="craving-results" ref={section} aria-labelledby="craving-results-title" aria-busy={matches === null && !error}>
      <div className="craving-results-head">
        <div>
          <p className="eyebrow"><Search size={14} aria-hidden="true" /> You’re craving</p>
          <h2 id="craving-results-title">“{craving}”</h2>
          <p className="craving-results-count" role="status">
            {error ? 'Search didn’t work this time.'
              : matches === null ? 'Looking for it…'
                : matches.length === 0 ? 'No dish matches yet'
                  : `${matches.length} ${matches.length === 1 ? 'dish matches' : 'dishes match'}`}
          </p>
        </div>
        <button type="button" className="craving-close" onClick={onClose} aria-label="Close results"><X size={18} aria-hidden="true" /></button>
      </div>

      {error && <Alert variant="warning" className="d-flex align-items-center flex-wrap gap-2">
        {error} <Button variant="link" className="p-0" onClick={() => setRetry((value) => value + 1)}>Try again</Button>
      </Alert>}

      {matches?.length > 0 && (
        <Row xs={1} md={2} lg={3} className="g-4">
          {matches.map(({ post, matched }) => (
            <Col key={post.id} className="craving-match">
              <p className="craving-match-why">Matches <strong>{matched.join(', ')}</strong></p>
              <FoodCard post={post} session={session} now={now}
                onSessionExpired={onSessionExpired} onSignIn={onSignIn} onOrderPlaced={onOrderPlaced} />
            </Col>
          ))}
        </Row>
      )}

      {matches?.length === 0 && !asking && (
        <div className="empty-state craving-none">
          <Soup size={32} aria-hidden="true" />
          <h3>No one’s cooking that right now</h3>
          <p>Ask the neighbours who cook — anyone who can make it will send you an offer.</p>
          <div className="d-flex flex-wrap justify-content-center gap-2">
            <Button onClick={() => setAsking(true)}><Megaphone size={17} aria-hidden="true" /> Ask neighbours to make it</Button>
            <Button variant="outline-secondary" onClick={onBrowseAll}>See all dishes</Button>
          </div>
        </div>
      )}

      {matches?.length > 0 && !asking && (
        <p className="craving-not-quite">
          Not quite what you want?{' '}
          <Button variant="link" className="p-0 align-baseline" onClick={() => setAsking(true)}>Ask neighbours to make exactly this</Button>
        </p>
      )}

      {asking && <AskNeighbours key={searchId} craving={craving} session={session} onSignIn={onSignIn}
        onSessionExpired={onSessionExpired} onCancel={() => setAsking(false)}
        onAsked={(created) => { setAsking(false); onAsked(created); }} />}
    </section>
  );
}

function roundUpToQuarter(date) {
  const rounded = new Date(date);
  rounded.setSeconds(0, 0);
  rounded.setMinutes(Math.ceil(rounded.getMinutes() / 15) * 15);
  return rounded;
}

// One-tap "when do you need it" choices. "Tonight 8 pm" only shows while it's more than 90 minutes away.
function whenChoices() {
  const now = new Date();
  const tonight = new Date(now);
  tonight.setHours(20, 0, 0, 0);
  const tomorrowLunch = new Date(now);
  tomorrowLunch.setDate(now.getDate() + 1);
  tomorrowLunch.setHours(13, 0, 0, 0);
  return [
    ['In 2 hours', roundUpToQuarter(new Date(now.getTime() + 2 * HOUR))],
    ...(tonight.getTime() - now.getTime() > 1.5 * HOUR ? [['Tonight 8 pm', tonight]] : []),
    ['Tomorrow lunch', tomorrowLunch],
  ].map(([label, date]) => ({ label, iso: date.toISOString() }));
}

// The "ask neighbours" form: what, how many, by when, and optionally a budget and notes.
function AskNeighbours({ craving, session, onSignIn, onSessionExpired, onCancel, onAsked }) {
  const [choices] = useState(whenChoices);
  const [text, setText] = useState(craving);
  const [servings, setServings] = useState(1);
  const [neededBy, setNeededBy] = useState(choices[1]?.iso ?? choices[0].iso);
  const [budget, setBudget] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = text.trim().length >= 3;

  async function send(account) {
    if (busy || !ready) return;
    setBusy(true);
    setError('');
    try {
      const created = await request(REQUESTS_URL, {
        method: 'POST',
        token: account.token,
        body: { text: text.trim(), servings, neededBy, budget: budget === '' ? null : Number(budget), notes: notes.trim() },
        fallback: 'Could not send your request. Please try again.',
        errors: { 400: 'Check the details and try again.' },
      });
      notify('Asked! We’ll show you offers from cooks here.');
      onAsked(created);
    } catch (failure) {
      if (failure.status === 401) onSessionExpired(account.token);
      else setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  // Signed out: confirm a mobile number first, then send the request on that account.
  async function signInAndSend(account, remember) {
    onSignIn(account, remember);
    await send(account);
  }

  return (
    // A <div>, not a <form>: the inline sign-in below has its own form, and forms can't be nested.
    <div className="ask-form" role="group" aria-labelledby="ask-form-title">
      <div className="ask-form-head">
        <h3 id="ask-form-title"><Megaphone size={20} aria-hidden="true" /> Ask neighbours to cook it</h3>
        <p>Cooks nearby see your request and can offer a price and time. You choose who cooks.</p>
      </div>
      <Form.Group controlId="ask-text">
        <Form.Label>What would you like?</Form.Label>
        <Form.Control value={text} maxLength={160} onChange={(event) => setText(event.target.value)} />
      </Form.Group>
      <div className="ask-form-row">
        <Form.Group controlId="ask-servings" className="ask-servings">
          <Form.Label>Servings</Form.Label>
          <Form.Select value={servings} onChange={(event) => setServings(Number(event.target.value))}>
            {Array.from({ length: 8 }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{count}</option>)}
          </Form.Select>
        </Form.Group>
        <fieldset className="ask-when">
          <legend className="form-label">Needed by</legend>
          <div className="ask-when-choices">
            {choices.map((choice) => (
              <button type="button" key={choice.label} aria-pressed={neededBy === choice.iso}
                onClick={() => setNeededBy(choice.iso)}>{choice.label}</button>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="ask-form-row">
        <Form.Group controlId="ask-budget" className="ask-budget">
          <Form.Label>Budget <span className="text-body-secondary">(optional, €)</span></Form.Label>
          <Form.Control type="number" min="0" step="0.5" inputMode="decimal" value={budget}
            onChange={(event) => setBudget(event.target.value)} placeholder="e.g. 10" />
        </Form.Group>
        <Form.Group controlId="ask-notes" className="flex-grow-1">
          <Form.Label>Notes <span className="text-body-secondary">(allergies, spice level…)</span></Form.Label>
          <Form.Control value={notes} maxLength={300} onChange={(event) => setNotes(event.target.value)} placeholder="e.g. no peanuts, mild please" />
        </Form.Group>
      </div>
      {error && <p className="action-error mb-0" role="alert">{error}</p>}
      {session ? (
        <div className="ask-form-actions">
          <Button disabled={busy || !ready} onClick={() => send(session)}><Send size={16} aria-hidden="true" /> {busy ? 'Asking…' : 'Ask neighbours'}</Button>
          <Button variant="outline-secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
        </div>
      ) : (
        <div className="ask-form-signin">
          <p className="mb-2">Confirm your mobile number so cooks can reach you once you choose one.</p>
          <OtpSignIn compact idPrefix="ask" onSignedIn={signInAndSend}
            actionLabel={(newUser) => (newUser ? 'Create account & ask' : 'Verify & ask')} />
        </div>
      )}
    </div>
  );
}

const requestLabels = {
  OPEN: 'Waiting for cooks', COOK_CHOSEN: 'Cook chosen', CANCELLED: 'Cancelled', EXPIRED: 'Expired',
};

// The signed-in person's requests, with offers as they come in. Refreshes every 15 seconds.
export function MyRequests({ session, version, onSessionExpired }) {
  const [requests, setRequests] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const token = session.token;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const mine = await request(`${REQUESTS_URL}/mine`, { token, signal: controller.signal });
        setRequests(mine);
        setError('');
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (failure.status === 401) onSessionExpired(token);
      }
    }
    load();
    const stop = startLiveUpdates(load, 15000);
    return () => { controller.abort(); stop(); };
  }, [token, version, reload, onSessionExpired]);

  async function choose(item, offer) {
    setBusyId(item.id);
    setError('');
    try {
      await request(`${REQUESTS_URL}/${item.id}/offers/${offer.id}/accept`, {
        method: 'POST', token, fallback: 'Could not choose this cook. Please try again.',
        errors: { 409: 'This offer or request is no longer available. Refresh to see the latest.' },
      });
      notify(`${offer.cookName.split(' ')[0]} is cooking it! Follow it in My orders.`);
      setReload((value) => value + 1);
    } catch (failure) {
      if (failure.status === 401) onSessionExpired(token);
      else setError(failure.message);
    } finally {
      setBusyId(null);
    }
  }

  async function cancel(id) {
    setBusyId(id);
    setError('');
    try {
      await request(`${REQUESTS_URL}/${id}/cancel`, {
        method: 'POST', token, fallback: 'Could not cancel the request.',
        errors: { 409: 'A cook has already been chosen for this request.' },
      });
      notify('Request cancelled');
      setReload((value) => value + 1);
    } catch (failure) {
      if (failure.status === 401) onSessionExpired(token);
      else setError(failure.message);
    } finally {
      setBusyId(null);
    }
  }

  // Open requests, plus anything from the last day so people see how it ended.
  const recent = requests.filter((item) => item.status === 'OPEN'
    || Date.now() - Date.parse(item.createdAt) < 24 * HOUR);
  if (recent.length === 0) return null;

  return (
    <section className="my-requests" aria-labelledby="my-requests-title">
      <h2 id="my-requests-title">Your requests</h2>
      {error && <Alert variant="warning">{error}</Alert>}
      <div className="my-requests-list">
        {recent.map((item) => {
          const offers = item.offers.filter((offer) => offer.status !== 'DECLINED' || item.status !== 'OPEN');
          return (
            <article key={item.id} className={`request-card request-${item.status.toLowerCase()}`}>
              <header className="request-card-head">
                <div>
                  <h3>{item.text}</h3>
                  <p className="request-meta">
                    <span><Users size={14} aria-hidden="true" /> {item.servings} {item.servings === 1 ? 'serving' : 'servings'}</span>
                    <span><CalendarClock size={14} aria-hidden="true" /> by <time dateTime={item.neededBy}
                      title={fullDateTime(item.neededBy)}>{compactDate(item.neededBy)}</time></span>
                    {item.budget != null && <span>Budget {priceFormat.format(item.budget)}</span>}
                  </p>
                </div>
                <Badge bg="" className={`request-status request-status-${item.status.toLowerCase()}`}>{requestLabels[item.status]}</Badge>
              </header>
              {item.status === 'OPEN' && offers.length === 0 && (
                <p className="request-waiting"><Hourglass size={15} aria-hidden="true" /> Shared with neighbours who cook. Offers will appear here.</p>
              )}
              {offers.length > 0 && (
                <ul className="offer-list">
                  {offers.map((offer) => (
                    <li key={offer.id} className={`offer offer-${offer.status.toLowerCase()}`}>
                      <span className="offer-cook"><ChefHat size={16} aria-hidden="true" /> <strong>{offer.cookName}</strong></span>
                      <span className="offer-price">{priceFormat.format(offer.price)}</span>
                      <span className="offer-ready">ready <time dateTime={offer.readyAt}>{compactDate(offer.readyAt)}</time></span>
                      {offer.note && <span className="offer-note">“{offer.note}”</span>}
                      {item.status === 'OPEN' && offer.status === 'OFFERED' && (
                        <Button size="sm" className="offer-choose" disabled={busyId === item.id} onClick={() => choose(item, offer)}>
                          <Check size={15} aria-hidden="true" /> Choose
                        </Button>
                      )}
                      {offer.status === 'ACCEPTED' && <span className="offer-chosen"><Check size={15} aria-hidden="true" /> Chosen</span>}
                    </li>
                  ))}
                </ul>
              )}
              {item.status === 'COOK_CHOSEN' && (
                <p className="request-chosen">
                  <ChefHat size={16} aria-hidden="true" /> {item.offers.find((offer) => offer.status === 'ACCEPTED')?.cookName ?? 'Your cook'} is
                  cooking it. <a href="#my-orders"><ClipboardList size={15} aria-hidden="true" /> Follow it in My orders</a>
                </p>
              )}
              {item.status === 'OPEN' && (
                <div className="request-actions">
                  <Button size="sm" variant="outline-secondary" disabled={busyId === item.id} onClick={() => cancel(item.id)}>
                    <X size={15} aria-hidden="true" /> Cancel request
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

// datetime-local values are in local time, without a zone: "2026-12-05T19:45".
function toLocalInput(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// A cook's offer form: total price, ready time and a note. Starts at the budget and 15 minutes before it's needed.
function OfferForm({ item, token, onDone, onCancel, onSessionExpired }) {
  const neededBy = new Date(item.neededBy);
  const earliest = new Date(Date.now() + 15 * 60 * 1000);
  const suggested = new Date(Math.max(earliest.getTime(), neededBy.getTime() - 15 * 60 * 1000));
  const [price, setPrice] = useState(item.myOffer?.price ?? item.budget ?? '');
  const [readyAt, setReadyAt] = useState(toLocalInput(item.myOffer ? new Date(item.myOffer.readyAt) : roundUpToQuarter(suggested)));
  const [note, setNote] = useState(item.myOffer?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = Number(price) >= 0.5 && readyAt;

  async function send(event) {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      await request(`${REQUESTS_URL}/${item.id}/offers`, {
        method: 'POST', token,
        body: { price: Number(price), readyAt: new Date(readyAt).toISOString(), note: note.trim() },
        fallback: 'Could not send your offer. Please try again.',
        errors: { 400: 'Check the price and make sure the ready time is in the future.', 409: 'This request is no longer taking offers.' },
      });
      notify(item.myOffer ? 'Offer updated' : `Offer sent to ${item.requesterName}`);
      onDone();
    } catch (failure) {
      if (failure.status === 401) onSessionExpired(token);
      else setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="offer-form" onSubmit={send}>
      <Form.Group controlId={`offer-price-${item.id}`} className="offer-form-price">
        <Form.Label>Your price (€, total)</Form.Label>
        <Form.Control type="number" min="0.5" step="0.5" inputMode="decimal" required value={price}
          onChange={(event) => setPrice(event.target.value)} />
      </Form.Group>
      <Form.Group controlId={`offer-ready-${item.id}`} className="offer-form-ready">
        <Form.Label>Ready by</Form.Label>
        <Form.Control type="datetime-local" required value={readyAt} min={toLocalInput(new Date())}
          onChange={(event) => setReadyAt(event.target.value)} />
      </Form.Group>
      <Form.Group controlId={`offer-note-${item.id}`} className="offer-form-note">
        <Form.Label>Note <span className="text-body-secondary">(optional)</span></Form.Label>
        <Form.Control value={note} maxLength={200} placeholder="e.g. Can make it less spicy"
          onChange={(event) => setNote(event.target.value)} />
      </Form.Group>
      {error && <p className="action-error mb-0" role="alert">{error}</p>}
      <div className="offer-form-actions">
        <Button type="submit" size="sm" disabled={busy || !ready}><Send size={15} aria-hidden="true" /> {busy ? 'Sending…' : item.myOffer ? 'Update offer' : 'Send offer'}</Button>
        <Button size="sm" variant="outline-secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
      </div>
    </form>
  );
}

// For cooks (kitchen "Requests" tab): what neighbours are asking for, and the cook's own offers.
export function CookRequests({ requests, token, loading, onChanged, onSessionExpired }) {
  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  async function withdraw(item) {
    setBusyId(item.id);
    setError('');
    try {
      await request(`${REQUESTS_URL}/${item.id}/offers/${item.myOffer.id}/withdraw`, {
        method: 'POST', token, fallback: 'Could not withdraw the offer.',
        errors: { 409: 'This offer can no longer be withdrawn — it may have been chosen.' },
      });
      notify('Offer withdrawn');
      onChanged();
    } catch (failure) {
      if (failure.status === 401) onSessionExpired(token);
      else setError(failure.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="dish-list cook-requests" aria-label="Requests from neighbours">
      {error && <Alert variant="warning">{error}</Alert>}
      {!loading && requests.length === 0 && (
        <div className="empty-state">
          <Megaphone size={32} aria-hidden="true" />
          <h2>No requests right now</h2>
          <p>When a neighbour asks for something no one is cooking, it shows up here so you can offer to make it.</p>
        </div>
      )}
      {requests.map((item) => (
        <article key={item.id} className={`request-card cook-request${item.myOffer ? ' has-offer' : ''}`}>
          <header className="request-card-head">
            <div>
              <h3><span className="cook-request-who">{item.requesterName} wants</span> {item.text}</h3>
              <p className="request-meta">
                <span><Users size={14} aria-hidden="true" /> {item.servings} {item.servings === 1 ? 'serving' : 'servings'}</span>
                <span><CalendarClock size={14} aria-hidden="true" /> by <time dateTime={item.neededBy}
                  title={fullDateTime(item.neededBy)}>{compactDate(item.neededBy)}</time></span>
                {item.budget != null && <span>Budget {priceFormat.format(item.budget)}</span>}
                <span>{item.offerCount === 0 ? 'No offers yet' : `${item.offerCount} ${item.offerCount === 1 ? 'offer' : 'offers'} so far`}</span>
              </p>
            </div>
          </header>
          {item.notes && <p className="cook-request-notes"><MessageSquareText size={15} aria-hidden="true" /> {item.notes}</p>}
          {editing === item.id ? (
            <OfferForm item={item} token={token} onSessionExpired={onSessionExpired}
              onCancel={() => setEditing(null)} onDone={() => { setEditing(null); onChanged(); }} />
          ) : item.myOffer ? (
            <div className="cook-request-mine">
              <span><Check size={15} aria-hidden="true" /> You offered <strong>{priceFormat.format(item.myOffer.price)}</strong>,
                ready <time dateTime={item.myOffer.readyAt}>{compactDate(item.myOffer.readyAt)}</time>. Waiting for {item.requesterName} to choose.</span>
              <span className="d-flex gap-2">
                <Button size="sm" variant="outline-secondary" onClick={() => setEditing(item.id)}>Change</Button>
                <Button size="sm" variant="outline-danger" disabled={busyId === item.id} onClick={() => withdraw(item)}>Withdraw</Button>
              </span>
            </div>
          ) : (
            <div className="request-actions">
              <Button size="sm" onClick={() => setEditing(item.id)}><ChefHat size={15} aria-hidden="true" /> I can cook this</Button>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
