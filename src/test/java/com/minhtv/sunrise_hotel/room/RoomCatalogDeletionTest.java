package com.minhtv.sunrise_hotel.room;

import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@Transactional
class RoomCatalogDeletionTest {
    @Autowired RoomCatalogController catalog;
    @Autowired JdbcTemplate jdbc;
    @Autowired EntityManager entityManager;

    @Test
    void rejectsFloorAndTypeWithRoomsAndKeepsBillsWhenDeletingRooms() {
        var floor = addFloor();
        var type = addType();
        var room = addRoom(floor, type);
        assertThatThrownBy(() -> catalog.deleteFloor(floor, 0L))
            .isInstanceOf(ResponseStatusException.class).hasMessageContaining("Tầng 1 đang có phòng");
        assertThatThrownBy(() -> catalog.deleteType(type, 0L))
            .isInstanceOf(ResponseStatusException.class).hasMessageContaining("đang được gán cho phòng");
        jdbc.update("""
            insert into stays(room_id,expected_out,checked_out,rental_mode,guests,rate_snapshot,actor,total)
            values (?,now(),now(),'HOUR','[]','{}','tester',100000)
            """, room);
        assertThatThrownBy(() -> catalog.deleteRoom(room, 0L, () -> "tester"))
            .isInstanceOf(ResponseStatusException.class).hasMessageContaining("có lịch sử lưu trú");
    }

    @Test
    void deletesUnusedRoomFloorAndTypeAndPreservesRoomAudit() {
        var floor = addFloor();
        var type = addType();
        var room = catalog.addRoom(new RoomCatalogController.RoomInput("101", floor, type, null, null, true, null), () -> "tester");
        jdbc.update("insert into room_rates values (?,300000,200000,70000,20000,0,0,0,0,0)", type);

        catalog.deleteRoom(room.id, room.version, () -> "tester");
        entityManager.flush();
        assertThat(jdbc.queryForObject("""
            select count(*) from room_catalog_history where room_id is null and snapshot->>'roomId'=? and snapshot->>'action'='DELETE'
            """, Long.class, room.id.toString())).isEqualTo(1L);
        catalog.deleteFloor(floor, 0L);
        catalog.deleteType(type, 0L);
        entityManager.flush();
        assertThat(jdbc.queryForList("select id from floors where id=?", Long.class, floor)).isEmpty();
        assertThat(jdbc.queryForList("select id from room_types where id=?", Long.class, type)).isEmpty();
        assertThat(jdbc.queryForList("select room_type_id from room_rates where room_type_id=?", Long.class, type)).isEmpty();
    }

    private Long addFloor() {
        return jdbc.queryForObject("insert into floors(code,name) values ('TEST','1') returning id", Long.class);
    }

    private Long addType() {
        return jdbc.queryForObject("insert into room_types(code,name) values ('TEST','Phòng thử') returning id", Long.class);
    }

    private Long addRoom(Long floor, Long type) {
        return jdbc.queryForObject("""
            insert into rooms(code,number,floor_id,room_type_id) values ('TEST','101',?,?) returning id
            """, Long.class, floor, type);
    }
}
