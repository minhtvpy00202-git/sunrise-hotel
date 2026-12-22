package com.minhtv.sunrise_hotel.room;

import jakarta.persistence.*;

@Entity
@Table(name = "rooms")
public class HotelRoom {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;
    @Column(nullable = false, unique = true, updatable = false)
    public String code;
    @Column(nullable = false, unique = true)
    public String number;
    @ManyToOne(optional = false) @JoinColumn(name = "floor_id")
    public Floor floor;
    @ManyToOne(optional = false) @JoinColumn(name = "room_type_id")
    public RoomType roomType;
    public String cleanliness = "CLEAN";
    public String operationalStatus = "IN_SERVICE";
    public String presence = "VACANT";
    public boolean active = true;
    long photoRevision;
    @Version public Long version;
}
