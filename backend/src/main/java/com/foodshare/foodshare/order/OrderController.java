package com.foodshare.foodshare.order;

import com.foodshare.foodshare.auth.AuthenticatedUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
class OrderController {
    private final OrderService orders;

    OrderController(OrderService orders) {
        this.orders = orders;
    }

    @PostMapping("/api/food-posts/{foodId}/orders")
    @ResponseStatus(HttpStatus.CREATED)
    FoodOrder create(@PathVariable UUID foodId, @AuthenticationPrincipal AuthenticatedUser customer) {
        return orders.create(foodId, customer.id(), customer.mobileNumber());
    }

    @PostMapping("/api/food-posts/{foodId}/guest-orders")
    @ResponseStatus(HttpStatus.CREATED)
    OrderTracking createGuestOrder(@PathVariable UUID foodId, @Valid @RequestBody GuestOrderRequest request,
                                   @AuthenticationPrincipal AuthenticatedUser customer) {
        return orders.createGuestOrder(foodId, customer == null ? null : customer.id(), request);
    }

    @GetMapping("/api/orders/track/{token}")
    ResponseEntity<OrderTracking> track(@PathVariable UUID token) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(orders.track(token));
    }

    @GetMapping("/api/orders/mine")
    List<AccountOrder> findForCustomer(@AuthenticationPrincipal AuthenticatedUser customer) {
        return orders.findForCustomer(customer.id());
    }

    @GetMapping("/api/cook/orders")
    List<FoodOrder> findForCook(@AuthenticationPrincipal AuthenticatedUser cook) {
        return orders.findForCook(cook.id());
    }

    @PatchMapping("/api/cook/orders/{id}/status")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void updateStatus(@PathVariable UUID id, @Valid @RequestBody StatusRequest request,
                      @AuthenticationPrincipal AuthenticatedUser cook) {
        orders.updateStatus(id, cook.id(), request.status());
    }

    record StatusRequest(@NotNull OrderStatus status) {
    }
}
