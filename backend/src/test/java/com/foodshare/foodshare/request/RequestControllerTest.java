package com.foodshare.foodshare.request;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:file:foodshare-test?mode=memory&cache=shared"
})
class RequestControllerTest {
    private static final AtomicLong NEXT_MOBILE = new AtomicLong(1240000000L);

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void clearDatabase() {
        jdbc.update("DELETE FROM request_offers");
        jdbc.update("DELETE FROM food_requests");
        jdbc.update("DELETE FROM food_orders");
        jdbc.update("DELETE FROM food_posts");
        jdbc.update("DELETE FROM users");
    }

    @Test
    void aSignedInNeighbourCanAskForADishAndSeeIt() throws Exception {
        String asha = register("Asha Rao");
        String neededBy = Instant.now().plusSeconds(3 * 3600).toString();

        createRequest(asha, Map.of("text", "  I want   dal rice ", "servings", 2, "neededBy", neededBy,
                "budget", 12.5, "notes", "No peanuts please"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.text").value("I want dal rice"))
                .andExpect(jsonPath("$.servings").value(2))
                .andExpect(jsonPath("$.budget").value(12.5))
                .andExpect(jsonPath("$.notes").value("No peanuts please"))
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andExpect(jsonPath("$.offers", hasSize(0)));

        mockMvc.perform(get("/api/requests/mine").header("Authorization", asha))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].text").value("I want dal rice"));
        mockMvc.perform(get("/api/requests/mine").header("Authorization", register("Ben")))
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void askingNeedsSignInAndSensibleDetails() throws Exception {
        String later = Instant.now().plusSeconds(3600).toString();
        mockMvc.perform(post("/api/requests").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("text", "dal", "servings", 1, "neededBy", later))))
                .andExpect(status().isUnauthorized());

        String asha = register("Asha");
        createRequest(asha, Map.of("text", "  ", "servings", 1, "neededBy", later)).andExpect(status().isBadRequest());
        createRequest(asha, Map.of("text", "dal rice", "servings", 0, "neededBy", later)).andExpect(status().isBadRequest());
        createRequest(asha, Map.of("text", "dal rice", "servings", 21, "neededBy", later)).andExpect(status().isBadRequest());
        createRequest(asha, Map.of("text", "dal rice", "servings", 1,
                "neededBy", Instant.now().minusSeconds(60).toString())).andExpect(status().isBadRequest());
        createRequest(asha, Map.of("text", "dal rice", "servings", 1,
                "neededBy", Instant.now().plusSeconds(8 * 24 * 3600).toString())).andExpect(status().isBadRequest());
        createRequest(asha, Map.of("text", "dal rice", "servings", 1, "neededBy", later, "budget", -1))
                .andExpect(status().isBadRequest());
    }

    @Test
    void atMostTwoOpenRequestsPerPerson() throws Exception {
        String asha = register("Asha");
        String first = ask(asha, "dal rice");
        ask(asha, "idli sambhar");
        createRequest(asha, Map.of("text", "pasta", "servings", 1, "neededBy", Instant.now().plusSeconds(3600).toString()))
                .andExpect(status().isConflict());

        cancel(first, asha).andExpect(status().isNoContent());
        ask(asha, "pasta");

        // A request whose time has passed no longer counts, and shows as expired.
        jdbc.update("UPDATE food_requests SET needed_by = ? WHERE request_text = 'pasta'", Instant.now().toEpochMilli() - 1000);
        ask(asha, "chicken curry");
        mockMvc.perform(get("/api/requests/mine").header("Authorization", asha))
                .andExpect(jsonPath("$[?(@.text == 'pasta')].status").value("EXPIRED"))
                .andExpect(jsonPath("$[?(@.text == 'dal rice')].status").value("CANCELLED"));
    }

    @Test
    void onlyTheRequesterCanCancelAndOnlyOnce() throws Exception {
        String asha = register("Asha");
        String id = ask(asha, "dal rice");

        cancel(id, register("Ben")).andExpect(status().isNotFound());
        cancel(id, asha).andExpect(status().isNoContent());
        cancel(id, asha).andExpect(status().isConflict());
    }

