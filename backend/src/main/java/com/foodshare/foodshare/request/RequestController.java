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

    @PostMapping("/api/requests/{id}/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancel(@PathVariable UUID id, @AuthenticationPrincipal AuthenticatedUser requester) {
        requests.cancel(id, requester.id());
    }
}
