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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
