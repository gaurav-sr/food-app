package com.foodshare.foodshare.order;

import com.foodshare.foodshare.contact.MobileNumbers;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
class OrderService {
    private static final RowMapper<FoodOrder> ORDER_ROW = (row, index) -> new FoodOrder(
            UUID.fromString(row.getString("id")),
            UUID.fromString(row.getString("food_id")),
            row.getString("customer_id") == null ? null : UUID.fromString(row.getString("customer_id")),
            OrderStatus.valueOf(row.getString("status")),
            Instant.parse(row.getString("created_at")),
            row.getString("mobile_number"),
            row.getInt("order_count"));

    private final JdbcTemplate jdbc;

    OrderService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    FoodOrder create(UUID foodId, UUID customerId, String mobileNumber) {
        return insert(foodId, customerId, mobileNumber, 1, null);
    }

    OrderTracking createGuestOrder(UUID foodId, UUID customerId, GuestOrderRequest request) {
        String mobileNumber = MobileNumbers.normalize(request.mobileNumber());
        UUID token = UUID.randomUUID();
        insert(foodId, customerId, mobileNumber, request.orderCount(), token);
        return track(token);
    }

    OrderTracking track(UUID token) {
        return jdbc.query("""
                SELECT post.food_name, post.owner_name, post.price_cents, orders.order_count, orders.status,
                    orders.created_at
                FROM food_orders orders JOIN food_posts post ON post.id = orders.food_id
                WHERE orders.tracking_token = ?
                """, (row, index) -> new OrderTracking(token, row.getString("food_name"),
                row.getInt("order_count"), OrderStatus.valueOf(row.getString("status")),
                row.getString("owner_name"), Instant.parse(row.getString("created_at")), totalPrice(row)),
                token.toString())
                .stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found"));
    }

    private FoodOrder insert(UUID foodId, UUID customerId, String mobileNumber, int orderCount, UUID trackingToken) {
        FoodOrder order = new FoodOrder(UUID.randomUUID(), foodId, customerId, OrderStatus.PENDING,
                Instant.now(), mobileNumber, orderCount);
        String customer = customerId == null ? null : customerId.toString();
        String token = trackingToken == null ? null : trackingToken.toString();
        int inserted = jdbc.update("""
                INSERT INTO food_orders (id, food_id, customer_id, status, created_at,
                    mobile_number, order_count, tracking_token)
                SELECT ?, post.id, ?, 'PENDING', ?, ?, ?, ?
                FROM food_posts post
                WHERE post.id = ? AND post.status = 'ACTIVE' AND post.request_id IS NULL
                    AND (? IS NULL OR post.owner_id <> ?)
                    AND post.order_accept_until > ?
                    AND COALESCE((
                        SELECT SUM(order_count) FROM food_orders
                        WHERE food_id = post.id AND (customer_id = ? OR mobile_number = ?)
                    ), 0) + ? <= 2
                    AND COALESCE((
                        SELECT SUM(order_count) FROM food_orders
                        WHERE food_id = post.id AND status <> 'DECLINED'
                    ), 0) + ? <= post.max_orders
                """, order.id().toString(), customer, order.createdAt().toString(),
                mobileNumber, orderCount, token, foodId.toString(), customer, customer,
                order.createdAt().toEpochMilli(), customer, mobileNumber, orderCount, orderCount);
        if (inserted == 0) {
            if (!Boolean.TRUE.equals(jdbc.queryForObject("""
                    SELECT EXISTS (SELECT 1 FROM food_posts WHERE id = ? AND status = 'ACTIVE' AND request_id IS NULL)
                    """, Boolean.class, foodId.toString()))) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Food post not found");
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This post is closed or sold out, belongs to you, or exceeds the two-order limit");
        }
        return order;
    }

    List<AccountOrder> findForCustomer(UUID customerId) {
        return jdbc.query("""
                SELECT orders.id, orders.tracking_token, post.food_name, orders.order_count, orders.status,
                    post.owner_name, post.price_cents, orders.created_at
                FROM food_orders orders JOIN food_posts post ON post.id = orders.food_id
                WHERE orders.customer_id = ?
                ORDER BY orders.created_at DESC, orders.id DESC
                """, (row, index) -> {
            String token = row.getString("tracking_token");
            return new AccountOrder(UUID.fromString(row.getString("id")),
                    token == null ? null : UUID.fromString(token), row.getString("food_name"),
                    row.getInt("order_count"), OrderStatus.valueOf(row.getString("status")),
                    row.getString("owner_name"), Instant.parse(row.getString("created_at")), totalPrice(row));
        }, customerId.toString());
    }

    private static BigDecimal totalPrice(ResultSet row) throws SQLException {
        long priceCents = row.getLong("price_cents");
        return row.wasNull() ? null : BigDecimal.valueOf(priceCents * row.getInt("order_count"), 2);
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
