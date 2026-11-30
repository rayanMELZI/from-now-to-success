package com.fnts.export;

import java.time.LocalDate;

import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.fnts.auth.CurrentUser;
import com.fnts.common.ApiException;

/**
 * Downloads everything the signed-in user has put into the app: a ZIP with
 * the full JSON document and CSV files ({@code format=zip}, the default), or
 * the JSON document alone ({@code format=json}).
 */
@RestController
@RequestMapping("/api/users/me/export")
public class ExportController {

    private final ExportService exportService;

    public ExportController(ExportService exportService) {
        this.exportService = exportService;
    }

    @GetMapping
    public ResponseEntity<?> export(@AuthenticationPrincipal CurrentUser user,
                                    @RequestParam(defaultValue = "zip") String format) {
        String name = "fromNowToSuccess-export-" + LocalDate.now();
        return switch (format) {
            case "zip" -> ResponseEntity.ok()
                    .headers(download(name + ".zip"))
                    .contentType(MediaType.parseMediaType("application/zip"))
                    .body(exportService.exportZip(user.id()));
            case "json" -> ResponseEntity.ok()
                    .headers(download(name + ".json"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(exportService.export(user.id()));
            default -> throw ApiException.badRequest("Unknown export format: " + format);
        };
    }

    private static HttpHeaders download(String filename) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentDisposition(ContentDisposition.attachment().filename(filename).build());
        // Personal data: never kept by a browser or proxy cache.
        headers.setCacheControl("no-store");
        return headers;
    }
}
