package com.minhtv.sunrise_hotel.identity;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@Transactional
class ProfileAccessTest {
    @Autowired WebApplicationContext context;
    @Autowired JdbcTemplate jdbc;

    @Test
    void separatesPrivateProfilesFromOwnerManagedEmploymentAndUpdatesGreeting() throws Exception {
        addAccount("test-profile-owner", "OWNER");
        addAccount("test-profile-staff", "RECEPTIONIST");
        addAccount("test-profile-guest", "CUSTOMER");

        var mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        var owner = user("test-profile-owner").roles("OWNER");
        var staff = user("test-profile-staff").roles("RECEPTIONIST");
        var guest = user("test-profile-guest").roles("CUSTOMER");
        var profile = "/api/v1/profile";
        var employee = "/api/v1/owner/employees/test-profile-staff";
        mvc.perform(get(profile)).andExpect(status().isUnauthorized());
        mvc.perform(get(profile).with(staff)).andExpect(status().isOk())
            .andExpect(jsonPath("$.username").value("test-profile-staff"));
        mvc.perform(get(employee).with(guest)).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/accounts/employees").with(staff)).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/owner/employees/test-profile-guest").with(owner)).andExpect(status().isNotFound());

        long department = jdbc.queryForObject("insert into employee_departments(name) values ('Bộ phận kiểm thử') returning id", Long.class);
        long jobTitle = jdbc.queryForObject("insert into employee_job_titles(name) values ('Chức vụ kiểm thử') returning id", Long.class);
        var code = jdbc.queryForObject("select employee_code from account_profiles where username='test-profile-staff'", String.class);
        org.assertj.core.api.Assertions.assertThat(code).matches("NV-[0-9]{6,}");
        var work = patch("""
            {"personal":{"fullName":"Nhân viên thử"},
             "employment":{"departmentId":%d,"jobTitleId":%d,"hiredOn":"2020-01-01"}}
            """.formatted(department, jobTitle));
        mvc.perform(multipart(HttpMethod.PUT, profile).file(work).with(staff).with(csrf()))
            .andExpect(status().isBadRequest());
        mvc.perform(multipart(HttpMethod.PUT, employee).file(work).with(owner).with(csrf()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.employment.employeeCode").value(code));
        mvc.perform(get("/api/v1/accounts/employees").param("query", code).with(owner))
            .andExpect(status().isOk()).andExpect(jsonPath("$.content.length()").value(1))
            .andExpect(jsonPath("$.content[0].username").value("test-profile-staff"));

        var bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", bytes);
        var picture = new MockMultipartFile("avatar", "picture.png", "image/png", bytes.toByteArray());
        var personal = patch("""
            {"personal":{"fullName":"Nguyễn Văn An","phone":"0900000000","email":"an@example.com",
                "gender":"MALE","birthDate":"1995-02-03","address":"Đà Nẵng","education":"12/12"}}
            """);
        mvc.perform(multipart(HttpMethod.PUT, profile).file(personal).file(picture).with(staff).with(csrf()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.employment.employeeCode").value(code))
            .andExpect(jsonPath("$.personal.education").value("12/12"));
        for (var term : new String[] {"nguyen van an", "0900000000", "an@example.com", "da nang"}) {
            mvc.perform(get("/api/v1/accounts/employees").param("query", term)
                    .param("departmentId", String.valueOf(department)).param("jobTitleId", String.valueOf(jobTitle)).with(owner))
                .andExpect(status().isOk()).andExpect(jsonPath("$.content.length()").value(1));
        }
        mvc.perform(get("/api/v1/accounts/employees").param("jobTitleId", String.valueOf(jobTitle + 1)).with(owner))
            .andExpect(status().isOk()).andExpect(jsonPath("$.content.length()").value(0));
        mvc.perform(get("/api/v1/accounts/employees").param("preload", "true").with(staff))
            .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/accounts/employees").param("preload", "true").with(owner))
            .andExpect(status().isOk()).andExpect(jsonPath("$.hasNext").value(false))
            .andExpect(jsonPath("$.content[?(@.username == 'test-profile-staff')].departmentId").value(org.hamcrest.Matchers.contains((int) department)))
            .andExpect(jsonPath("$.content[?(@.username == 'test-profile-staff')].searchText")
                .value(org.hamcrest.Matchers.contains(org.hamcrest.Matchers.containsString("da nang"))));
        var catalog = "/api/v1/owner/employee-catalogs";
        mvc.perform(get(catalog).with(staff)).andExpect(status().isForbidden());
        mvc.perform(post(catalog + "/departments").with(owner).with(csrf()).contentType("application/json")
                .content("{\"name\":\"Kho\"}")).andExpect(status().isCreated());
        mvc.perform(put(catalog + "/departments/" + department).with(owner).with(csrf()).contentType("application/json")
                .content("{\"name\":\"Tiền sảnh\"}")).andExpect(status().isOk());
        mvc.perform(get(employee).with(owner)).andExpect(status().isOk())
            .andExpect(jsonPath("$.employment.department").value("Tiền sảnh"));
        mvc.perform(get("/api/v1/session").with(staff)).andExpect(status().isOk())
            .andExpect(jsonPath("$.displayName").value("Nguyễn Văn An"))
            .andExpect(jsonPath("$.avatarVersion").isNotEmpty());
        mvc.perform(get(profile + "/avatar").with(staff)).andExpect(status().isOk())
            .andExpect(content().contentType("image/jpeg"));
        mvc.perform(get(employee + "/avatar").with(owner)).andExpect(status().isOk());
        mvc.perform(get(employee + "/avatar").with(guest)).andExpect(status().isForbidden());
        mvc.perform(get(profile + "/avatar").with(guest)).andExpect(status().isNotFound());

        var guestProfile = patch("{\"personal\":{\"fullName\":\"Khách thử\"}}");
        mvc.perform(multipart(HttpMethod.PUT, profile).file(guestProfile).with(guest).with(csrf()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.personal.fullName").value("Khách thử"));
        mvc.perform(multipart(HttpMethod.PUT, profile).file(patch("""
            {"personal":{"fullName":"Nguyễn Văn An"},"removeAvatar":true}
            """)).with(staff).with(csrf())).andExpect(status().isOk());
        mvc.perform(get(profile + "/avatar").with(staff)).andExpect(status().isNotFound());
    }

    private void addAccount(String username, String role) {
        jdbc.update("insert into app_users(username,password_hash) values (?, 'unused')", username);
        jdbc.update("insert into app_user_roles values (?,?)", username, role);
    }

    private MockMultipartFile patch(String body) {
        return new MockMultipartFile("profile", "profile.json", "application/json",
            body.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }
}
