import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, ChefHat, Clock, CookingPot, HandPlatter, House, Plus, Search, Send, Soup, Sparkles, UtensilsCrossed, X,
} from 'lucide-react';
import { Alert, Button, Card, Col, Form, InputGroup, Placeholder, Row } from 'react-bootstrap';
import FoodCard from './FoodCard';
import { notify } from './toast';

const sorters = {
  closing: (a, b) => Date.parse(a.orderAcceptUntil) - Date.parse(b.orderAcceptUntil),
  newest: (a, b) => Date.parse(b.createdAt ?? 0) - Date.parse(a.createdAt ?? 0),
  price: (a, b) => (a.price ?? 0) - (b.price ?? 0),
};

// A steel thali seen from above: katoris (small bowls) around the rim, rice and a roti in the middle.
const katoris = [
  { x: 32, y: 15, fill: '#f2b233' }, // dal
  { x: 49, y: 32, fill: '#7cad4a' }, // sabzi
  { x: 32, y: 49, fill: '#c8502d' }, // curry
  { x: 15, y: 32, fill: '#f6f1e4' }, // raita
];

function ThaliIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="31" fill="#cfd8e3" />
      <circle cx="32" cy="32" r="27.5" fill="#e9eef4" />
      <circle cx="32" cy="32" r="27.5" fill="none" stroke="#ffffff" strokeWidth="1.2" opacity=".8" />
      {katoris.map(({ x, y, fill }) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="8.6" fill="#b9c4d1" />
          <circle cx={x} cy={y} r="7.2" fill={fill} />
          <circle cx={x - 2.2} cy={y - 2.2} r="1.6" fill="#ffffff" opacity=".45" />
        </g>
      ))}
      <ellipse cx="28" cy="34" rx="7" ry="6" fill="#fffdf6" stroke="#e8e0cc" strokeWidth=".8" />
      <circle cx="37" cy="30" r="6" fill="#e3b779" stroke="#c9934f" strokeWidth=".8" />
      <circle cx="35.6" cy="28.8" r=".9" fill="#a8692e" opacity=".7" />
      <circle cx="38.4" cy="31.4" r=".8" fill="#a8692e" opacity=".7" />
    </svg>
  );
}

function SkeletonCard() {
  return (
    <Card className="post-card h-100" aria-hidden="true">
      <div className="dish-media placeholder-glow"><Placeholder className="w-100 h-100" /></div>
      <Card.Body className="d-grid gap-2">
        <Placeholder as="h3" animation="glow"><Placeholder xs={8} /></Placeholder>
        <Placeholder animation="glow"><Placeholder xs={12} /> <Placeholder xs={7} /></Placeholder>
        <Placeholder.Button xs={5} aria-hidden="true" />
      </Card.Body>
    </Card>
  );
}

function ActionTiles({ session, dishCount, isLoading, onPostDish, onBrowse }) {
  return (
    <Row xs={1} className="g-2 action-tiles">
      <Col>
        <a className="action-tile action-post" href="#kitchen" onClick={(event) => {
          if (!session) return;
          event.preventDefault();
          onPostDish();
        }}>
          <span className="action-icon"><CookingPot size={20} aria-hidden="true" /></span>
          <span className="action-text">
            <strong>{session ? <><span className="tile-lead">Post a</span> <em>dish</em></> : <><span className="tile-lead">Love to</span> <em>cook?</em></>}</strong>
            <span>{session ? 'Share what you’re cooking tonight' : 'Share it with your street'}</span>
          </span>
          <ArrowRight className="action-arrow" size={18} aria-hidden="true" />
        </a>
      </Col>
      <Col>
        <a className="action-tile action-browse" href="#dishes" onClick={(event) => {
          event.preventDefault();
          onBrowse();
        }}>
          <span className="action-icon"><UtensilsCrossed size={20} aria-hidden="true" /></span>
          <span className="action-text">
            <strong><span className="tile-lead">On the table</span> <em>today</em></strong>
            <span>{isLoading ? 'Find home-cooked food near you'
              : dishCount > 0 ? `${dishCount} ${dishCount === 1 ? 'dish' : 'dishes'} open for orders now`
                : 'See what neighbours are cooking'}</span>
          </span>
          <ArrowRight className="action-arrow" size={18} aria-hidden="true" />
        </a>
      </Col>
    </Row>
  );
}

const cravingIdeas = ['Rajma chawal', 'Fresh rotis', 'Biryani', 'Something sweet'];

