package com.minhtv.sunrise_hotel.room;

import jakarta.persistence.*;

@Entity
@Table(name = "room_types")
public class RoomType {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;
    @Column(nullable = false, unique = true, updatable = false)
    public String code;
    @Column(nullable = false)
    public String name;
    public String description;
    public java.math.BigDecimal area;
    public String beds;
    public String amenities;
    public boolean active = true;
    @Version
    public Long version;
}
