package com.example.api.items;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.annotation.JsonDeserialize;

record CreateItemRequest(
        @NotNull
        @Size(min = 1, max = 200)
        @Pattern(regexp = "^[^\\x00]*$", message = "must not contain a NUL character")
        @JsonDeserialize(using = StrictStringDeserializer.class)
        String title) {

    /** The title is stored trimmed; a title of only spaces is then empty and refused. */
    CreateItemRequest {
        title = title == null ? null : title.strip();
    }
}
