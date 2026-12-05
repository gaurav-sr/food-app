# Cravings: ask neighbours to cook what you want

Status (2026-12-05): **build order steps 1–3 are implemented** on the `cravings` branch:
search (`DishMatcher`, `GET /api/food-posts/search`), requests and offers (`request/` package), and accepting
an offer as an approved order. UI in `frontend/src/Cravings.jsx` and the kitchen "Requests" tab.
Step 4 (AI reading of requests, push/WhatsApp alerts, location) is not started.

Decisions made while building: prices in €; every signed-in member sees requests; asking requires
sign-in (guest requests are later); "Your requests" also shows on My orders, where signed-in users land.

## Original requirement (as written by the product owner)

> Suggest a design .. no changes yet. Here is the functionality, when the user lands ion page, he would like
> to express something to eat and will write in plain english, like I want roti, daal and simple veg sabzi..
> or daal rice. or chicken curry  or idli sambhar or past.. then the application will search if someone has
> posted a dish and suggest those dish.. if there is none, then it will pulicise to all the members and see if
> anyone is interested to cook for him. If yes, then he will notify the user that a user is available to cook .
> once he agrees, the chef starts cook ..

Restated:
1. On the landing page, a visitor types what they want to eat in plain English
   ("roti, daal and simple veg sabzi", "daal rice", "chicken curry", "idli sambhar", "pasta").
2. The app searches posted dishes and suggests any that match.
3. If nothing matches, the request is shared with all members to see if anyone will cook it.
4. When a cook is willing, the requester is told a cook is available.
5. Once the requester agrees, the cook starts cooking.

## The idea in one line

A craving is a **reverse dish post**: instead of a cook posting "I made dal rice", a neighbour posts
"I want dal rice". When a cook offers and the requester accepts, it turns into a normal **order**, so the
existing order tracking and the cook's order list take over unchanged.

What already exists and gets reused: dish posts (`food_posts`), orders that go
PENDING → APPROVED → IN_PROGRESS → READY (`OrderStatus`), guest orders with a mobile number and a tracking
link (`/api/orders/track/{token}`), live updates by polling (`frontend/src/live.jsx`) and menu badges
(`.nav-badge`).

## Flow for the person asking

```
 Landing: "What are you craving today?"
   "I want roti, daal and simple veg sabzi"  [Find it]
                │
        ┌───────┴─────────┐
   Matches found       No match
        │                 │
 "3 dishes match"   "No one's cooking that right now.
 cards (+ why they   Ask your neighbours to make it?"
 match)              servings · when (tonight / tomorrow lunch)
 → order as today    · budget (optional) · notes (allergies)
                     [Ask neighbours] → sign in, or give mobile no.
                          │
                 Waiting: "Asked 24 cooks · 2 interested" (live)
                          │
                 Offers: Priya · ₹180 · ready 8:15pm · "less oil ok"
                         Ravi  · ₹150 · ready 9:00pm
                          [Choose Priya]
                          │
                 Becomes an order → existing tracker
                 (Approved → Cooking → Ready to collect)
```

- Matches and the "ask neighbours" option show in one panel under the search box. Even when some dishes
  match, show a small link: "Not quite? Ask neighbours to make exactly this."
- Anyone can type and see matches without signing in. To ask neighbours, they sign in or give a mobile
  number, the same as guest orders today. Guests get a tracking link like the order-tracking link.

## Flow for cooks

- A new **"Requests near you"** list in the kitchen, with a badge in the menu:
  "Anita wants *dal rice* for 2 · by 8pm · veg".
- **"I can cook this"** opens a short form: price, ready by, note. Cooks can withdraw an offer until it's
  accepted.
- When chosen, the request appears in the cook's existing **orders list** as Approved. They mark it Cooking
  and Ready exactly as they do now.
- Later, optional: when a cook posts a new dish that matches an open request, tell the person who asked.

## Data model (new)

| Table | Key fields |
|---|---|
| `food_requests` | requester (user or guest mobile), `text` (what they typed), `items` / `diet` (read from the text), servings, `needed_by`, budget, notes, `status`: OPEN → COOK_CHOSEN, or CANCELLED / EXPIRED; `expires_at` (defaults to `needed_by`, or about 3 hours) |
| `request_offers` | `request_id`, `cook_id`, price, `ready_at`, note, `status`: OFFERED → ACCEPTED, or DECLINED / WITHDRAWN |

**Accepting an offer**, in one database transaction:
- Mark the offer ACCEPTED and decline all the other offers.
- Close the request.
- Create a **private** dish post (add a `request_id` column to `food_posts` so it stays off the public feed).
- Create an order in APPROVED status.

Reusing posts and orders means tracking, the cook's order list and status changes all work with no new code.

**API sketch:**
- `GET  /api/food-posts/search?q=` for matching
- `POST /api/requests` and `POST /api/requests/guest`
- `GET  /api/requests/open` (the cook's list)
- `POST /api/requests/{id}/offers`
- `POST /api/requests/{id}/offers/{offerId}/accept`
- `GET  /api/requests/mine` and `GET /api/requests/track/{token}`

## Matching plain English

1. **Start with keyword matching plus a small synonym list:** dal/daal/dhal, roti/chapati/phulka,
   sabzi/sabji, pasta/penne. Use SQLite full-text search (FTS5) over each dish's name and description,
   and rank results by how many requested items they cover and how soon the dish closes. Cheap,
   predictable, easy to test, good enough to launch.
2. **Then let an AI model read the request:** turn the text into structured fields
   (`items: [roti, dal, veg sabzi]`, `diet: veg`, `servings: 2`, `when: tonight`) and fill the request form
   automatically. A small, fast model such as Claude Haiku 5.5 is enough. Keep keyword matching as a
   fallback if the model call fails.

## Notifications

- **Phase 1:** in-app only. Reuse the existing polling and menu badges (orders already work this way).
  Enough to ship the full flow.
- **Phase 2:** browser push notifications, or SMS/WhatsApp to the stored mobile number, so cooks don't need
  the app open to see a request.

## Rules to decide up front

- **Who picks the cook:** the requester picks from the offers, rather than the first cook to offer winning.
  Avoids cooks racing each other and lets people compare price and timing.
- **Limits:** at most 2 open requests per person (like the existing rule that rejects a third order from
  the same customer). Requests expire on their own.
- **Privacy:** cooks see a first name, the request text and the timing, not the phone number, until the
  requester accepts their offer.
- **Who it's sent to:** no location is stored yet, so "all members" means every cook. Adding a
  neighbourhood/area to profiles is a natural next step.
- **Safety:** an allergies/notes field the cook must acknowledge before offering.

## Build order

1. Search box → matching dishes (keyword search). Mostly the existing landing box wired to a search endpoint.
2. Requests, guest requests and the waiting screen.
3. The cook's request list, offers, and accepting an offer as an order.
4. Reading requests with an AI model, push/WhatsApp notifications, then location.

Step 1 is useful by itself and small. Steps 2 and 3 are the core of the feature.

## Known gaps after steps 1–3

- A cook can offer a ready time later than "needed by"; it's shown but not flagged.
- A cook whose offer wasn't chosen just sees the request disappear from their Requests tab.
- Updates are in-app only (polling every ~15 s); no push/SMS yet.