// "What are you craving?" — lets a visitor say what food they'd like. UI only for now: nothing is saved yet.
function CravingBox() {
  const [craving, setCraving] = useState('');
  const [sent, setSent] = useState('');

  function submit(event) {
    event.preventDefault();
    const text = craving.trim();
    if (!text) return;
    setSent(text);
    notify('Thanks — neighbours who cook will see what you’re craving');
  }

  if (sent) {
    return (
      <div className="craving craving-sent" role="status">
        <Sparkles size={18} aria-hidden="true" />
        <p className="mb-0">Got it — you’re craving <strong>{sent}</strong>. We’ll let neighbours who cook know.</p>
        <button type="button" className="craving-change" onClick={() => { setCraving(sent); setSent(''); }}>Change</button>
      </div>
    );
  }

  return (
    <form className="craving" onSubmit={submit}>
      <label htmlFor="craving-input" className="craving-label">What are you craving today?</label>
      <div className="craving-field">
        <input id="craving-input" type="text" value={craving} maxLength={120} autoComplete="off"
          placeholder="e.g. home-style dal, fresh rotis…" onChange={(event) => setCraving(event.target.value)} />
        <button type="submit" className="craving-send" disabled={!craving.trim()} aria-label="Tell neighbours">
          <Send size={17} aria-hidden="true" /><span className="craving-send-text">Ask</span>
        </button>
      </div>
      <div className="craving-ideas" aria-label="Ideas">
        {cravingIdeas.map((idea) => (
          <button type="button" key={idea} onClick={() => setCraving(idea)}>{idea}</button>
        ))}
      </div>
    </form>
  );
}

function Hero({ session, dishCount, isLoading, onPostDish, onBrowse }) {
  const tiles = <ActionTiles session={session} dishCount={dishCount} isLoading={isLoading} onPostDish={onPostDish} onBrowse={onBrowse} />;
  if (session) {
    // Signed in: one clear action. The dish list is right below, so no "Browse dishes" tile.
    return (
      <section className="hero hero-compact hero-greeting" aria-labelledby="browse-title">
        <div>
          <p className="eyebrow">Welcome back</p>
          <h1 id="browse-title">Hi {session.user.displayName.split(' ')[0]}, what’s cooking?</h1>
          {!isLoading && <p className="hero-lead">{dishCount > 0
            ? `${dishCount} ${dishCount === 1 ? 'dish is' : 'dishes are'} open for orders below.`
            : 'Nothing is open for orders right now — share something you’re cooking.'}</p>}
        </div>
        <Button className="hero-post" onClick={onPostDish}><Plus size={18} aria-hidden="true" /> Post a dish</Button>
      </section>
    );
  }
  return (
    <section className="hero hero-landing" aria-labelledby="browse-title">
      <div className="hero-intro">
        <p className="eyebrow"><HandPlatter size={16} aria-hidden="true" /> Home cooking, shared locally</p>
        <h1 id="browse-title" className="hero-title"><span className="hero-title-lead">Home Food</span><br /><em>From Home</em></h1>
        <ul className="hero-highlights">
          <li><Clock size={16} aria-hidden="true" /> Fresh dishes daily</li>
          <li><ChefHat size={16} aria-hidden="true" /> Cooked by neighbours</li>
        </ul>
      </div>
      <div className="hero-craving">
        <CravingBox />
      </div>
      <div className="hero-art-wrap">
        <div className="hero-art" aria-hidden="true">
          <div className="hero-plate"><House size={96} strokeWidth={1.3} /></div>
          <ThaliIcon className="hero-mini-plate hero-mini-plate-orange" />
          <ThaliIcon className="hero-mini-plate hero-mini-plate-green" />
        </div>
      </div>
      <div className="hero-actions-col">
        {tiles}
      </div>
    </section>
  );
}

