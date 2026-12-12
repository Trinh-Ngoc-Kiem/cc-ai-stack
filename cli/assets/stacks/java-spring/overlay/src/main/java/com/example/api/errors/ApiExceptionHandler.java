package com.example.api.errors;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Invalid input answers 400, the status the web app and the browser tests expect. */
@RestControllerAdvice
class ApiExceptionHandler {

    record ErrorBody(int statusCode, List<String> message, String error) {}

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ErrorBody> invalidField(MethodArgumentNotValidException error) {
        List<String> messages = error.getBindingResult().getAllErrors().stream()
                .map(item -> (item instanceof FieldError field ? field.getField() : "body") + ": "
                        + item.getDefaultMessage())
                .toList();
        return badRequest(messages);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<ErrorBody> unreadable(HttpMessageNotReadableException error) {
        return badRequest(List.of("body: must be a JSON object with the expected types"));
    }

    private static ResponseEntity<ErrorBody> badRequest(List<String> messages) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(new ErrorBody(HttpStatus.BAD_REQUEST.value(), messages, "Bad Request"));
    }
}
