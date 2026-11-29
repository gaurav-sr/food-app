package com.foodshare.foodshare.food;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.foodshare.foodshare.auth.AuthRequest;
import com.foodshare.foodshare.auth.RegisterRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.context.TestPropertySource;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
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
class FoodPostControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @BeforeEach
    void clearDatabase() {
        jdbcTemplate.update("DELETE FROM food_orders");
        jdbcTemplate.update("DELETE FROM food_posts");
        jdbcTemplate.update("DELETE FROM users");
    }

    @Test
    void registrationLoginAndFoodPostRequireValidAuthentication() throws Exception {
        String email = UUID.randomUUID() + "@example.com";
        String registerBody = objectMapper.writeValueAsString(
                new RegisterRequest("Jamie", email, "sharedfood123"));

        MvcResult registration = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.user.displayName").value("Jamie"))
                .andExpect(jsonPath("$.user.email").value(email))
                .andReturn();

        String registrationToken = objectMapper.readTree(
                registration.getResponse().getContentAsString()).get("token").asText();
        String storedHash = jdbcTemplate.queryForObject(
                "SELECT password_hash FROM users WHERE email = ?", String.class, email);
        assertTrue(storedHash.startsWith("$2"));
        assertNotEquals("sharedfood123", storedHash);

        mockMvc.perform(post("/api/food-posts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"foodName":"Vegetable curry","description":"Mild and filling","servings":4,
                                 "servingsPerOrder":2,"orderAcceptUntil":"%s","price":4.25}
                                """.formatted(Instant.now().plusSeconds(3600))))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody))
                .andExpect(status().isConflict());

        MvcResult login = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AuthRequest(email, "sharedfood123"))))
                .andExpect(status().isOk())
                .andReturn();
        String token = objectMapper.readTree(login.getResponse().getContentAsString()).get("token").asText();

        mockMvc.perform(post("/api/food-posts")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"foodName":"Vegetable curry","description":"Mild and filling","servings":4,
                                 "servingsPerOrder":2,"orderAcceptUntil":"%s","price":4.25}
                                """.formatted(Instant.now().plusSeconds(3600))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.foodName").value("Vegetable curry"))
                .andExpect(jsonPath("$.servings").value(4))
                .andExpect(jsonPath("$.ownerName").value("Jamie"))
                .andExpect(jsonPath("$.ownerId").isNotEmpty())
                .andExpect(jsonPath("$.id").isNotEmpty());

        mockMvc.perform(get("/api/food-posts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        mockMvc.perform(post("/api/auth/logout")
                        .header("Authorization", "Bearer " + registrationToken))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + registrationToken))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void registeredCookPublishesAndFulfillsAnOrderFromTheSharedUrl() throws Exception {
        String cook = register("Cook");
        String customer = register("Customer");
        String customerId = json(mockMvc.perform(get("/api/auth/me").header("Authorization", customer))
                .andExpect(status().isOk()).andReturn()).get("id").asText();
        Instant cutoff = Instant.now().plusSeconds(3600).truncatedTo(ChronoUnit.MILLIS);
        JsonNode food = publishFood(cook, cutoff);
        String foodId = food.get("id").asText();
        String url = food.get("url").asText();
        assertEquals("/api/food-posts/" + foodId, url);
        assertEquals(url, jdbcTemplate.queryForObject(
                "SELECT url FROM food_posts WHERE id = ?", String.class, foodId));

        mockMvc.perform(get("/api/food-posts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].url").value(url));
        MvcResult sharedPost = mockMvc.perform(get(url))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.foodName").value("Soup"))
                .andExpect(jsonPath("$.description").value("Tomato"))
                .andExpect(jsonPath("$.servingsPerOrder").value(2))
                .andExpect(jsonPath("$.price").value(3.5))
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andReturn();
        assertEquals(cutoff, Instant.parse(json(sharedPost).get("orderAcceptUntil").asText()));

        MvcResult placement = mockMvc.perform(post(url + "/orders").header("Authorization", customer))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.foodId").value(foodId))
                .andExpect(jsonPath("$.customerId").value(customerId))
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andReturn();
        String orderId = json(placement).get("id").asText();
        assertCookOrder(cook, orderId, "PENDING");

        changeOrderStatus(orderId, cook, "APPROVED").andExpect(status().isNoContent());
        assertCookOrder(cook, orderId, "APPROVED");
        changeOrderStatus(orderId, cook, "IN_PROGRESS").andExpect(status().isNoContent());
        assertCookOrder(cook, orderId, "IN_PROGRESS");
        changeOrderStatus(orderId, cook, "READY").andExpect(status().isNoContent());
        assertCookOrder(cook, orderId, "READY");

        changeOrderStatus(orderId, cook, "DECLINED").andExpect(status().isConflict());
        assertCookOrder(cook, orderId, "READY");
    }

    @Test
    void onlyThePostingCookCanDeclineAnOrderAndDeclinedOrdersStayDeclined() throws Exception {
        String cook = register("Cook");
        String customer = register("Customer");
        String otherCook = register("Other cook");
        String url = publishFood(cook, Instant.now().plusSeconds(3600)).get("url").asText();
        String orderId = placeOrder(url, customer);

        mockMvc.perform(get("/api/cook/orders")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/cook/orders").header("Authorization", otherCook))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
        changeOrderStatus(orderId, customer, "DECLINED").andExpect(status().isNotFound());
        changeOrderStatus(orderId, otherCook, "APPROVED").andExpect(status().isNotFound());
        changeOrderStatus(orderId, cook, "READY").andExpect(status().isConflict());
        assertCookOrder(cook, orderId, "PENDING");

        changeOrderStatus(orderId, cook, "DECLINED").andExpect(status().isNoContent());
        changeOrderStatus(orderId, cook, "APPROVED").andExpect(status().isConflict());
        assertCookOrder(cook, orderId, "DECLINED");
    }

    @Test
    void orderLimitAppliesToEachCustomerAndPost() throws Exception {
        String cook = register("Cook");
        String customer = register("Customer");
        String otherCustomer = register("Other customer");
        Instant cutoff = Instant.now().plusSeconds(3600);
        String firstUrl = publishFood(cook, cutoff).get("url").asText();
        String secondUrl = publishFood(cook, cutoff).get("url").asText();

        placeOrder(firstUrl, customer);
        placeOrder(firstUrl, customer);
        mockMvc.perform(post(firstUrl + "/orders").header("Authorization", customer))
                .andExpect(status().isConflict());
        placeOrder(firstUrl, otherCustomer);
        placeOrder(secondUrl, customer);
        mockMvc.perform(get("/api/cook/orders").header("Authorization", cook))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(4)));
    }

    @Test
    void ordersRequireSignInAndAnOpenPostFromAnotherCook() throws Exception {
        String cook = register("Cook");
        String customer = register("Customer");
        String url = publishFood(cook, Instant.now().plusSeconds(3600)).get("url").asText();

        mockMvc.perform(post(url + "/orders")).andExpect(status().isUnauthorized());
        mockMvc.perform(post(url + "/orders").header("Authorization", cook))
                .andExpect(status().isConflict());
        jdbcTemplate.update("UPDATE food_posts SET order_accept_until = ? WHERE url = ?",
                Instant.now().minusSeconds(60).toEpochMilli(), url);
        mockMvc.perform(post(url + "/orders").header("Authorization", customer))
                .andExpect(status().isConflict());
        mockMvc.perform(get("/api/cook/orders").header("Authorization", cook))
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void onlyTheOwnerControlsPostVisibilityAndDeletionIsFinal() throws Exception {
        String cook = register("Cook");
        String customer = register("Customer");
        String url = publishFood(cook, Instant.now().plusSeconds(3600)).get("url").asText();

        mockMvc.perform(get("/api/food-posts/mine")).andExpect(status().isUnauthorized());
        changePostStatus(url, customer, "INACTIVE").andExpect(status().isNotFound());
        changePostStatus(url, cook, "INACTIVE").andExpect(status().isNoContent());
        mockMvc.perform(get("/api/food-posts/mine").header("Authorization", cook))
                .andExpect(jsonPath("$[0].status").value("INACTIVE"));
        mockMvc.perform(get("/api/food-posts")).andExpect(jsonPath("$", hasSize(0)));
        mockMvc.perform(get(url)).andExpect(status().isNotFound());
        mockMvc.perform(post(url + "/orders").header("Authorization", customer))
                .andExpect(status().isNotFound());

        changePostStatus(url, cook, "ACTIVE").andExpect(status().isNoContent());
        mockMvc.perform(get(url)).andExpect(status().isOk());

        changePostStatus(url, cook, "DELETED").andExpect(status().isNoContent());
        mockMvc.perform(get(url)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/food-posts/mine").header("Authorization", cook))
                .andExpect(jsonPath("$", hasSize(0)));
        mockMvc.perform(post(url + "/orders").header("Authorization", customer))
                .andExpect(status().isNotFound());
        changePostStatus(url, cook, "ACTIVE").andExpect(status().isNotFound());
    }

    private JsonNode publishFood(String cook, Instant cutoff) throws Exception {
        return json(mockMvc.perform(post("/api/food-posts")
                        .header("Authorization", cook)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"foodName":"Soup","description":"Tomato","servingsPerOrder":2,
                                 "orderAcceptUntil":"%s","price":3.50}
                                """.formatted(cutoff)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andReturn());
    }

    private ResultActions changePostStatus(String url, String authorization, String newStatus) throws Exception {
        return mockMvc.perform(patch(url + "/status")
                .header("Authorization", authorization)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("status", newStatus))));
    }

    private void assertCookOrder(String cook, String orderId, String expectedStatus) throws Exception {
        mockMvc.perform(get("/api/cook/orders").header("Authorization", cook))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(orderId))
                .andExpect(jsonPath("$[0].status").value(expectedStatus));
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private String register(String name) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new RegisterRequest(name, UUID.randomUUID() + "@example.com", "sharedfood123"))))
                .andExpect(status().isCreated()).andReturn();
        return "Bearer " + json(result).get("token").asText();
    }

    private String placeOrder(String url, String customer) throws Exception {
        MvcResult result = mockMvc.perform(post(url + "/orders").header("Authorization", customer))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andReturn();
        return json(result).get("id").asText();
    }

    private ResultActions changeOrderStatus(
            String orderId, String authorization, String status) throws Exception {
        return mockMvc.perform(patch("/api/cook/orders/{id}/status", orderId)
                .header("Authorization", authorization)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("status", status))));
    }

    @Test
    void rejectsInvalidRegistrationAndFoodPostInput() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"displayName":"Jamie","email":"not-an-email","password":"short"}
                                """))
                .andExpect(status().isBadRequest());

        String email = UUID.randomUUID() + "@example.com";
        MvcResult registration = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new RegisterRequest("Alex", email, "sharedfood123"))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode response = objectMapper.readTree(registration.getResponse().getContentAsString());
        String token = response.get("token").asText();

        mockMvc.perform(post("/api/food-posts")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"foodName":"  ","description":"","servings":0}
                                """))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new AuthRequest(email, "wrongpassword"))))
                .andExpect(status().isUnauthorized());
    }
}
