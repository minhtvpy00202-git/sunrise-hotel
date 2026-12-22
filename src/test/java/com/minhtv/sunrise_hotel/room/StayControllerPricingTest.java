package com.minhtv.sunrise_hotel.room;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class StayControllerPricingTest {
    private static final LocalTime NIGHT_IN = LocalTime.of(18, 0);
    private static final LocalTime NIGHT_OUT = LocalTime.of(8, 0);

    @Test
    void room101IsChargedOneNightAtTheSnapshottedRate() {
        var charge = charge("2026-12-21T19:08:46+07:00", "2026-12-22T06:11:28+07:00", NIGHT_IN, NIGHT_OUT);
        assertThat(charge.mode()).isEqualTo("NIGHT");
        assertThat(charge.total()).isEqualByComparingTo("200000");
    }

    @Test
    void configuredWindowIncludesItsBoundariesAndAfterMidnightArrivals() {
        assertThat(charge("2026-12-21T18:00:00+07:00", "2026-12-22T08:00:00+07:00", NIGHT_IN, NIGHT_OUT).mode())
            .isEqualTo("NIGHT");
        assertThat(charge("2026-12-22T01:00:00+07:00", "2026-12-22T07:00:00+07:00", NIGHT_IN, NIGHT_OUT).mode())
            .isEqualTo("NIGHT");
    }

    @Test
    void walkInOutsideTheNightWindowOrWithoutConfigurationKeepsHourlyPricing() {
        var daytime = charge("2026-12-22T09:00:00+07:00", "2026-12-22T11:00:00+07:00", NIGHT_IN, NIGHT_OUT);
        assertThat(daytime.mode()).isEqualTo("HOUR");
        assertThat(daytime.total()).isEqualByComparingTo("90000");
        assertThat(charge("2026-12-21T19:08:46+07:00", "2026-12-22T06:11:28+07:00", null, null).total())
            .isEqualByComparingTo("270000");
    }

    @ParameterizedTest
    @CsvSource({
        "14:00:00, HOUR, 150000",
        "14:00:01, HOUR, 200000",
        "16:59:59, HOUR, 200000",
        "17:00:00, DAY, 300000",
        "17:00:01, DAY, 300000"
    })
    void sameDayOutsideNightWindowUsesActualDurationBeforeRounding(String checkout, String mode, String total) {
        var charge = charge("2026-12-22T09:00:00+07:00", "2026-12-22T" + checkout + "+07:00", NIGHT_IN, NIGHT_OUT);
        assertThat(charge.mode()).isEqualTo(mode);
        assertThat(charge.total()).isEqualByComparingTo(total);
    }

    private RentalPricing.Price charge(String start, String end, LocalTime nightIn, LocalTime nightOut) {
        Instant checkedIn = OffsetDateTime.parse(start).toInstant();
        Instant checkedOut = OffsetDateTime.parse(end).toInstant();
        return RentalPricing.price(java.util.Map.of(
            "day_price", BigDecimal.valueOf(300_000), "night_price", BigDecimal.valueOf(200_000), "first_hour", BigDecimal.valueOf(70_000),
            "next_hour", BigDecimal.valueOf(20_000)), checkedIn, checkedOut, null, null, nightIn, nightOut);
    }
}
