package com.foodshare.foodshare.food;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DishMatcherTest {
    @Test
    void keepsTheFoodWordsAndFoldsCommonSpellings() {
        assertEquals(Set.of("roti", "dal", "veg", "sabzi"),
                DishMatcher.terms("I want roti, daal and simple veg sabzi"));
        assertEquals(Set.of("dal", "rice"), DishMatcher.terms("Dhal chawal please"));
        assertEquals(Set.of("idli", "sambhar"), DishMatcher.terms("idly sambar"));
        assertEquals(Set.of("roti", "dal", "veg"), DishMatcher.terms("3 chapatis, lentils and vegetables"));
        assertTrue(DishMatcher.terms("I would love something tonight").isEmpty());
    }

    @Test
    void ranksDishesByHowManyRequestedItemsTheyCover() {
        FoodPost dalRice = dish("Dal rice", "Yellow dal with steamed rice", 60);
        FoodPost dalRoti = dish("Dal and phulka", "", 30);
        FoodPost pasta = dish("Penne arrabbiata", "Spicy tomato pasta", 10);

        List<DishMatch> matches = DishMatcher.rank("daal chawal", List.of(pasta, dalRoti, dalRice));

        assertEquals(List.of(dalRice, dalRoti), matches.stream().map(DishMatch::post).toList());
        assertEquals(List.of("dal", "rice"), matches.get(0).matched());
        assertEquals(List.of("dal"), matches.get(1).matched());
        assertEquals(List.of(pasta), DishMatcher.rank("pasta", List.of(dalRice, pasta)).stream().map(DishMatch::post).toList());
    }

    @Test
    void equalMatchesCloseSoonestFirst() {
        FoodPost later = dish("Chicken curry", "", 120);
        FoodPost sooner = dish("Chicken curry", "", 20);
        assertEquals(List.of(sooner, later),
                DishMatcher.rank("chicken curry", List.of(later, sooner)).stream().map(DishMatch::post).toList());
    }

    private static FoodPost dish(String name, String description, int closesInMinutes) {
        return new FoodPost(UUID.randomUUID(), name, description, 4, 4, UUID.randomUUID(), "Cook", Instant.now(), 1,
                Instant.now().plusSeconds(closesInMinutes * 60L), new BigDecimal("5.00"), "/x", FoodPostStatus.ACTIVE, null);
    }
}
