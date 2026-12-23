package com.minhtv.sunrise_hotel.identity;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/accounts")
public class AccountController {
    private final JdbcTemplate jdbc;

    public AccountController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Role(String code, String name) {}
    public record Account(String username, boolean enabled, List<String> roles) {}
    public record Employee(String username, boolean enabled, List<String> roles, String fullName,
            String employeeCode, String department, String jobTitle, Long departmentId, Long jobTitleId, String searchText) {}
    public record EmployeePage(List<Employee> content, boolean hasNext) {}
    public record CreateAccount(@NotBlank @Size(max = 100) String username,
            @NotNull @Size(min = 6, max = 100) String password,
            @NotEmpty Set<@NotBlank String> roles) {}

    @GetMapping("/roles")
    public List<Role> roles() {
        return jdbc.query("select code, name from roles order by code",
            (row, index) -> new Role(row.getString(1), row.getString(2)));
    }

    @GetMapping
    public List<Account> accounts(@RequestParam(defaultValue = "0") @Min(0) int page) {
        return jdbc.query("""
            select u.username, u.enabled, array(select role_code from app_user_roles r
                where r.username=u.username order by role_code) as roles
            from app_users u order by u.username limit 50 offset ?
            """, (row, index) -> new Account(row.getString("username"), row.getBoolean("enabled"),
                List.of((String[]) row.getArray("roles").getArray())), (long) page * 50);
    }

    @GetMapping("/employees")
    public EmployeePage employees(@RequestParam(defaultValue="") @Size(max=200) String query,
            @RequestParam(required=false) @Positive Long departmentId,
            @RequestParam(required=false) @Positive Long jobTitleId,
            @RequestParam(defaultValue="0") @Min(0) int page,
            @RequestParam(defaultValue="false") boolean preload) {
        int pageSize = preload ? 500 : 50;
        var conditions = new StringBuilder(ProfileController.STAFF);
        var arguments = new ArrayList<Object>();
        if (departmentId != null) {
            conditions.append(" and p.department_id=?");
            arguments.add(departmentId);
        }
        if (jobTitleId != null) {
            conditions.append(" and p.job_title_id=?");
            arguments.add(jobTitleId);
        }
        if (!query.isBlank()) {
            var term = query.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
            conditions.append("\n").append("""
                and u.username in (
                    select username from account_profiles where employee_search like employee_search_normalize(?)
                    union
                    select username from app_users where employee_search_normalize(username) like employee_search_normalize(?)
                )
                """);
            arguments.add("%" + term + "%");
            arguments.add("%" + term + "%");
        }
        arguments.add(pageSize + 1);
        arguments.add(preload ? 0L : (long) page * pageSize);
        var records = jdbc.query("""
            with page as (
                select u.username,u.enabled,p.full_name,p.employee_code,p.department_id,p.job_title_id,
                    """ + (preload ? "p.employee_search" : "null::text") + " " + """
                    as search_text
                from app_users u left join account_profiles p on p.username=u.username
                where
            """ + conditions + "\n" + """
                order by coalesce(p.full_name,u.username),u.username limit ? offset ?
            )
            select p.*,d.name as department,j.name as job_title,
                array(select role_code from app_user_roles r where r.username=p.username order by role_code) as roles
            from page p left join employee_departments d on d.id=p.department_id
                left join employee_job_titles j on j.id=p.job_title_id
            order by coalesce(p.full_name,p.username),p.username
            """, (row, index) -> new Employee(row.getString("username"), row.getBoolean("enabled"),
                List.of((String[])row.getArray("roles").getArray()), row.getString("full_name"),
                row.getString("employee_code"), row.getString("department"), row.getString("job_title"),
                row.getObject("department_id", Long.class), row.getObject("job_title_id", Long.class), row.getString("search_text")),
            arguments.toArray());
        boolean hasNext = records.size() > pageSize;
        return new EmployeePage(hasNext ? records.subList(0, preload ? 0 : pageSize) : records, hasNext);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public void create(@Valid @RequestBody CreateAccount input) {
        var allowed = jdbc.queryForList("select code from roles", String.class);
        if (!allowed.containsAll(input.roles())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vai trò không hợp lệ");
        }
        int inserted = jdbc.update("insert into app_users(username,password_hash) values (?,?) on conflict (username) do nothing",
            input.username().trim(), PasswordEncoderFactories.createDelegatingPasswordEncoder().encode(input.password()));
        if (inserted == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Tên đăng nhập đã được sử dụng.");
        }
        for (String role : input.roles()) {
            jdbc.update("insert into app_user_roles(username, role_code) values (?, ?)",
                input.username().trim(), role);
        }
    }
    public record UpdateAccount(@Size(min = 6, max = 100) String password,
            @NotEmpty Set<@NotBlank String> roles, boolean enabled) {}

    @PutMapping("/{username}")
    @Transactional
    public void update(@PathVariable String username, @Valid @RequestBody UpdateAccount input,
            java.security.Principal actor) {
        lockAccounts();
        requireAccount(username);
        if (username.equals(actor.getName()) && (!input.enabled() || !input.roles().contains("OWNER"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Bạn cần giữ quyền chủ khách sạn cho tài khoản đang đăng nhập");
        }
        if (!jdbc.queryForList("select code from roles", String.class).containsAll(input.roles())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vai trò không hợp lệ");
        }
        protectOwner(username, input.enabled() && input.roles().contains("OWNER"));
        jdbc.update("update app_users set enabled = ? where username = ?", input.enabled(), username);
        if (input.password() != null) {
            jdbc.update("update app_users set password_hash = ? where username = ?",
                PasswordEncoderFactories.createDelegatingPasswordEncoder().encode(input.password()), username);
        }
        jdbc.update("delete from app_user_roles where username = ?", username);
        for (String role : input.roles()) {
            jdbc.update("insert into app_user_roles(username, role_code) values (?, ?)", username, role);
        }
    }

    @DeleteMapping("/{username}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@PathVariable String username, java.security.Principal actor) {
        lockAccounts();
        requireAccount(username);
        if (username.equals(actor.getName())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Không thể xóa tài khoản đang đăng nhập");
        }
        protectOwner(username, false);
        jdbc.update("delete from app_user_roles where username = ?", username);
        jdbc.update("delete from app_users where username = ?", username);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail error(ResponseStatusException exception) { return exception.getBody(); }

    private void lockAccounts() {
        jdbc.execute("lock table app_users in share row exclusive mode");
    }

    private void requireAccount(String username) {
        if (jdbc.queryForObject("select count(*) from app_users where username = ?", Long.class, username) == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tài khoản");
        }
    }

    private void protectOwner(String username, boolean remainsOwner) {
        if (remainsOwner) return;
        var owners = jdbc.queryForList("""
            select u.username from app_users u join app_user_roles r on r.username = u.username
            where u.enabled and r.role_code = 'OWNER'
            """, String.class);
        if (owners.contains(username) && owners.size() == 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cần giữ ít nhất một chủ khách sạn đang hoạt động");
        }
    }

}