    @Test
    void cooksOfferAndTheChosenOfferBecomesAnApprovedOrder() throws Exception {
        String asha = register("Asha Rao");
        String priya = register("Priya Cook");
        String ravi = register("Ravi");
        String requestId = ask(asha, "idli sambhar");
        String readyAt = Instant.now().plusSeconds(1800).toString();

        // Cooks see the request with the requester's first name only, never their own requests.
        mockMvc.perform(get("/api/requests/open").header("Authorization", priya))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].requesterName").value("Asha"))
                .andExpect(jsonPath("$[0].text").value("idli sambhar"))
                .andExpect(jsonPath("$[0].offerCount").value(0))
                .andExpect(jsonPath("$[0].myOffer").doesNotExist())
                .andExpect(jsonPath("$[0].mobileNumber").doesNotExist());
        mockMvc.perform(get("/api/requests/open").header("Authorization", asha)).andExpect(jsonPath("$", hasSize(0)));
        offer(requestId, asha, 5, readyAt).andExpect(status().isConflict());

        String priyaOffer = json(offer(requestId, priya, 9, readyAt).andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("OFFERED")).andReturn()).get("id").asText();
        // Offering again updates the same offer.
        offer(requestId, priya, 8, readyAt).andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(priyaOffer)).andExpect(jsonPath("$.price").value(8));
        String raviOffer = json(offer(requestId, ravi, 7, readyAt).andExpect(status().isCreated()).andReturn()).get("id").asText();
        mockMvc.perform(get("/api/requests/open").header("Authorization", priya))
                .andExpect(jsonPath("$[0].offerCount").value(2))
                .andExpect(jsonPath("$[0].myOffer.price").value(8));

        mockMvc.perform(get("/api/requests/mine").header("Authorization", asha))
                .andExpect(jsonPath("$[0].offers", hasSize(2)))
                .andExpect(jsonPath("$[0].offers[0].cookName").value("Ravi"))
                .andExpect(jsonPath("$[0].offers[1].cookName").value("Priya Cook"));

        // Only the requester can choose.
        accept(requestId, priyaOffer, ravi).andExpect(status().isNotFound());
        JsonNode accepted = json(accept(requestId, priyaOffer, asha).andExpect(status().isOk()).andReturn());
        accept(requestId, raviOffer, asha).andExpect(status().isConflict());

        mockMvc.perform(get("/api/requests/mine").header("Authorization", asha))
                .andExpect(jsonPath("$[0].status").value("COOK_CHOSEN"))
                .andExpect(jsonPath("$[0].offers[?(@.cookName == 'Priya Cook')].status").value("ACCEPTED"))
                .andExpect(jsonPath("$[0].offers[?(@.cookName == 'Priya Cook')].orderId").value(accepted.get("orderId").asText()))
                .andExpect(jsonPath("$[0].offers[?(@.cookName == 'Ravi')].status").value("DECLINED"));
        mockMvc.perform(get("/api/requests/open").header("Authorization", ravi)).andExpect(jsonPath("$", hasSize(0)));

        // It's a normal order now: approved, in the requester's orders and the cook's list, with the requester's number.
        mockMvc.perform(get("/api/orders/mine").header("Authorization", asha))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].foodName").value("idli sambhar"))
                .andExpect(jsonPath("$[0].status").value("APPROVED"))
                .andExpect(jsonPath("$[0].cookName").value("Priya Cook"))
                .andExpect(jsonPath("$[0].totalPrice").value(8));
        mockMvc.perform(get("/api/orders/track/{token}", accepted.get("trackingToken").asText()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"));
        mockMvc.perform(get("/api/cook/orders").header("Authorization", priya))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].status").value("APPROVED"))
                .andExpect(jsonPath("$[0].mobileNumber").isNotEmpty());
        String orderId = accepted.get("orderId").asText();
        mockMvc.perform(patch("/api/cook/orders/{id}/status", orderId).header("Authorization", priya)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"IN_PROGRESS\"}"))
                .andExpect(status().isNoContent());

        // The private dish stays off the public feed, search and shared links, and can't be ordered directly.
        String dishId = jdbc.queryForObject("SELECT id FROM food_posts WHERE request_id = ?", String.class, requestId);
        mockMvc.perform(get("/api/food-posts")).andExpect(jsonPath("$", hasSize(0)));
        mockMvc.perform(get("/api/food-posts/search").param("q", "idli")).andExpect(jsonPath("$", hasSize(0)));
        mockMvc.perform(get("/api/food-posts/{id}", dishId)).andExpect(status().isNotFound());
        mockMvc.perform(post("/api/food-posts/{id}/orders", dishId).header("Authorization", ravi))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/food-posts/mine").header("Authorization", priya))
                .andExpect(jsonPath("$[0].requestId").value(requestId));
    }

    @Test
    void aFailedAcceptChangesNothing() throws Exception {
        String asha = register("Asha");
        String priya = register("Priya");
        String requestId = ask(asha, "pasta");
        String offerId = json(offer(requestId, priya, 6, Instant.now().plusSeconds(1800).toString())
                .andExpect(status().isCreated()).andReturn()).get("id").asText();
        mockMvc.perform(post("/api/requests/{id}/offers/{offerId}/withdraw", requestId, offerId).header("Authorization", priya))
                .andExpect(status().isNoContent());

        accept(requestId, offerId, asha).andExpect(status().isConflict());
        mockMvc.perform(get("/api/requests/mine").header("Authorization", asha))
                .andExpect(jsonPath("$[0].status").value("OPEN"))
                .andExpect(jsonPath("$[0].offers", hasSize(0)));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM food_orders", Integer.class));

        // A withdrawn offer can be made again, and a cancelled request takes no more offers.
        offer(requestId, priya, 6, Instant.now().plusSeconds(1800).toString()).andExpect(status().isCreated());
        cancel(requestId, asha).andExpect(status().isNoContent());
        offer(requestId, priya, 6, Instant.now().plusSeconds(1800).toString()).andExpect(status().isConflict());
        mockMvc.perform(get("/api/requests/mine").header("Authorization", asha))
                .andExpect(jsonPath("$[0].offers[0].status").value("DECLINED"));
    }

    private ResultActions offer(String requestId, String cook, double price, String readyAt) throws Exception {
        return mockMvc.perform(post("/api/requests/{id}/offers", requestId).header("Authorization", cook)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("price", price, "readyAt", readyAt, "note", "Fresh"))));
    }

    private ResultActions accept(String requestId, String offerId, String token) throws Exception {
        return mockMvc.perform(post("/api/requests/{id}/offers/{offerId}/accept", requestId, offerId)
                .header("Authorization", token));
    }

    private String ask(String token, String text) throws Exception {
        MvcResult result = createRequest(token, Map.of("text", text, "servings", 1,
                "neededBy", Instant.now().plusSeconds(3600).toString()))
                .andExpect(status().isCreated()).andReturn();
        return json(result).get("id").asText();
    }

    private ResultActions createRequest(String token, Map<String, Object> body) throws Exception {
        return mockMvc.perform(post("/api/requests").header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    private ResultActions cancel(String id, String token) throws Exception {
        return mockMvc.perform(post("/api/requests/{id}/cancel", id).header("Authorization", token));
    }

    private String register(String name) throws Exception {
        String mobile = "+1" + NEXT_MOBILE.incrementAndGet();
        mockMvc.perform(post("/api/auth/otp").contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("mobileNumber", mobile)))).andExpect(status().isOk());
        Map<String, String> verify = new HashMap<>(Map.of("mobileNumber", mobile, "otp", "1111", "displayName", name));
        MvcResult result = mockMvc.perform(post("/api/auth/otp/verify").contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(verify))).andExpect(status().isOk()).andReturn();
        return "Bearer " + json(result).get("token").asText();
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }
}
