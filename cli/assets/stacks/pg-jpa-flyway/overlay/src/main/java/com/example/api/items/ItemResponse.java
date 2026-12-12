package com.example.api.items;

import java.time.Instant;

record ItemResponse(long id, String title, Instant createdAt) {

    static ItemResponse of(Item item) {
        return new ItemResponse(item.getId(), item.getTitle(), item.getCreatedAt());
    }
}
