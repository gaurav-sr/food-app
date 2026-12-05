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
    private static final String SELECT_POSTS = """
            SELECT food_posts.*, MAX(0, max_orders - COALESCE((
                SELECT SUM(order_count) FROM food_orders
                WHERE food_id = food_posts.id AND status <> 'DECLINED'
            ), 0)) AS remaining_orders
            FROM food_posts
            """;

    private static final RowMapper<FoodPost> POST_ROW = (row, index) -> {
        long cutoffMillis = row.getLong("order_accept_until");
        Instant cutoff = row.wasNull() ? null : Instant.ofEpochMilli(cutoffMillis);
        long priceCents = row.getLong("price_cents");
        BigDecimal price = row.wasNull() ? null : BigDecimal.valueOf(priceCents, 2);
        int servingCount = row.getInt("servings_per_order");
        Integer servingsPerOrder = row.wasNull() ? null : servingCount;
        return new FoodPost(
                UUID.fromString(row.getString("id")),
                row.getString("food_name"),
                row.getString("description"),
                row.getInt("max_orders"),
                row.getInt("remaining_orders"),
                UUID.fromString(row.getString("owner_id")),
                row.getString("owner_name"),
                Instant.parse(row.getString("created_at")),
                servingsPerOrder,
                cutoff,
                price,
                row.getString("url"),
                FoodPostStatus.valueOf(row.getString("status")),
                row.getString("request_id") == null ? null : UUID.fromString(row.getString("request_id")));
    };

    private final JdbcTemplate jdbc;

    public FoodPostService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<FoodPost> findAll() {
        return jdbc.query(SELECT_POSTS + """
                WHERE status = 'ACTIVE' AND request_id IS NULL
                ORDER BY created_at DESC, id DESC
                """, POST_ROW);
    }

    /**
     * Dishes open for orders right now that match a plain-English craving ("I want dal rice"),
     * best match first, then closing soonest.
     */
    public List<DishMatch> search(String craving) {
        if (DishMatcher.terms(craving).isEmpty()) {
            return List.of();
        }
        List<FoodPost> open = jdbc.query("SELECT * FROM (" + SELECT_POSTS + """
                WHERE status = 'ACTIVE' AND request_id IS NULL AND order_accept_until > ?
                ) WHERE remaining_orders > 0
                """, POST_ROW, Instant.now().toEpochMilli());
        return DishMatcher.rank(craving, open);
    }

    public List<FoodPost> findOwned(UUID ownerId) {
        return jdbc.query(SELECT_POSTS + """
                WHERE owner_id = ? AND status <> 'DELETED'
                ORDER BY created_at DESC, id DESC
                """, POST_ROW, ownerId.toString());
    }

    public FoodPost findActive(UUID id) {
        return jdbc.query(SELECT_POSTS + "WHERE id = ? AND status = 'ACTIVE' AND request_id IS NULL",
                        POST_ROW, id.toString()).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Food post not found"));
    }

    public FoodPost create(CreateFoodPostRequest request, AuthenticatedUser owner) {
        UUID id = UUID.randomUUID();
        int servings = request.servings() == null ? request.servingsPerOrder() : request.servings();
        int maxOrders = request.maxOrders() == null
                ? Math.max(1, servings / request.servingsPerOrder())
                : request.maxOrders();
        FoodPost post = new FoodPost(
                id,
                request.foodName().trim(),
                request.description() == null ? "" : request.description().trim(),
                maxOrders,
                maxOrders,
                owner.id(),
                owner.displayName(),
                Instant.now(),
                request.servingsPerOrder(),
                Instant.ofEpochMilli(request.orderAcceptUntil().toEpochMilli()),
                request.price().setScale(2),
                "/api/food-posts/" + id,
                FoodPostStatus.ACTIVE,
                null);
        jdbc.update("""
                INSERT INTO food_posts (id, food_name, description, servings, owner_id, owner_name,
                    created_at, servings_per_order, order_accept_until, price_cents, url, status, max_orders)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                id.toString(), post.foodName(), post.description(), servings,
                owner.id().toString(), post.ownerName(), post.createdAt().toString(),
                post.servingsPerOrder(), post.orderAcceptUntil().toEpochMilli(),
                post.price().movePointRight(2).longValueExact(), post.url(), post.status().name(), post.maxOrders());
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
