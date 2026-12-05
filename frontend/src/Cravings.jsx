import { useEffect, useRef, useState } from 'react';
import { Search, Send, Soup, X } from 'lucide-react';
import { Alert, Button, Col, Row } from 'react-bootstrap';
import { FOOD_URL, request } from './api';
import FoodCard from './FoodCard';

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
  craving, searchId, session, now, onClose, onBrowseAll, onSessionExpired, onSignIn, onOrderPlaced,
}) {
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const section = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setMatches(null);
    setError('');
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

      {matches?.length === 0 && (
        <div className="empty-state craving-none">
          <Soup size={32} aria-hidden="true" />
          <h3>No one’s cooking that right now</h3>
          <p>Try other words, or see everything that’s on the table today.</p>
          <Button variant="outline-secondary" onClick={onBrowseAll}>See all dishes</Button>
        </div>
      )}
    </section>
  );
}
