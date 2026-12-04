import { useMemo, useState } from 'react';
import {
  ArrowRight, BellRing, ChefHat, Clock, CookingPot, HandPlatter, Plus, Search, Share2, ShieldCheck, Smartphone, Soup, UtensilsCrossed, X,
} from 'lucide-react';
import { Alert, Button, Card, Col, Form, InputGroup, Placeholder, Row } from 'react-bootstrap';
import FoodCard from './FoodCard';

const sorters = {
  closing: (a, b) => Date.parse(a.orderAcceptUntil) - Date.parse(b.orderAcceptUntil),
  newest: (a, b) => Date.parse(b.createdAt ?? 0) - Date.parse(a.createdAt ?? 0),
  price: (a, b) => (a.price ?? 0) - (b.price ?? 0),
};

const steps = [
  { icon: Search, title: 'Find a dish', text: 'Browse home-cooked meals posted by cooks near you.' },
  { icon: Smartphone, title: 'Order with your mobile', text: 'No account needed — just your number. Up to two orders per dish.' },
  { icon: BellRing, title: 'Track and pick up', text: 'The cook accepts your order and you follow its status until it’s ready.' },
];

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

function ActionTiles({ session, dishCount, isLoading, onPostDish }) {
  return (
    <Row xs={1} sm={2} className="g-3 action-tiles">
      <Col>
        <a className="action-tile action-browse" href="#dishes" onClick={(event) => {
          event.preventDefault();
          document.getElementById('dishes')?.scrollIntoView({ behavior: 'smooth' });
        }}>
          <span className="action-icon"><UtensilsCrossed size={26} aria-hidden="true" /></span>
          <span className="action-text">
            <strong>Browse dishes</strong>
            <span>{isLoading ? 'Find home-cooked food near you'
              : dishCount > 0 ? `${dishCount} ${dishCount === 1 ? 'dish' : 'dishes'} open for orders now`
                : 'See what neighbours are cooking'}</span>
          </span>
          <ArrowRight className="action-arrow" size={22} aria-hidden="true" />
        </a>
      </Col>
      <Col>
        <a className="action-tile action-post" href="#kitchen" onClick={(event) => {
          if (!session) return;
          event.preventDefault();
          onPostDish();
        }}>
          <span className="action-icon"><CookingPot size={26} aria-hidden="true" /></span>
          <span className="action-text">
            <strong>Post a dish</strong>
            <span>{session ? 'Share what you’re cooking tonight' : 'Sign in and share what you’re cooking'}</span>
          </span>
          <ArrowRight className="action-arrow" size={22} aria-hidden="true" />
        </a>
      </Col>
    </Row>
  );
}

function Hero({ session, dishCount, isLoading, onPostDish }) {
  const tiles = <ActionTiles session={session} dishCount={dishCount} isLoading={isLoading} onPostDish={onPostDish} />;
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
    <section className="hero" aria-labelledby="browse-title">
      <Row className="align-items-center g-4 g-lg-5">
        <Col xl={7}>
          <p className="eyebrow"><HandPlatter size={16} aria-hidden="true" /> Home cooking, shared locally</p>
          <h1 id="browse-title" className="hero-title"><span className="hero-title-lead">Home Food</span> <em>From Home</em></h1>
          <p className="hero-lead">
            Order a fresh, homemade meal from a neighbour — or share what you’re cooking tonight.
          </p>
          {tiles}
          <ul className="hero-trust" aria-label="Why Good Neighbour">
            <li><ShieldCheck size={18} aria-hidden="true" /> Cooks accept each order themselves</li>
            <li><Smartphone size={18} aria-hidden="true" /> No sign-up to order</li>
            <li><Share2 size={18} aria-hidden="true" /> Share dishes by link</li>
          </ul>
        </Col>
        <Col xl={5} className="d-none d-xl-block">
          <div className="hero-art" aria-hidden="true">
            <div className="hero-plate"><Soup size={72} strokeWidth={1.4} /></div>
            <div className="hero-chip hero-chip-top"><Clock size={16} /> Fresh dishes daily</div>
            <div className="hero-chip hero-chip-bottom"><ChefHat size={16} /> Cooked by neighbours</div>
          </div>
        </Col>
      </Row>
    </section>
  );
}

export default function BrowsePage({
  sharedFoodId, session, posts, isLoading, feedError, onRetry, browseLink, now, onSessionExpired, onOrderPlaced, onPostDish, onSignIn,
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('closing');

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
      <Hero session={session} dishCount={posts.length} isLoading={isLoading} onPostDish={onPostDish} />

      <section id="dishes" className="dishes" aria-labelledby="dishes-title">
        <div className="section-heading">
          <div>
            <h2 id="dishes-title">On the table today</h2>
            <p className="text-body-secondary mb-0" role="status">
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
          <div className="empty-state">
            <Soup size={36} aria-hidden="true" />
            <h2>No dishes are open right now</h2>
            <p>Check back soon — or be the first to share something you’re cooking.</p>
            <div className="d-flex flex-wrap gap-2">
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
      </section>

      {!session && (
        <section className="how-it-works" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <Row xs={1} md={3} className="g-4">
            {steps.map(({ icon: Icon, title, text }, index) => (
              <Col key={title}>
                <div className="step">
                  <span className="step-icon"><Icon size={22} aria-hidden="true" /></span>
                  <h3><span className="visually-hidden">Step {index + 1}: </span>{title}</h3>
                  <p>{text}</p>
                </div>
              </Col>
            ))}
          </Row>
          <div className="cook-cta">
            <Row className="align-items-center g-3">
                <Col md>
                  <h2>Love to cook? Share it with your street.</h2>
                  <p>Post a dish in under a minute, set how many orders you’ll take, and accept each one yourself.</p>
                </Col>
                <Col md="auto">
                  <Button size="lg" href="#kitchen">Post a dish <ArrowRight size={18} aria-hidden="true" /></Button>
                </Col>
            </Row>
          </div>
        </section>
      )}
    </div>
  );
}
