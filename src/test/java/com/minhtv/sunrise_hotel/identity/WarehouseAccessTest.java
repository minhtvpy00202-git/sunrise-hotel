package com.minhtv.sunrise_hotel.identity;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@Transactional
class WarehouseAccessTest {
    @Autowired WebApplicationContext context;
    @Autowired JdbcTemplate jdbc;

    @Test
    void warehouseKeeperCannotReadReceptionBoardOrRoomCatalog() throws Exception {
        jdbc.update("insert into app_users(username,password_hash) values ('test-warehouse','unused')");
        jdbc.update("insert into app_user_roles values ('test-warehouse','WAREHOUSE_KEEPER')");
        var mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        for (var path : new String[] { "reception/board", "reception/rooms", "rooms", "room-types", "floors" }) {
            mvc.perform(get("/api/v1/" + path).with(user("test-warehouse").roles("WAREHOUSE_KEEPER")))
                .andExpect(status().isForbidden());
        }
    }
    @Test
    void warehouseEndpointsAreLimitedToOwnerAndWarehouseKeeper() throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        for (var role : new String[] { "OWNER", "WAREHOUSE_KEEPER", "MANAGER", "RECEPTIONIST", "HOUSEKEEPING", "CUSTOMER" }) {
            var username = "warehouse-access-" + role.toLowerCase(java.util.Locale.ROOT);
            jdbc.update("insert into app_users(username,password_hash) values (?, 'unused')", username);
            jdbc.update("insert into app_user_roles values (?,?)", username, role);
            int expected = role.equals("OWNER") || role.equals("WAREHOUSE_KEEPER") ? 200 : 403;
            for (var path : new String[] { "items", "references", "documents", "inventory" }) {
                mvc.perform(get("/api/v1/warehouse/" + path).with(user(username).roles(role)))
                    .andExpect(status().is(expected));
            }
        }
    }
}
