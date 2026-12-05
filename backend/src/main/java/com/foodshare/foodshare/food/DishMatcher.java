package com.foodshare.foodshare.food;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Matches a plain-English craving ("I want roti, daal and simple veg sabzi") against dish names and
 * descriptions. Words are lower-cased, filler words dropped, and common spellings folded together
 * (daal/dhal → dal, chapati/phulka → roti, chawal → rice), so "daal chawal" finds "Dal rice".
 */
final class DishMatcher {
    private static final Set<String> FILLER = Set.of(
            "i", "im", "id", "me", "my", "we", "us", "a", "an", "the", "and", "or", "with", "without", "some", "any",
            "want", "wants", "wanted", "would", "like", "love", "need", "please", "pls", "get", "have", "eat", "craving",
            "crave", "for", "to", "of", "in", "on", "at", "is", "it", "be", "can", "could", "someone", "anyone", "cook",
            "make", "made", "simple", "plain", "light", "good", "nice", "tasty", "fresh", "hot", "home", "homemade",
            "style", "today", "tonight", "tomorrow", "lunch", "dinner", "breakfast", "now", "just", "bit", "little",
            "lot", "lots", "really", "very", "something", "food", "dish", "dishes", "meal", "plate", "bowl", "portion",
            "one", "two", "three", "few", "less", "more", "too", "also", "maybe", "kind", "type", "sort");

    private static final Map<String, String> SAME_AS = Map.ofEntries(
            Map.entry("daal", "dal"), Map.entry("dhal", "dal"), Map.entry("dahl", "dal"), Map.entry("dhaal", "dal"),
            Map.entry("lentil", "dal"),
            Map.entry("chapati", "roti"), Map.entry("chapatti", "roti"), Map.entry("chapathi", "roti"),
            Map.entry("phulka", "roti"), Map.entry("fulka", "roti"),
            Map.entry("sabji", "sabzi"), Map.entry("subzi", "sabzi"), Map.entry("subji", "sabzi"), Map.entry("sabjee", "sabzi"),
            Map.entry("chawal", "rice"), Map.entry("chaawal", "rice"), Map.entry("bhaat", "rice"), Map.entry("bhat", "rice"),
            Map.entry("penne", "pasta"), Map.entry("spaghetti", "pasta"), Map.entry("macaroni", "pasta"), Map.entry("fusilli", "pasta"),
            Map.entry("idly", "idli"), Map.entry("sambar", "sambhar"), Map.entry("saambar", "sambhar"),
            Map.entry("biriyani", "biryani"), Map.entry("briyani", "biryani"),
            Map.entry("vegetable", "veg"), Map.entry("veggie", "veg"), Map.entry("vegetarian", "veg"),
            Map.entry("curries", "curry"), Map.entry("dosai", "dosa"),
            Map.entry("parantha", "paratha"), Map.entry("parotta", "paratha"), Map.entry("rajmah", "rajma"),
            Map.entry("chole", "chana"), Map.entry("chhole", "chana"), Map.entry("chickpea", "chana"),
            Map.entry("khichri", "khichdi"), Map.entry("khichadi", "khichdi"));

    private DishMatcher() {
    }

    /** The meaningful words of a craving or dish text, each folded to one spelling, in order. */
    static Set<String> terms(String text) {
        Set<String> terms = new LinkedHashSet<>();
        if (text == null) {
            return terms;
        }
        for (String word : text.toLowerCase(Locale.ROOT).split("[^\\p{L}]+")) {
            if (word.length() < 2 || FILLER.contains(word)) {
                continue;
            }
            terms.add(fold(word));
        }
        return terms;
    }

    private static String fold(String word) {
        String folded = SAME_AS.get(word);
        if (folded != null) {
            return folded;
        }
        // Plurals: "rotis" → "roti", "lentils" → "dal", "vegetables" → "veg"; but not "rice"/"glass".
        if (word.length() > 3 && word.endsWith("s") && !word.endsWith("ss")) {
            String singular = word.substring(0, word.length() - 1);
            return SAME_AS.getOrDefault(singular, singular);
        }
        return word;
    }

    /** Dishes sharing at least one word with the craving: most words matched first, then closing soonest. */
    static List<DishMatch> rank(String craving, List<FoodPost> dishes) {
        Set<String> wanted = terms(craving);
        List<DishMatch> matches = new ArrayList<>();
        for (FoodPost dish : dishes) {
            Set<String> dishTerms = terms(dish.foodName() + " " + dish.description());
            List<String> matched = wanted.stream().filter(dishTerms::contains).toList();
            if (!matched.isEmpty()) {
                matches.add(new DishMatch(dish, matched));
            }
        }
        matches.sort(Comparator.<DishMatch>comparingInt(match -> match.matched().size()).reversed()
                .thenComparing(match -> match.post().orderAcceptUntil(), Comparator.nullsLast(Comparator.naturalOrder())));
        return matches;
    }
}
