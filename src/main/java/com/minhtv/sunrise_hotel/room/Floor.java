package com.minhtv.sunrise_hotel.room;

import jakarta.persistence.*;

@Entity
@Table(name = "floors")
public class Floor {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;
    @Column(nullable = false, unique = true, updatable = false)
    public String code;
    @Column(nullable = false, unique = true)
    public String name;
    public int sortOrder;
    @Version public Long version;
}
