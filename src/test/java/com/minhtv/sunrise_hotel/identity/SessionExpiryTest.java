package com.minhtv.sunrise_hotel.identity;

import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@Transactional
class SessionExpiryTest {
    @Autowired WebApplicationContext context;
    @Autowired JdbcTemplate jdbc;

    @Test
    void loginSetsAnAbsoluteDeadlineAndExpiredSessionsAreRejected() throws Exception {
        String username = "test-session-deadline";
        String password = "test-only-password";
        jdbc.update("insert into app_users(username,password_hash) values (?,?)",
            username, PasswordEncoderFactories.createDelegatingPasswordEncoder().encode(password));
        jdbc.update("insert into app_user_roles values (?, 'OWNER')", username);
        var mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        long before = System.currentTimeMillis();
        var login = mvc.perform(post("/api/v1/session/login").with(csrf())
                .param("username", username).param("password", password))
            .andExpect(status().isNoContent()).andReturn();
        var session = (MockHttpSession) login.getRequest().getSession(false);
        long deadline = (Long) session.getAttribute(SecurityConfiguration.SESSION_DEADLINE);
        long twelveHours = Duration.ofHours(12).toMillis();
        assertThat(deadline).isBetween(before + twelveHours, System.currentTimeMillis() + twelveHours);

        mvc.perform(get("/api/v1/session").session(session)).andExpect(status().isOk());
        assertThat(session.getAttribute(SecurityConfiguration.SESSION_DEADLINE)).isEqualTo(deadline);
        session.setAttribute(SecurityConfiguration.SESSION_DEADLINE, System.currentTimeMillis() - 1);
        mvc.perform(get("/api/v1/warehouse/items").session(session))
            .andExpect(status().isUnauthorized())
            .andExpect(header().string("X-Sunrise-Session-Reason", "expired"));
        assertThat(session.isInvalid()).isTrue();
        mvc.perform(get("/api/v1/session")).andExpect(status().isUnauthorized());
    }
}
