package com.foodshare.foodshare.order;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
class OrderService {
    private static final RowMapper<FoodOrder> ORDER_ROW = (row, index) -> new FoodOrder(
            UUID.fromString(row.getString("id")),
            UUID.fromString(row.getString("food_id")),
            UUID.fromString(row.getString("customer_id")),
            OrderStatus.valueOf(row.getString("status")),
            Instant.parse(row.getString("created_at")));

    private final JdbcTemplate jdbc;

    OrderService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    FoodOrder create(UUID foodId, UUID customerId) {
        FoodOrder order = new FoodOrder(UUID.randomUUID(), foodId, customerId, OrderStatus.PENDING, Instant.now());
        int inserted = jdbc.update("""
                INSERT INTO food_orders (id, food_id, customer_id, status, created_at)
                SELECT ?, post.id, ?, 'PENDING', ?
                FROM food_posts post
                WHERE post.id = ? AND post.status = 'ACTIVE' AND post.owner_id <> ?
                    AND post.order_accept_until > ?
                    AND (SELECT COUNT(*) FROM food_orders WHERE food_id = post.id AND customer_id = ?) < 2
                """, order.id().toString(), customerId.toString(), order.createdAt().toString(),
                foodId.toString(), customerId.toString(), order.createdAt().toEpochMilli(), customerId.toString());
        if (inserted == 0) {
            if (!Boolean.TRUE.equals(jdbc.queryForObject("""
                    SELECT EXISTS (SELECT 1 FROM food_posts WHERE id = ? AND status = 'ACTIVE')
                    """, Boolean.class, foodId.toString()))) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Food post not found");
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This post is closed for orders, belongs to you, or you already placed two orders");
        }
        return order;
    }

    List<FoodOrder> findForCook(UUID cookId) {
        return jdbc.query("""
                SELECT orders.* FROM food_orders orders JOIN food_posts post ON post.id = orders.food_id
                WHERE post.owner_id = ? ORDER BY orders.created_at DESC, orders.id DESC
                """, ORDER_ROW, cookId.toString());
    }

    void updateStatus(UUID orderId, UUID cookId, OrderStatus next) {
        if (next == OrderStatus.PENDING) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "An order cannot return to pending");
        }
        int updated = jdbc.update("""
                UPDATE food_orders SET status = ?
                WHERE id = ? AND status = ?
                    AND food_id IN (SELECT id FROM food_posts WHERE owner_id = ?)
                """, next.name(), orderId.toString(), next.requiredPreviousStatus().name(), cookId.toString());
        if (updated == 0) {
            if (!Boolean.TRUE.equals(jdbc.queryForObject("""
                    SELECT EXISTS (
                        SELECT 1 FROM food_orders orders JOIN food_posts post ON post.id = orders.food_id
                        WHERE orders.id = ? AND post.owner_id = ?
                    )
                    """, Boolean.class, orderId.toString(), cookId.toString()))) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found");
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Invalid order status transition");
        }
    }
}
