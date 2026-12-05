package com.foodshare.foodshare.request;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
class RequestService {
    /** How many requests one person can have open (not yet chosen, cancelled or expired) at a time. */
    static final int MAX_OPEN_REQUESTS = 2;
    /** Requests can be for at most this far ahead. */
    static final Duration MAX_LEAD_TIME = Duration.ofDays(7);

    private final JdbcTemplate jdbc;

    RequestService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    FoodRequest create(UUID requesterId, CreateFoodRequest request) {
        String text = request.text().trim().replaceAll("\\s+", " ");
        if (text.length() < 3) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tell neighbours what you'd like to eat");
        }
        Instant now = Instant.now();
        if (request.neededBy().isAfter(now.plus(MAX_LEAD_TIME))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Requests can be for the next 7 days at most");
        }
        UUID id = UUID.randomUUID();
        Long budgetCents = request.budget() == null ? null : request.budget().movePointRight(2).longValueExact();
        String notes = request.notes() == null ? "" : request.notes().trim();
        // Insert only while the person has fewer than MAX_OPEN_REQUESTS open, so two quick submits can't both pass.
        int inserted = jdbc.update("""
                INSERT INTO food_requests (id, requester_id, request_text, servings, needed_by, budget_cents, notes,
                    status, created_at)
                SELECT ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?
                WHERE (SELECT COUNT(*) FROM food_requests
                       WHERE requester_id = ? AND status = 'OPEN' AND needed_by > ?) < ?
                """, id.toString(), requesterId.toString(), text, request.servings(),
                request.neededBy().toEpochMilli(), budgetCents, notes, now.toString(),
                requesterId.toString(), now.toEpochMilli(), MAX_OPEN_REQUESTS);
        if (inserted == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "You already have " + MAX_OPEN_REQUESTS + " open requests. Cancel one to ask for something else.");
        }
        return findMine(requesterId).stream().filter(found -> found.id().equals(id)).findFirst().orElseThrow();
    }

    /** The person's 20 most recent requests, newest first, each with its offers. */
    List<FoodRequest> findMine(UUID requesterId) {
        long now = Instant.now().toEpochMilli();
        return jdbc.query("""
                SELECT * FROM food_requests WHERE requester_id = ?
                ORDER BY created_at DESC, id DESC LIMIT 20
                """, (row, index) -> {
            UUID id = UUID.fromString(row.getString("id"));
            long neededBy = row.getLong("needed_by");
            return new FoodRequest(id, row.getString("request_text"), row.getInt("servings"),
                    Instant.ofEpochMilli(neededBy), money(row, "budget_cents"), row.getString("notes"),
                    status(row.getString("status"), neededBy, now), Instant.parse(row.getString("created_at")),
                    offers(id));
        }, requesterId.toString());
    }

    private static final RowMapper<RequestOffer> OFFER_ROW = (row, index) -> new RequestOffer(
            UUID.fromString(row.getString("id")), row.getString("display_name"), money(row, "price_cents"),
            Instant.ofEpochMilli(row.getLong("ready_at")), row.getString("note"),
            OfferStatus.valueOf(row.getString("status")),
            row.getString("order_id") == null ? null : UUID.fromString(row.getString("order_id")));

    private List<RequestOffer> offers(UUID requestId) {
        return jdbc.query("""
                SELECT offer.*, cook.display_name FROM request_offers offer JOIN users cook ON cook.id = offer.cook_id
                WHERE offer.request_id = ? AND offer.status <> 'WITHDRAWN'
                ORDER BY offer.price_cents, offer.ready_at, offer.created_at
                """, OFFER_ROW, requestId.toString());
    }

    @Transactional
    void cancel(UUID requestId, UUID requesterId) {
        int updated = jdbc.update("""
                UPDATE food_requests SET status = 'CANCELLED'
                WHERE id = ? AND requester_id = ? AND status = 'OPEN'
                """, requestId.toString(), requesterId.toString());
        if (updated == 0) {
            if (!Boolean.TRUE.equals(jdbc.queryForObject(
                    "SELECT EXISTS (SELECT 1 FROM food_requests WHERE id = ? AND requester_id = ?)",
                    Boolean.class, requestId.toString(), requesterId.toString()))) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Request not found");
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A cook has already been chosen for this request");
        }
        jdbc.update("UPDATE request_offers SET status = 'DECLINED' WHERE request_id = ? AND status = 'OFFERED'",
                requestId.toString());
    }

    /** Requests a cook could offer on: open, not yet needed, and not their own. Soonest needed first. */
    List<OpenRequest> findOpen(UUID cookId) {
        long now = Instant.now().toEpochMilli();
        return jdbc.query("""
                SELECT request.*, requester.display_name,
                    (SELECT COUNT(*) FROM request_offers WHERE request_id = request.id AND status = 'OFFERED') AS offer_count
                FROM food_requests request JOIN users requester ON requester.id = request.requester_id
                WHERE request.status = 'OPEN' AND request.needed_by > ? AND request.requester_id <> ?
                ORDER BY request.needed_by, request.created_at
                LIMIT 50
                """, (row, index) -> {
            UUID id = UUID.fromString(row.getString("id"));
            return new OpenRequest(id, firstName(row.getString("display_name")), row.getString("request_text"),
                    row.getInt("servings"), Instant.ofEpochMilli(row.getLong("needed_by")), money(row, "budget_cents"),
                    row.getString("notes"), Instant.parse(row.getString("created_at")), row.getInt("offer_count"),
                    offerBy(id, cookId));
        }, now, cookId.toString());
    }

    private RequestOffer offerBy(UUID requestId, UUID cookId) {
        return jdbc.query("""
                SELECT offer.*, cook.display_name FROM request_offers offer JOIN users cook ON cook.id = offer.cook_id
                WHERE offer.request_id = ? AND offer.cook_id = ? AND offer.status <> 'WITHDRAWN'
                """, OFFER_ROW, requestId.toString(), cookId.toString()).stream().findFirst().orElse(null);
    }

    /**
     * Offers to cook a request, or updates this cook's earlier (or withdrawn) offer. Only while the request is
     * open and not yet needed, and never on your own request.
     */
    RequestOffer offer(UUID requestId, UUID cookId, CreateOffer offer) {
        Instant now = Instant.now();
        if (offer.readyAt().isAfter(now.plus(MAX_LEAD_TIME))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ready time must be within the next 7 days");
        }
        String note = offer.note() == null ? "" : offer.note().trim();
        int saved = jdbc.update("""
                INSERT INTO request_offers (id, request_id, cook_id, price_cents, ready_at, note, status, created_at)
                SELECT ?, request.id, ?, ?, ?, ?, 'OFFERED', ?
                FROM food_requests request
                WHERE request.id = ? AND request.status = 'OPEN' AND request.needed_by > ? AND request.requester_id <> ?
                ON CONFLICT (request_id, cook_id) DO UPDATE SET
                    price_cents = excluded.price_cents, ready_at = excluded.ready_at, note = excluded.note,
                    status = 'OFFERED', created_at = excluded.created_at
                WHERE request_offers.status IN ('OFFERED', 'WITHDRAWN')
                """, UUID.randomUUID().toString(), cookId.toString(), offer.price().movePointRight(2).longValueExact(),
                offer.readyAt().toEpochMilli(), note, now.toString(),
                requestId.toString(), now.toEpochMilli(), cookId.toString());
        if (saved == 0) {
            String requester = jdbc.query("SELECT requester_id FROM food_requests WHERE id = ?",
                    (row, index) -> row.getString("requester_id"), requestId.toString()).stream().findFirst()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Request not found"));
            throw new ResponseStatusException(HttpStatus.CONFLICT, requester.equals(cookId.toString())
                    ? "You can't offer to cook your own request"
                    : "This request is no longer taking offers");
        }
        return offerBy(requestId, cookId);
    }

    void withdraw(UUID requestId, UUID offerId, UUID cookId) {
        int updated = jdbc.update("""
                UPDATE request_offers SET status = 'WITHDRAWN'
                WHERE id = ? AND request_id = ? AND cook_id = ? AND status = 'OFFERED'
                """, offerId.toString(), requestId.toString(), cookId.toString());
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This offer can no longer be withdrawn");
        }
    }

    /**
     * The requester chooses a cook. In one transaction: the request closes, this offer is accepted and the others
     * declined, and a private dish (one order, the offer's price and ready time) gets an order that is already
     * APPROVED, so the cook continues in their normal order list (Start preparing, Mark ready) and the requester
     * tracks it in My orders.
     */
    @Transactional
    AcceptedOffer accept(UUID requestId, UUID offerId, UUID requesterId, String requesterMobile) {
        Instant now = Instant.now();
        int closed = jdbc.update("""
                UPDATE food_requests SET status = 'COOK_CHOSEN'
                WHERE id = ? AND requester_id = ? AND status = 'OPEN' AND needed_by > ?
                """, requestId.toString(), requesterId.toString(), now.toEpochMilli());
        if (closed == 0) {
            if (!Boolean.TRUE.equals(jdbc.queryForObject(
                    "SELECT EXISTS (SELECT 1 FROM food_requests WHERE id = ? AND requester_id = ?)",
                    Boolean.class, requestId.toString(), requesterId.toString()))) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Request not found");
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This request is no longer open");
        }
        record Chosen(String cookId, String cookName, long priceCents, long readyAt, String text, int servings, String notes) {
        }
        Chosen chosen = jdbc.query("""
                SELECT offer.cook_id, cook.display_name, offer.price_cents, offer.ready_at,
                    request.request_text, request.servings, request.notes
                FROM request_offers offer
                JOIN users cook ON cook.id = offer.cook_id
                JOIN food_requests request ON request.id = offer.request_id
                WHERE offer.id = ? AND offer.request_id = ? AND offer.status = 'OFFERED'
                """, (row, index) -> new Chosen(row.getString("cook_id"), row.getString("display_name"),
                row.getLong("price_cents"), row.getLong("ready_at"), row.getString("request_text"),
                row.getInt("servings"), row.getString("notes")), offerId.toString(), requestId.toString())
                .stream().findFirst()
                // Throwing rolls back the request update above.
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "This offer is no longer available"));

        UUID dishId = UUID.randomUUID();
        String dishName = chosen.text().length() > 100 ? chosen.text().substring(0, 99) + "…" : chosen.text();
        jdbc.update("""
                INSERT INTO food_posts (id, food_name, description, servings, owner_id, owner_name, created_at,
                    servings_per_order, order_accept_until, price_cents, url, status, max_orders, request_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 1, ?)
                """, dishId.toString(), dishName, chosen.notes(), chosen.servings(), chosen.cookId(), chosen.cookName(),
                now.toString(), chosen.servings(), chosen.readyAt(), chosen.priceCents(), "/api/food-posts/" + dishId,
                requestId.toString());

        UUID orderId = UUID.randomUUID();
        UUID trackingToken = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO food_orders (id, food_id, customer_id, status, created_at, mobile_number, order_count,
                    tracking_token)
                VALUES (?, ?, ?, 'APPROVED', ?, ?, 1, ?)
                """, orderId.toString(), dishId.toString(), requesterId.toString(), now.toString(), requesterMobile,
                trackingToken.toString());

        jdbc.update("UPDATE request_offers SET status = 'ACCEPTED', order_id = ? WHERE id = ?",
                orderId.toString(), offerId.toString());
        jdbc.update("UPDATE request_offers SET status = 'DECLINED' WHERE request_id = ? AND id <> ? AND status = 'OFFERED'",
                requestId.toString(), offerId.toString());
        return new AcceptedOffer(orderId, trackingToken);
    }

    private static String firstName(String displayName) {
        return displayName == null ? "" : displayName.trim().split("\\s+")[0];
    }

    static RequestStatus status(String stored, long neededBy, long now) {
        RequestStatus status = RequestStatus.valueOf(stored);
        return status == RequestStatus.OPEN && neededBy <= now ? RequestStatus.EXPIRED : status;
    }

    static BigDecimal money(ResultSet row, String column) throws SQLException {
        long cents = row.getLong(column);
        return row.wasNull() ? null : BigDecimal.valueOf(cents, 2);
    }
}
