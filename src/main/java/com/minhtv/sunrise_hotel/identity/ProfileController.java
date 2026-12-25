package com.minhtv.sunrise_hotel.identity;

import com.minhtv.sunrise_hotel.media.ImageUpload;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
public class ProfileController {
    static final String STAFF = """
        exists (select 1 from app_user_roles role
            where role.username=u.username and role.role_code<>'CUSTOMER')
        """;
    private static final ZoneId HOTEL_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final JdbcTemplate jdbc;

    public ProfileController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Personal(
        @Size(max=200) String fullName, @jakarta.validation.constraints.Pattern(regexp="(?:0[0-9]{0,10})?", message="Số điện thoại phải bắt đầu bằng 0 và tối đa 11 chữ số.") String phone, @Email @Size(max=254) String email,
        @Pattern(regexp="FEMALE|MALE|OTHER|UNDISCLOSED") String gender, @Size(max=500) String address,
        LocalDate birthDate, @Size(max=120) String education) {}
    public record Employment(String employeeCode, Long departmentId, String department,
        Long jobTitleId, String jobTitle, LocalDate hiredOn) {}
    public record EmploymentUpdate(@Positive Long departmentId,
        @Positive Long jobTitleId, LocalDate hiredOn) {}
    public record Profile(String username, Personal personal, UUID avatarVersion, Employment employment) {}
    public record ProfileUpdate(@NotNull @Valid Personal personal, @Valid EmploymentUpdate employment, Boolean removeAvatar) {}

    @GetMapping("/profile")
    public Profile own(Principal actor) { return profile(actor.getName(), false); }

    @PutMapping(path="/profile", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional
    public Profile saveOwn(Principal actor, @Valid @RequestPart ProfileUpdate profile,
            @RequestPart(required=false) MultipartFile avatar) {
        if (profile.employment() != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thông tin công việc do chủ khách sạn quản lý.");
        }
        return save(actor.getName(), profile, avatar, false);
    }

    @GetMapping("/profile/avatar")
    public ResponseEntity<byte[]> ownAvatar(Principal actor) { return avatar(actor.getName(), false); }

    @GetMapping("/owner/employees/{username}")
    public Profile employee(@PathVariable String username) { return profile(username, true); }

    @PutMapping(path="/owner/employees/{username}", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional
    public Profile saveEmployee(@PathVariable String username, @Valid @RequestPart ProfileUpdate profile,
            @RequestPart(required=false) MultipartFile avatar) {
        return save(username, profile, avatar, true);
    }

    @GetMapping("/owner/employees/{username}/avatar")
    public ResponseEntity<byte[]> employeeAvatar(@PathVariable String username) { return avatar(username, true); }

    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail error(ResponseStatusException exception) { return exception.getBody(); }

    private Profile profile(String username, boolean staffOnly) {
        return jdbc.query("""
            select u.username,p.full_name,p.phone,p.email,p.gender,p.address,p.birth_date,p.education,p.avatar_version,
                p.employee_code,p.department_id,d.name as department,p.job_title_id,j.name as job_title,p.hired_on,
            """ + STAFF + """
                as staff from app_users u left join account_profiles p on p.username=u.username
                left join employee_departments d on d.id=p.department_id
                left join employee_job_titles j on j.id=p.job_title_id
                where u.username=?
            """ + (staffOnly ? " and " + STAFF : ""), (row, index) -> new Profile(row.getString("username"),
                new Personal(row.getString("full_name"), row.getString("phone"), row.getString("email"),
                    row.getString("gender"), row.getString("address"), row.getObject("birth_date", LocalDate.class),
                    row.getString("education")), row.getObject("avatar_version", UUID.class),
                row.getBoolean("staff") ? new Employment(row.getString("employee_code"),
                    row.getObject("department_id", Long.class), row.getString("department"),
                    row.getObject("job_title_id", Long.class), row.getString("job_title"), row.getObject("hired_on", LocalDate.class)) : null), username)
            .stream().findFirst().orElseThrow(this::notFound);
    }

    private Profile save(String username, ProfileUpdate input, MultipartFile avatar, boolean staffOnly) {
        var personal = input.personal();
        if (personal.birthDate() != null && personal.birthDate().isAfter(LocalDate.now(HOTEL_ZONE))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ngày sinh không thể ở tương lai.");
        }
        boolean removeAvatar = Boolean.TRUE.equals(input.removeAvatar());
        if (avatar != null && removeAvatar) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chọn thay ảnh hoặc xóa ảnh đại diện.");
        }
        var content = avatar == null ? null : ImageUpload.normalize(avatar, 512);
        boolean updateAvatar = content != null || removeAvatar;
        if (jdbc.queryForList("select username from app_users where username=? for update", String.class, username).isEmpty()) {
            throw notFound();
        }
        if (staffOnly && !Boolean.TRUE.equals(jdbc.queryForObject(
                "select " + STAFF + " from app_users u where u.username=?", Boolean.class, username))) {
            throw notFound();
        }
        jdbc.update("""
            insert into account_profiles as p(username,full_name,phone,email,gender,address,birth_date,education,avatar,avatar_version)
            values (?,?,?,?,?,?,?,?,?,?)
            on conflict (username) do update set full_name=excluded.full_name,phone=excluded.phone,email=excluded.email,
                gender=excluded.gender,address=excluded.address,birth_date=excluded.birth_date,education=excluded.education,
                avatar=case when ? then excluded.avatar else p.avatar end,
                avatar_version=case when ? then excluded.avatar_version else p.avatar_version end
            """, username, clean(personal.fullName()), clean(personal.phone()), clean(personal.email()), personal.gender(),
            clean(personal.address()), personal.birthDate(), clean(personal.education()), content,
            content == null ? null : UUID.randomUUID(), updateAvatar, updateAvatar);
        var work = input.employment();
        if (staffOnly && work != null) {
            try {
                jdbc.update("update account_profiles set department_id=?,job_title_id=?,hired_on=? where username=?",
                    work.departmentId(), work.jobTitleId(), work.hiredOn(), username);
            } catch (DataIntegrityViolationException invalidCatalog) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Bộ phận hoặc chức vụ đã thay đổi. Hãy mở lại hồ sơ.");
            }
        }
        return profile(username, staffOnly);
    }

    private ResponseEntity<byte[]> avatar(String username, boolean staffOnly) {
        var images = jdbc.query("""
            select p.avatar from account_profiles p join app_users u on u.username=p.username
                where p.username=? and p.avatar is not null
            """ + (staffOnly ? " and " + STAFF : ""), (row, index) -> row.getBytes(1), username);
        if (images.isEmpty()) throw notFound();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_JPEG).body(images.getFirst());
    }

    private String clean(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy hồ sơ hoặc ảnh đại diện.");
    }
}
