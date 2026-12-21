package com.minhtv.sunrise_hotel.room;

import java.math.BigDecimal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/room-types")
public class RoomTypeController {
    private final RoomTypeRepository repository;
    private final CatalogCodes codes;
    private final RoomRateController rates;

    public RoomTypeController(RoomTypeRepository repository, CatalogCodes codes, RoomRateController rates) {
        this.repository = repository;
        this.codes = codes;
        this.rates = rates;
    }

    public record RoomTypeInput(@NotBlank @Size(max = 200) String name,
            @Size(max = 4000) String description,
            @DecimalMin("0.01") @DecimalMax("999999.99") @Digits(integer = 6, fraction = 2) BigDecimal area,
            @Size(max = 1000) String beds, @Size(max = 4000) String amenities,
            Boolean active, Long version, @Valid RoomRateController.Rate rate) {}

    @GetMapping
    public Page<RoomType> list(Pageable pageable) {
        return repository.findAll(pageable);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public RoomType create(@Valid @RequestBody RoomTypeInput input) {
        var type = new RoomType();
        // Existing custom codes are preserved. Skip any collision with an older code.
        do { type.code = codes.roomType(); } while (repository.existsByCode(type.code));
        apply(type, input);
        repository.saveAndFlush(type);
        if (input.rate() != null) rates.save(type.id, input.rate());
        return type;
    }

    @PutMapping("/{id}")
    @Transactional
    public RoomType update(@PathVariable Long id, @Valid @RequestBody RoomTypeInput input) {
        var type = repository.findById(id).orElseThrow(() ->
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy loại phòng"));
        if (input.version() == null || !type.version.equals(input.version())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Dữ liệu đã thay đổi. Hãy tải lại danh sách.");
        }
        apply(type, input);
        repository.saveAndFlush(type);
        if (input.rate() != null) rates.save(type.id, input.rate());
        return type;
    }

    private void apply(RoomType type, RoomTypeInput input) {
        type.name = input.name().trim();
        type.description = input.description();
        type.area = input.area();
        type.beds = input.beds();
        type.amenities = input.amenities();
        if (input.active() != null) type.active = input.active();
    }
}
