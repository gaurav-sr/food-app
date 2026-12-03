package com.foodshare.foodshare;

import com.foodshare.foodshare.config.DatabaseReset;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;

@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class FoodShareApplication {

    public static void main(String[] args) {
        SpringApplication application = new SpringApplication(FoodShareApplication.class);
        application.addListeners(new DatabaseReset());
        application.run(args);
    }
}
