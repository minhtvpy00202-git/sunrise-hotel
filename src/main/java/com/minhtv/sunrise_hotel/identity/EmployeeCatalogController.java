package com.minhtv.sunrise_hotel.identity;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/owner/employee-catalogs")
public class EmployeeCatalogController {
    private final JdbcTemplate jdbc;

    public EmployeeCatalogController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Item(long id, String name) {}
    public record Catalogs(List<Item> departments, List<Item> jobTitles) {}
    public record Name(@NotBlank @Size(max=100) String name) {}

    @GetMapping
    public Catalogs catalogs() {
        return new Catalogs(items("employee_departments"), items("employee_job_titles"));
    }

    @PostMapping("/{catalog}")
    @ResponseStatus(HttpStatus.CREATED)
    public Item add(@PathVariable String catalog, @Valid @RequestBody Name input) {
        var name = input.name().strip();
        var id = jdbc.queryForObject("insert into " + table(catalog) + "(name) values (?) returning id", Long.class, name);
        return new Item(id, name);
    }

    @PutMapping("/{catalog}/{id}")
    public Item rename(@PathVariable String catalog, @PathVariable long id, @Valid @RequestBody Name input) {
        var name = input.name().strip();
        if (jdbc.update("update " + table(catalog) + " set name=? where id=?", name, id) == 0) throw missing();
        return new Item(id, name);
    }

    @DeleteMapping("/{catalog}/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String catalog, @PathVariable long id) {
        try {
            if (jdbc.update("delete from " + table(catalog) + " where id=?", id) == 0) throw missing();
        } catch (DataIntegrityViolationException inUse) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Mục đang được dùng trong hồ sơ nhân viên.");
        }
    }

    @ExceptionHandler(DuplicateKeyException.class)
    public ProblemDetail duplicate() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "Tên này đã có trong danh mục.");
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail error(ResponseStatusException exception) { return exception.getBody(); }

    private List<Item> items(String table) {
        return jdbc.query("select id,name from " + table + " order by lower(name),id",
            (row, index) -> new Item(row.getLong(1), row.getString(2)));
    }

    private String table(String catalog) {
        return switch (catalog) {
            case "departments" -> "employee_departments";
            case "job-titles" -> "employee_job_titles";
            default -> throw missing();
        };
    }

    private ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy mục trong danh mục.");
    }
}
