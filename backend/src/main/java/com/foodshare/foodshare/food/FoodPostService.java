package com.foodshare.foodshare.food;

import com.foodshare.foodshare.auth.AuthenticatedUser;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class FoodPostService {
    private static final RowMapper<FoodPost> POST_ROW = (row, index) -> {
        Long cutoff = row.getObject("order_accept_until", Long.class);
        Long price = row.getObject("price_cents", Long.class);
        return new FoodPost(
                UUID.fromString(row.getString("id")),
                row.getString("food_name"),
                row.getString("description"),
                row.getInt("servings"),
                UUID.fromString(row.getString("owner_id")),
                row.getString("owner_name"),
                Instant.parse(row.getString("created_at")),
                row.getObject("servings_per_order", Integer.class),
                cutoff == null ? null : Instant.ofEpochMilli(cutoff),
                price == null ? null : BigDecimal.valueOf(price, 2),
                row.getString("url"),
                FoodPostStatus.valueOf(row.getString("status")));
    };

    private final JdbcTemplate jdbc;

    public FoodPostService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<FoodPost> findAll() {
        return jdbc.query("""
                SELECT * FROM food_posts WHERE status = 'ACTIVE'
                ORDER BY created_at DESC, id DESC
                """, POST_ROW);
    }

    public List<FoodPost> findOwned(UUID ownerId) {
        return jdbc.query("""
                SELECT * FROM food_posts WHERE owner_id = ? AND status <> 'DELETED'
                ORDER BY created_at DESC, id DESC
                """, POST_ROW, ownerId.toString());
    }

    public FoodPost findActive(UUID id) {
        return jdbc.query("SELECT * FROM food_posts WHERE id = ? AND status = 'ACTIVE'",
                        POST_ROW, id.toString()).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Food post not found"));
    }

    public FoodPost create(CreateFoodPostRequest request, AuthenticatedUser owner) {
        UUID id = UUID.randomUUID();
        int servings = request.servings() == null ? request.servingsPerOrder() : request.servings();
        if (servings < request.servingsPerOrder()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Available servings must cover one order");
        }
        FoodPost post = new FoodPost(
                id,
                request.foodName().trim(),
                request.description() == null ? "" : request.description().trim(),
                servings,
                owner.id(),
                owner.displayName(),
                Instant.now(),
                request.servingsPerOrder(),
                Instant.ofEpochMilli(request.orderAcceptUntil().toEpochMilli()),
                request.price().setScale(2),
                "/api/food-posts/" + id,
                FoodPostStatus.ACTIVE);
        jdbc.update("""
                INSERT INTO food_posts (id, food_name, description, servings, owner_id, owner_name,
                    created_at, servings_per_order, order_accept_until, price_cents, url, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                id.toString(), post.foodName(), post.description(), post.servings(),
                owner.id().toString(), post.ownerName(), post.createdAt().toString(),
                post.servingsPerOrder(), post.orderAcceptUntil().toEpochMilli(),
                post.price().movePointRight(2).longValueExact(), post.url(), post.status().name());
        return post;
    }

    public void updateStatus(UUID id, UUID ownerId, FoodPostStatus status) {
        int updated = jdbc.update("""
                UPDATE food_posts SET status = ?
                WHERE id = ? AND owner_id = ? AND status <> 'DELETED'
                """, status.name(), id.toString(), ownerId.toString());
        if (updated == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Food post not found");
        }
    }
}
