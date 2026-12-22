package com.minhtv.sunrise_hotel.room;

import java.math.BigDecimal;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;

final class RentalPricing {
    private static final ZoneId HOTEL_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    record PricePart(String label, LocalDate date, BigDecimal unitPrice, long quantity) {}
    record Price(String mode, List<PricePart> parts, BigDecimal total, BigDecimal depositBase) {}

    private RentalPricing() {}

    static Price price(Map<String,Object> rate, Instant from, Instant to,
            LocalTime dayIn, LocalTime dayOut, LocalTime nightIn, LocalTime nightOut) {
        var start = from.atZone(HOTEL_ZONE).toLocalDateTime();
        var end = to.atZone(HOTEL_ZONE).toLocalDateTime();
        var date = start.toLocalDate();
        var nightDate = NightWindow.containingDate(start, end, nightIn, nightOut);
        var nightPrice = (BigDecimal) rate.get("night_price");
        if (nightDate != null && nightPrice != null) {
            return new Price("NIGHT", List.of(new PricePart("Tiền đêm", nightDate, nightPrice, 1)), nightPrice, nightPrice);
        }

        var duration = Duration.between(from, to);
        var firstHour = (BigDecimal) rate.get("first_hour");
        var dayPrice = (BigDecimal) rate.get("day_price");
        boolean sameDay = date.equals(end.toLocalDate());
        if (sameDay && duration.compareTo(Duration.ofHours(8)) >= 0) {
            return new Price("DAY", List.of(new PricePart("Tiền ngày", date, dayPrice, 1)), dayPrice, nightPrice);
        }
        if (sameDay && duration.compareTo(Duration.ofHours(5)) > 0) {
            return new Price("HOUR", List.of(new PricePart("Thuê giờ trọn gói", date, nightPrice, 1)), nightPrice, firstHour);
        }
        if (sameDay || dayIn == null || dayOut == null) {
            var hourly = new ArrayList<PricePart>();
            addHourly(hourly, rate, "Giờ thuê", "first_hour", "next_hour", date, duration, true);
            return new Price("HOUR", hourly, total(hourly), firstHour);
        }

        var parts = new ArrayList<PricePart>();
        long days = Math.max(1, ChronoUnit.DAYS.between(date, end.toLocalDate()));
        for (long day = 0; day < days; day++) {
            parts.add(new PricePart("Tiền ngày", date.plusDays(day), dayPrice, 1));
        }
        addHourly(parts, rate, "Nhận sớm", "early_first", "early_next", date,
            Duration.between(start, date.atTime(dayIn)), false);
        addHourly(parts, rate, "Trả muộn", "late_first", "late_next", end.toLocalDate(),
            Duration.between(date.plusDays(days).atTime(dayOut), end), false);
        return new Price("DAY", parts, total(parts), nightPrice);
    }

    private static BigDecimal total(List<PricePart> parts) {
        return parts.stream().map(part -> part.unitPrice().multiply(BigDecimal.valueOf(part.quantity())))
            .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private static void addHourly(List<PricePart> parts, Map<String,Object> rate, String label, String first, String next,
            LocalDate date, Duration duration, boolean atLeastOne) {
        long units = Math.max(atLeastOne ? 1 : 0, (duration.getSeconds() + 1800) / 3600);
        if (units == 0) return;
        parts.add(new PricePart(label + " · giờ đầu", date, (BigDecimal)rate.get(first), 1));
        if (units > 1) parts.add(new PricePart(label + " · giờ tiếp", date, (BigDecimal)rate.get(next), units - 1));
    }
}
