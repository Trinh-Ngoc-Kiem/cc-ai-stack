package com.example.api.items;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(ItemController.class)
class ItemControllerTest {

    @Autowired
    MockMvc mvc;

    @MockitoBean
    ItemRepository items;

    private static Item saved(long id, String title) {
        Item item = new Item(title);
        ReflectionTestUtils.setField(item, "id", id);
        return item;
    }

    @Test
    void listsTheNewestItemsFirst() throws Exception {
        when(items.findTop50ByOrderByIdDesc()).thenReturn(List.of(saved(2, "second"), saved(1, "first")));
        mvc.perform(get("/api/items"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title").value("second"))
                .andExpect(jsonPath("$[1].id").value(1))
                .andExpect(jsonPath("$[0].createdAt").value(org.hamcrest.Matchers.matchesPattern(".*Z$")));
    }

    @Test
    void storesTheTitleTrimmed() throws Exception {
        when(items.save(any(Item.class))).thenAnswer(call -> {
            Item item = call.getArgument(0);
            return saved(7, item.getTitle());
        });
        mvc.perform(post("/api/items").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"  first  \"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(7))
                .andExpect(jsonPath("$.title").value("first"));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{}",
                "{\"title\":null}",
                "{\"title\":\"\"}",
                "{\"title\":\"   \"}",
                "{\"title\":5}",
                "{\"title\":true}",
                "{\"title\":[\"a\"]}",
                "{\"title\":{\"a\":1}}",
                "{\"title\":\"a\\u0000b\"}",
                "not json",
                "[]",
                ""
            })
    void rejectsInvalidInputWith400(String body) throws Exception {
        mvc.perform(post("/api/items").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.statusCode").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message").isArray());
    }

    @Test
    void rejectsATitleOf201Characters() throws Exception {
        mvc.perform(post("/api/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"" + "x".repeat(201) + "\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void acceptsATitleOf200Characters() throws Exception {
        when(items.save(any(Item.class))).thenAnswer(call -> saved(1, ((Item) call.getArgument(0)).getTitle()));
        mvc.perform(post("/api/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"" + "x".repeat(200) + "\"}"))
                .andExpect(status().isCreated());
    }
}
