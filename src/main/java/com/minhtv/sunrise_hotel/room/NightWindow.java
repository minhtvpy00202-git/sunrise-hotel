package com.minhtv.sunrise_hotel.room;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

final class NightWindow {
    private NightWindow() {}

    static LocalDate containingDate(LocalDateTime start, LocalDateTime end, LocalTime nightIn, LocalTime nightOut) {
        if (nightIn == null || nightOut == null || !end.isAfter(start)) return null;

        boolean overnight = !nightOut.isAfter(nightIn);
        var date = start.toLocalDate();
        if (overnight && start.toLocalTime().isBefore(nightOut)) date = date.minusDays(1);

        var windowStart = date.atTime(nightIn);
        var windowEnd = date.plusDays(overnight ? 1 : 0).atTime(nightOut);
        return !start.isBefore(windowStart) && !end.isAfter(windowEnd) ? date : null;
    }
}
