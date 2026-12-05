package com.foodshare.foodshare.food;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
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
    private static final AtomicLong NEXT_MOBILE = new AtomicLong(1230000000L);
    private static final String TEST_OTP = "1111";
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @BeforeEach
    void clearDatabase() {
        jdbcTemplate.update("DELETE FROM request_offers");
        jdbcTemplate.update("DELETE FROM food_requests");
        jdbcTemplate.update("DELETE FROM food_orders");
        jdbcTemplate.update("DELETE FROM food_posts");
        jdbcTemplate.update("DELETE FROM users");
    }

    @Test
    void otpSignInCreatesAnAccountAndSignsExistingUsersBackIn() throws Exception {
        String mobile = nextMobile();

        requestOtp(mobile).andExpect(status().isOk())
                .andExpect(jsonPath("$.mobileNumber").value(mobile))
                .andExpect(jsonPath("$.newUser").value(true))
                .andExpect(jsonPath("$.expiresInSeconds").value(300));
        verifyOtp(mobile, "2222", "Jamie").andExpect(status().isUnauthorized());
        verifyOtp(mobile, TEST_OTP, null).andExpect(status().isBadRequest());

        JsonNode created = json(verifyOtp(mobile, TEST_OTP, " Jamie ").andExpect(status().isOk())
                .andExpect(jsonPath("$.user.displayName").value("Jamie"))
                .andExpect(jsonPath("$.user.mobileNumber").value(mobile))
                .andReturn());
        String registrationToken = created.get("token").asText();
        String userId = created.get("user").get("id").asText();
        assertTrue(jdbcTemplate.queryForList("PRAGMA table_info(users)").stream()
                .noneMatch(column -> "password_hash".equals(column.get("name"))));

        verifyOtp(mobile, TEST_OTP, null).andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/food-posts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"foodName":"Vegetable curry","description":"Mild and filling","maxOrders":4,
                                 "servingsPerOrder":2,"orderAcceptUntil":"%s","price":4.25}
                                """.formatted(Instant.now().plusSeconds(3600))))
                .andExpect(status().isUnauthorized());

        requestOtp(mobile).andExpect(status().isOk()).andExpect(jsonPath("$.newUser").value(false));
        String token = json(verifyOtp(mobile, TEST_OTP, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.user.id").value(userId))
                .andExpect(jsonPath("$.user.displayName").value("Jamie"))
                .andReturn()).get("token").asText();

        mockMvc.perform(post("/api/food-posts")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"foodName":"Vegetable curry","description":"Mild and filling","maxOrders":4,
                                 "servingsPerOrder":2,"orderAcceptUntil":"%s","price":4.25}
                                """.formatted(Instant.now().plusSeconds(3600))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.foodName").value("Vegetable curry"))
                .andExpect(jsonPath("$.maxOrders").value(4))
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
        mockMvc.perform(get("/api/orders/mine"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/orders/mine").header("Authorization", customer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(orderId))
                .andExpect(jsonPath("$[0].foodName").value("Soup"))
                .andExpect(jsonPath("$[0].status").value("READY"))
                .andExpect(jsonPath("$[0].mobileNumber").doesNotExist());
        mockMvc.perform(get("/api/orders/mine").header("Authorization", cook))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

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

    @Test
    void migratedPostsWithoutOrderDetailsRemainVisible() throws Exception {
        String cook = register("Cook");
        String customer = register("Customer");
        String ownerId = json(mockMvc.perform(get("/api/auth/me").header("Authorization", cook))
                .andExpect(status().isOk()).andReturn()).get("id").asText();
        String postId = UUID.randomUUID().toString();
        String url = "/api/food-posts/" + postId;
        jdbcTemplate.update("""
                INSERT INTO food_posts (id, food_name, description, servings, owner_id, owner_name, created_at, url)
                VALUES (?, 'Legacy soup', 'Tomato', 4, ?, 'Cook', ?, ?)
                """, postId, ownerId, Instant.now().toString(), url);

        mockMvc.perform(get("/api/food-posts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(postId));
        mockMvc.perform(get("/api/food-posts/mine").header("Authorization", cook))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(postId));
        mockMvc.perform(get(url))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.servingsPerOrder").value(nullValue()))
                .andExpect(jsonPath("$.orderAcceptUntil").value(nullValue()))
                .andExpect(jsonPath("$.price").value(nullValue()));
        mockMvc.perform(post(url + "/orders").header("Authorization", customer))
                .andExpect(status().isConflict());
    }

    @Test
    void guestsOrderByMobileAndTrackOnlyTheirOwnReceipt() throws Exception {
        String cook = register("Cook");
        String otherCook = register("Other cook");
        String url = publishFood(cook, Instant.now().plusSeconds(3600)).get("url").asText();
        String placementUrl = url + "/guest-orders";

        placeGuestOrder(placementUrl, "-------", 1).andExpect(status().isBadRequest());
        placeGuestOrder(placementUrl, "+353 85 123 4567", 3).andExpect(status().isBadRequest());
        String token = json(placeGuestOrder(placementUrl, "+353 85 123 4567", 2)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.orderCount").value(2))
                .andExpect(jsonPath("$.mobileNumber").doesNotExist())
                .andReturn()).get("trackingToken").asText();
        placeGuestOrder(placementUrl, "00353 (85) 123-4567", 1).andExpect(status().isConflict());

        String orderId = json(mockMvc.perform(get("/api/cook/orders").header("Authorization", cook))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].mobileNumber").value("+353851234567"))
                .andExpect(jsonPath("$[0].orderCount").value(2))
                .andExpect(jsonPath("$[0].trackingToken").doesNotExist())
                .andReturn()).get(0).get("id").asText();
        mockMvc.perform(get("/api/cook/orders").header("Authorization", otherCook))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
        mockMvc.perform(get("/api/orders/track/{token}", orderId)).andExpect(status().isNotFound());
        changeOrderStatus(orderId, otherCook, "APPROVED").andExpect(status().isNotFound());

        String trackingUrl = "/api/orders/track/" + token;
        mockMvc.perform(get(trackingUrl)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING"));
        changeOrderStatus(orderId, cook, "APPROVED").andExpect(status().isNoContent());
        mockMvc.perform(get(trackingUrl)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"));
        changeOrderStatus(orderId, cook, "IN_PROGRESS").andExpect(status().isNoContent());
        changeOrderStatus(orderId, cook, "READY").andExpect(status().isNoContent());
        changePostStatus(url, cook, "DELETED").andExpect(status().isNoContent());
        placeGuestOrder(placementUrl, "0851234567", 1).andExpect(status().isNotFound());
        mockMvc.perform(get(trackingUrl)).andExpect(status().isOk())
                .andExpect(jsonPath("$.foodName").value("Soup"))
                .andExpect(jsonPath("$.status").value("READY"))
                .andExpect(jsonPath("$.mobileNumber").doesNotExist());
    }

    private ResultActions placeGuestOrder(String url, String mobileNumber, int orderCount) throws Exception {
        return mockMvc.perform(post(url).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("mobileNumber", mobileNumber, "orderCount", orderCount))));
    }

    @Test
    void profileEmailCanBeAddedAndUpdatedWithoutChangingMobileLogin() throws Exception {
        String customer = register("Customer");
        String otherCustomer = register("Other customer");
        mockMvc.perform(patch("/api/auth/me").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"demo@example.com"}
                                """))
                .andExpect(status().isUnauthorized());
        updateEmail(customer, "invalid").andExpect(status().isBadRequest());
        updateEmail(customer, "DEMO@example.com").andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("demo@example.com"));
        updateEmail(otherCustomer, "demo@example.com").andExpect(status().isConflict());
        String mobile = json(updateEmail(customer, "updated@example.com")
                .andExpect(status().isOk()).andReturn()).get("mobileNumber").asText();
        mockMvc.perform(get("/api/auth/me").header("Authorization", customer))
                .andExpect(jsonPath("$.email").value("updated@example.com"));
        requestOtp(mobile).andExpect(jsonPath("$.newUser").value(false));
        verifyOtp(mobile, TEST_OTP, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.email").value("updated@example.com"));
    }

    @Test
    void maxOrdersCountsUnitsAcrossCustomersAndDecliningFreesCapacity() throws Exception {
        String cook = register("Cook");
        String url = json(mockMvc.perform(post("/api/food-posts").header("Authorization", cook)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"foodName":"Pie","servingsPerOrder":4,"maxOrders":2,
                                 "orderAcceptUntil":"%s","price":3}
                                """.formatted(Instant.now().plusSeconds(3600))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.maxOrders").value(2))
                .andReturn()).get("url").asText();
        placeGuestOrder(url + "/guest-orders", nextMobile(), 2).andExpect(status().isCreated());
        mockMvc.perform(get(url)).andExpect(jsonPath("$.remainingOrders").value(0));
        placeGuestOrder(url + "/guest-orders", nextMobile(), 1).andExpect(status().isConflict());
        String orderId = json(mockMvc.perform(get("/api/cook/orders").header("Authorization", cook))
                .andReturn()).get(0).get("id").asText();
        changeOrderStatus(orderId, cook, "DECLINED").andExpect(status().isNoContent());
        mockMvc.perform(get(url)).andExpect(jsonPath("$.remainingOrders").value(2));
        placeGuestOrder(url + "/guest-orders", nextMobile(), 1).andExpect(status().isCreated());
        mockMvc.perform(get(url)).andExpect(jsonPath("$.remainingOrders").value(1));
    }

    private ResultActions updateEmail(String token, String email) throws Exception {
        return mockMvc.perform(patch("/api/auth/me").header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("email", email))));
    }

    private static String nextMobile() {
        return Long.toString(NEXT_MOBILE.getAndIncrement());
    }

    @Test
    void searchFindsOpenDishesMatchingAPlainEnglishCraving() throws Exception {
        String cook = register("Cook");
        publishDish(cook, "Dal rice", "Yellow dal with jeera rice", Instant.now().plusSeconds(3600));
        publishDish(cook, "Dal and phulka", "", Instant.now().plusSeconds(1800));
        publishDish(cook, "Penne pasta", "", Instant.now().plusSeconds(3600));
        String hidden = publishDish(cook, "Dal fry", "", Instant.now().plusSeconds(3600)).get("url").asText();
        changePostStatus(hidden, cook, "INACTIVE").andExpect(status().isNoContent());

        mockMvc.perform(get("/api/food-posts/search").param("q", "I want daal chawal"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].post.foodName").value("Dal rice"))
                .andExpect(jsonPath("$[0].matched[0]").value("dal"))
                .andExpect(jsonPath("$[0].matched[1]").value("rice"))
                .andExpect(jsonPath("$[1].post.foodName").value("Dal and phulka"));
        mockMvc.perform(get("/api/food-posts/search").param("q", "idli sambar"))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        mockMvc.perform(get("/api/food-posts/search").param("q", "I want something"))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
    }

    private JsonNode publishDish(String cook, String name, String description, Instant cutoff) throws Exception {
        return json(mockMvc.perform(post("/api/food-posts")
                        .header("Authorization", cook)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("foodName", name, "description", description,
                                "servingsPerOrder", 1, "maxOrders", 4, "orderAcceptUntil", cutoff.toString(), "price", 6))))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private JsonNode publishFood(String cook, Instant cutoff) throws Exception {
        return json(mockMvc.perform(post("/api/food-posts")
                        .header("Authorization", cook)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"foodName":"Soup","description":"Tomato","servingsPerOrder":2,"maxOrders":8,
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
        String mobile = nextMobile();
        requestOtp(mobile).andExpect(status().isOk());
        MvcResult result = verifyOtp(mobile, TEST_OTP, name).andExpect(status().isOk()).andReturn();
        return "Bearer " + json(result).get("token").asText();
    }

    private ResultActions requestOtp(String mobile) throws Exception {
        return mockMvc.perform(post("/api/auth/otp").contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("mobileNumber", mobile))));
    }

    private ResultActions verifyOtp(String mobile, String otp, String displayName) throws Exception {
        Map<String, String> body = new HashMap<>(Map.of("mobileNumber", mobile, "otp", otp));
        if (displayName != null) {
            body.put("displayName", displayName);
        }
        return mockMvc.perform(post("/api/auth/otp/verify").contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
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
    void rejectsInvalidSignInAndFoodPostInput() throws Exception {
        requestOtp("invalid").andExpect(status().isBadRequest());
        verifyOtp(nextMobile(), "ab", "Jamie").andExpect(status().isBadRequest());

        String token = register("Alex");
        mockMvc.perform(post("/api/food-posts")
                        .header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"foodName":"  ","description":"","maxOrders":0}
                                """))
                .andExpect(status().isBadRequest());
    }

    @Test
    void otpIsLockedAfterTooManyWrongAttempts() throws Exception {
        String mobile = nextMobile();
        requestOtp(mobile).andExpect(status().isOk());
        for (int attempt = 0; attempt < 5; attempt++) {
            verifyOtp(mobile, "9999", "Jamie").andExpect(status().isUnauthorized());
        }
        verifyOtp(mobile, TEST_OTP, "Jamie").andExpect(status().isUnauthorized());

        requestOtp(mobile).andExpect(status().isOk());
        verifyOtp(mobile, TEST_OTP, "Jamie").andExpect(status().isOk());
    }

    @Test
    void verifyingAMobileNumberAttachesEarlierGuestOrdersToTheAccount() throws Exception {
        String cook = register("Cook");
        String url = publishFood(cook, Instant.now().plusSeconds(3600)).get("url").asText();
        String mobile = nextMobile();
        placeGuestOrder(url + "/guest-orders", mobile, 1).andExpect(status().isCreated());

        requestOtp(mobile).andExpect(jsonPath("$.newUser").value(true));
        String customer = "Bearer " + json(verifyOtp(mobile, TEST_OTP, "Guest")
                .andExpect(status().isOk()).andReturn()).get("token").asText();

        mockMvc.perform(get("/api/orders/mine").header("Authorization", customer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].orderCount").value(1))
                .andExpect(jsonPath("$[0].cookName").value("Cook"))
                .andExpect(jsonPath("$[0].orderedAt").isNotEmpty())
                .andExpect(jsonPath("$[0].totalPrice").isNumber());
    }
}
