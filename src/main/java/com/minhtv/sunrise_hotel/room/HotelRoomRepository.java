package com.minhtv.sunrise_hotel.room;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface HotelRoomRepository extends JpaRepository<HotelRoom, Long> {
    @Query("select room from HotelRoom room join fetch room.floor join fetch room.roomType")
    List<HotelRoom> findForReceptionBoard();
}
