package com.foodshare.foodshare.food;

import java.util.List;

/** A dish that matches a craving, with the craving's words it matched (e.g. ["dal", "rice"]). */
public record DishMatch(FoodPost post, List<String> matched) {
}
