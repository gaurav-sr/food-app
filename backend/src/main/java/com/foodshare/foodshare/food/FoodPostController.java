package com.foodshare.foodshare.food;

import com.foodshare.foodshare.auth.AuthenticatedUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/food-posts")
public class FoodPostController {
    private final FoodPostService foodPostService;

    public FoodPostController(FoodPostService foodPostService) {
        this.foodPostService = foodPostService;
    }

    @GetMapping
    public List<FoodPost> findAll() {
        return foodPostService.findAll();
    }

    /** Dishes open for orders that match a plain-English craving, e.g. {@code ?q=I want daal chawal}. */
    @GetMapping("/search")
    public List<DishMatch> search(@RequestParam(name = "q", defaultValue = "") String craving) {
        return foodPostService.search(craving.length() > 200 ? craving.substring(0, 200) : craving);
    }

    @GetMapping("/{id}")
    public FoodPost findActive(@PathVariable UUID id) {
        return foodPostService.findActive(id);
    }

    @GetMapping("/mine")
    public List<FoodPost> findOwned(@AuthenticationPrincipal AuthenticatedUser owner) {
        return foodPostService.findOwned(owner.id());
    }

    @PatchMapping("/{id}/status")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateStatus(@PathVariable UUID id, @Valid @RequestBody StatusRequest request,
                             @AuthenticationPrincipal AuthenticatedUser owner) {
        foodPostService.updateStatus(id, owner.id(), request.status());
    }

    public record StatusRequest(@NotNull FoodPostStatus status) {
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public FoodPost create(
            @Valid @RequestBody CreateFoodPostRequest request,
            @AuthenticationPrincipal AuthenticatedUser owner
    ) {
        return foodPostService.create(request, owner);
    }
}