export default function BrowsePage({
  sharedFoodId, session, posts, isLoading, feedError, onRetry, browseLink, now, onSessionExpired, onOrderPlaced, onPostDish, onSignIn,
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('closing');
  // Signed out, the dish list stays hidden until "On the table today" is clicked (or the page is opened at #dishes).
  const [showDishes, setShowDishes] = useState(() => window.location.hash === '#dishes');
  const scrollToDishes = useRef(false);
  const dishesVisible = Boolean(session) || showDishes;

  const browseDishes = () => {
    scrollToDishes.current = true;
    setShowDishes(true);
    if (dishesVisible) document.getElementById('dishes')?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (!dishesVisible || !scrollToDishes.current) return;
    scrollToDishes.current = false;
    document.getElementById('dishes')?.scrollIntoView({ behavior: 'smooth' });
  }, [dishesVisible]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matches = term
      ? posts.filter((post) => [post.foodName, post.description, post.ownerName]
        .some((value) => value?.toLowerCase().includes(term)))
      : posts;
    return [...matches].sort(sorters[sort]);
  }, [posts, query, sort]);

  const showSkeleton = isLoading && posts.length === 0;

  if (sharedFoodId) {
    return (
      <section className="page" id="community" aria-labelledby="browse-title">
        <header className="page-heading">
          <p className="eyebrow">Shared with you</p>
          <h1 id="browse-title">A neighbour’s dish</h1>
          <p>Order directly from the cook — all you need is your mobile number.</p>
        </header>
        {feedError && <Alert variant="warning" className="d-flex align-items-center flex-wrap gap-2">
          {feedError} <Button variant="link" className="p-0" onClick={onRetry}>Try again</Button>
        </Alert>}
        {showSkeleton ? (
          <Row xs={1} md={2} lg={3} className="g-4"><Col><SkeletonCard /></Col></Row>
        ) : !feedError && posts.length === 0 ? (
          <div className="empty-state">
            <Soup size={36} aria-hidden="true" />
            <h2>This dish is closed for orders or sold out</h2>
            <p>There may be other dishes on the table today.</p>
            <Button href={browseLink}>Browse other dishes</Button>
          </div>
        ) : (
          <Row xs={1} md={2} lg={3} className="g-4">
            {posts.map((post) => (
              <Col key={post.id}>
                <FoodCard post={post} session={session} now={now}
                  onSessionExpired={onSessionExpired} onSignIn={onSignIn} onOrderPlaced={onOrderPlaced} />
              </Col>
            ))}
          </Row>
        )}
      </section>
    );
  }

  return (
    <div className="page browse" id="community">
      <Hero session={session} dishCount={posts.length} isLoading={isLoading} onPostDish={onPostDish} onBrowse={browseDishes} />

      {dishesVisible && <section id="dishes" className="dishes" aria-labelledby="dishes-title">
        <div className="section-heading">
          <div>
            <h2 id="dishes-title" className="dishes-title"><span className="hero-title-lead">On the table</span> <em>today</em></h2>
            <p className="dishes-count mb-0" role="status">
              <Clock size={16} aria-hidden="true" />
              {showSkeleton ? 'Loading dishes…' : feedError ? 'Dishes couldn’t be loaded.'
                : `${filtered.length} ${filtered.length === 1 ? 'dish' : 'dishes'} open for orders`}
            </p>
          </div>
          {posts.length > 0 && (
            <div className="feed-toolbar">
              <InputGroup className="feed-search">
                <InputGroup.Text><Search size={18} aria-hidden="true" /></InputGroup.Text>
                <Form.Control type="search" placeholder="Search dishes or cooks" aria-label="Search dishes or cooks"
                  value={query} onChange={(event) => setQuery(event.target.value)} />
              </InputGroup>
              <Form.Select aria-label="Sort dishes" className="feed-sort" value={sort}
                onChange={(event) => setSort(event.target.value)}>
                <option value="closing">Closing soonest</option>
                <option value="newest">Newest first</option>
                <option value="price">Lowest price</option>
              </Form.Select>
            </div>
          )}
        </div>

        {feedError && <Alert variant="warning" className="d-flex align-items-center flex-wrap gap-2">
          {feedError} <Button variant="link" className="p-0" onClick={onRetry}>Try again</Button>
        </Alert>}

        {showSkeleton ? (
          <Row xs={1} md={2} lg={3} className="g-4">
            {[0, 1, 2].map((key) => <Col key={key}><SkeletonCard /></Col>)}
          </Row>
        ) : feedError ? null : posts.length === 0 ? (
          <div className="empty-state dishes-empty">
            <div className="dishes-empty-art" aria-hidden="true">
              <div className="hero-plate"><Soup size={44} strokeWidth={1.4} /></div>
              <ThaliIcon className="hero-mini-plate hero-mini-plate-orange" />
              <ThaliIcon className="hero-mini-plate hero-mini-plate-green" />
            </div>
            <h2>No dishes are open <em>right now</em></h2>
            <p>Check back soon — or be the first to share something you’re cooking.</p>
            <div className="d-flex flex-wrap justify-content-center gap-2">
              {!session && <Button href="#kitchen"><ChefHat size={18} aria-hidden="true" /> Post a dish</Button>}
              <Button variant="outline-secondary" onClick={onRetry}>Refresh</Button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <Search size={32} aria-hidden="true" />
            <h2>No matches for “{query.trim()}”</h2>
            <p>Try a different dish name or cook.</p>
            <Button variant="outline-secondary" onClick={() => setQuery('')}><X size={18} aria-hidden="true" /> Clear search</Button>
          </div>
        ) : (
          <Row xs={1} md={2} lg={3} className="g-4">
            {filtered.map((post) => (
              <Col key={post.id}>
                <FoodCard post={post} session={session} now={now}
                  onSessionExpired={onSessionExpired} onSignIn={onSignIn} onOrderPlaced={onOrderPlaced} />
              </Col>
            ))}
          </Row>
        )}
      </section>}
    </div>
  );
}
