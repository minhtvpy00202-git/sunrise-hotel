package com.minhtv.sunrise_hotel.room;

import org.springframework.data.jpa.repository.JpaRepository;

public interface RoomTypeRepository extends JpaRepository<RoomType, Long> {
    boolean existsByCode(String code);
}
