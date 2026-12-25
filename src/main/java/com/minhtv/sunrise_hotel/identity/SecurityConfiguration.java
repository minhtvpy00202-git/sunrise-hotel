package com.minhtv.sunrise_hotel.identity;

import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpMethod;
import org.springframework.boot.web.server.autoconfigure.ServerProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.provisioning.JdbcUserDetailsManager;
import javax.sql.DataSource;

@Configuration
public class SecurityConfiguration {
    static final String SESSION_DEADLINE = "sunrise.sessionDeadline";
    private static final String SESSION_REASON = "X-Sunrise-Session-Reason";

    @Bean
    UserDetailsService users(DataSource dataSource) {
        var manager = new JdbcUserDetailsManager(dataSource);
        manager.setUsersByUsernameQuery("select username, password_hash, enabled from app_users where username = ?");
        manager.setAuthoritiesByUsernameQuery("select username, 'ROLE_' || role_code from app_user_roles where username = ?");
        return manager;
    }

    @Bean
    SecurityFilterChain security(HttpSecurity http, org.springframework.jdbc.core.JdbcTemplate jdbc,
            ServerProperties server) throws Exception {
        long sessionDuration = server.getServlet().getSession().getTimeout().toMillis();
        return http.addFilterBefore(new org.springframework.web.filter.OncePerRequestFilter() {
            @Override
            protected void doFilterInternal(jakarta.servlet.http.HttpServletRequest request,
                    jakarta.servlet.http.HttpServletResponse response, jakarta.servlet.FilterChain chain)
                    throws jakarta.servlet.ServletException, java.io.IOException {
                var context = org.springframework.security.core.context.SecurityContextHolder.getContext();
                var authentication = context.getAuthentication();
                if (authentication != null && authentication.isAuthenticated()
                        && !(authentication instanceof org.springframework.security.authentication.AnonymousAuthenticationToken)) {
                    var session = request.getSession(false);
                    if (session != null && session.getAttribute(SESSION_DEADLINE) instanceof Long deadline
                            && System.currentTimeMillis() >= deadline) {
                        context.setAuthentication(null);
                        session.invalidate();
                        response.setHeader(SESSION_REASON, "expired");
                        chain.doFilter(request, response);
                        return;
                    }
                    var roles = jdbc.queryForList("""
                        select r.role_code from app_users u left join app_user_roles r on r.username=u.username
                        where u.username=? and u.enabled
                        """, String.class, authentication.getName());
                    if (roles.isEmpty()) {
                        context.setAuthentication(null);
                        if (session != null) session.invalidate();
                        response.setHeader(SESSION_REASON, "account-unavailable");
                    } else {
                        var authorities = roles.stream().filter(java.util.Objects::nonNull).map(role ->
                            new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_" + role)).toList();
                        context.setAuthentication(new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                            authentication.getPrincipal(), authentication.getCredentials(), authorities));
                    }
                }
                chain.doFilter(request, response);
            }
        }, org.springframework.security.web.access.intercept.AuthorizationFilter.class).authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/v1/session/csrf", "/actuator/health", "/api/v1/public/bookings/**", "/api/v1/public/room-photos/**").permitAll()
                .requestMatchers("/api/v1/revenue", "/api/v1/revenue/**").hasAnyRole("RECEPTIONIST", "OWNER")
                .requestMatchers("/api/v1/warehouse/**").hasAnyRole("WAREHOUSE_KEEPER", "OWNER")
                .requestMatchers("/api/v1/customer/bookings", "/api/v1/customer/bookings/**").hasRole("CUSTOMER")
                .requestMatchers("/api/v1/customers").hasAnyRole("RECEPTIONIST", "MANAGER", "OWNER")
                .requestMatchers(HttpMethod.GET, "/api/v1/reception/board")
                    .hasAnyRole("HOUSEKEEPING", "RECEPTIONIST", "MANAGER", "OWNER")
                .requestMatchers(HttpMethod.PUT, "/api/v1/reception/rooms/{id}/status")
                    .hasAnyRole("HOUSEKEEPING", "RECEPTIONIST", "MANAGER", "OWNER")
                .requestMatchers("/api/v1/reception/room-stock").hasAnyRole("RECEPTIONIST", "OWNER")
                .requestMatchers("/api/v1/reception/**").hasAnyRole("RECEPTIONIST", "MANAGER", "OWNER")
                .requestMatchers("/api/v1/owner/booking-settings", "/api/v1/owner/room-photos/**", "/api/v1/owner/employees/**", "/api/v1/owner/employee-catalogs", "/api/v1/owner/employee-catalogs/**").hasRole("OWNER")
                .requestMatchers("/api/v1/accounts", "/api/v1/accounts/**").hasRole("OWNER")
                .requestMatchers("/api/v1/room-types", "/api/v1/room-types/**", "/api/v1/floors", "/api/v1/floors/**",
                    "/api/v1/rooms", "/api/v1/rooms/**").hasAnyRole("MANAGER", "OWNER")
                .anyRequest().authenticated())
            .formLogin(form -> form.loginProcessingUrl("/api/v1/session/login")
                .successHandler((request, response, authentication) -> {
                    var session = request.getSession();
                    session.setAttribute(SESSION_DEADLINE,
                        System.currentTimeMillis() + sessionDuration);
                    response.setStatus(204);
                })
                .failureHandler((request, response, exception) -> response.sendError(401)))
            .logout(logout -> logout.logoutUrl("/api/v1/session/logout")
                .logoutSuccessHandler((request, response, authentication) -> response.setStatus(204)))
            .exceptionHandling(errors -> errors.authenticationEntryPoint((request, response, exception) -> response.sendError(401)))
            .build();
    }
}
