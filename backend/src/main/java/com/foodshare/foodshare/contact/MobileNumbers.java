package com.foodshare.foodshare.contact;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

public final class MobileNumbers {
    public static final String FORMAT = "^\\+?[0-9 ()-]{7,32}$";

    private MobileNumbers() {
    }

    public static String normalize(String input) {
        String number = input.replaceAll("[^0-9]", "");
        boolean international = input.startsWith("+") || number.startsWith("00");
        if (!input.startsWith("+") && number.startsWith("00")) {
            number = number.substring(2);
        }
        if (number.length() < 7 || number.length() > 15) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid mobile number");
        }
        return international ? "+" + number : number;
    }
}
