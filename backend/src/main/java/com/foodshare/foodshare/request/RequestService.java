package com.foodshare.foodshare.request;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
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

    private List<RequestOffer> offers(UUID requestId) {
        return jdbc.query("""
                SELECT offer.*, cook.display_name FROM request_offers offer JOIN users cook ON cook.id = offer.cook_id
                WHERE offer.request_id = ? AND offer.status <> 'WITHDRAWN'
                ORDER BY offer.price_cents, offer.ready_at, offer.created_at
                """, (row, index) -> new RequestOffer(UUID.fromString(row.getString("id")),
                row.getString("display_name"), money(row, "price_cents"), Instant.ofEpochMilli(row.getLong("ready_at")),
                row.getString("note"), OfferStatus.valueOf(row.getString("status")),
                row.getString("order_id") == null ? null : UUID.fromString(row.getString("order_id"))),
                requestId.toString());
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

    static RequestStatus status(String stored, long neededBy, long now) {
        RequestStatus status = RequestStatus.valueOf(stored);
        return status == RequestStatus.OPEN && neededBy <= now ? RequestStatus.EXPIRED : status;
    }

    static BigDecimal money(ResultSet row, String column) throws SQLException {
        long cents = row.getLong(column);
        return row.wasNull() ? null : BigDecimal.valueOf(cents, 2);
    }
}
