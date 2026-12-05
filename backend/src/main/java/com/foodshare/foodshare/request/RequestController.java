package com.foodshare.foodshare.request;

import com.foodshare.foodshare.auth.AuthenticatedUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** Cravings: ask neighbours to cook something. All endpoints need a signed-in user. */
@RestController
class RequestController {
    private final RequestService requests;

    RequestController(RequestService requests) {
        this.requests = requests;
    }

    @PostMapping("/api/requests")
    @ResponseStatus(HttpStatus.CREATED)
    FoodRequest create(@Valid @RequestBody CreateFoodRequest request, @AuthenticationPrincipal AuthenticatedUser requester) {
        return requests.create(requester.id(), request);
    }

    @GetMapping("/api/requests/mine")
    List<FoodRequest> findMine(@AuthenticationPrincipal AuthenticatedUser requester) {
        return requests.findMine(requester.id());
    }

    /** For cooks: open requests they could offer to make. */
    @GetMapping("/api/requests/open")
    List<OpenRequest> findOpen(@AuthenticationPrincipal AuthenticatedUser cook) {
        return requests.findOpen(cook.id());
    }

    @PostMapping("/api/requests/{id}/offers")
    @ResponseStatus(HttpStatus.CREATED)
    RequestOffer offer(@PathVariable UUID id, @Valid @RequestBody CreateOffer offer,
                       @AuthenticationPrincipal AuthenticatedUser cook) {
        return requests.offer(id, cook.id(), offer);
    }

    @PostMapping("/api/requests/{id}/offers/{offerId}/withdraw")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void withdraw(@PathVariable UUID id, @PathVariable UUID offerId, @AuthenticationPrincipal AuthenticatedUser cook) {
        requests.withdraw(id, offerId, cook.id());
    }

    /** The requester chooses a cook; the offer becomes an approved order. */
    @PostMapping("/api/requests/{id}/offers/{offerId}/accept")
    AcceptedOffer accept(@PathVariable UUID id, @PathVariable UUID offerId,
                         @AuthenticationPrincipal AuthenticatedUser requester) {
        return requests.accept(id, offerId, requester.id(), requester.mobileNumber());
    }

    @PostMapping("/api/requests/{id}/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancel(@PathVariable UUID id, @AuthenticationPrincipal AuthenticatedUser requester) {
        requests.cancel(id, requester.id());
    }
}
