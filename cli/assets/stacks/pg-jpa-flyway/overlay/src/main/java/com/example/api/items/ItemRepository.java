package com.example.api.items;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

interface ItemRepository extends JpaRepository<Item, Long> {

    List<Item> findTop50ByOrderByIdDesc();
}
