package com.minhtv.sunrise_hotel.identity;

import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.transaction.support.TransactionTemplate;

@Configuration
public class OwnerBootstrap {
    @Bean
    ApplicationRunner bootstrapOwner(Environment environment, JdbcTemplate jdbc, TransactionTemplate transaction) {
        return args -> {
            String username = environment.getProperty("SUNRISE_OWNER_USERNAME");
            String password = environment.getProperty("SUNRISE_OWNER_PASSWORD");
            if (username == null || password == null) return;
            if (username.isBlank() || password.codePointCount(0, password.length()) < 6) {
                throw new IllegalArgumentException("Owner username must be nonblank and password must contain at least 6 characters");
            }
            transaction.executeWithoutResult(status -> {
                int created = jdbc.update("insert into app_users(username, password_hash) values (?, ?) on conflict do nothing",
                    username, PasswordEncoderFactories.createDelegatingPasswordEncoder().encode(password));
                if (created == 1) {
                    jdbc.update("insert into app_user_roles(username, role_code) values (?, 'OWNER')", username);
                }
            });
        };
    }
}
