package com.foodshare.foodshare.order;

public enum OrderStatus {
    PENDING, APPROVED, DECLINED, IN_PROGRESS, READY;

    OrderStatus requiredPreviousStatus() {
        return switch (this) {
            case APPROVED, DECLINED -> PENDING;
            case IN_PROGRESS -> APPROVED;
            case READY -> IN_PROGRESS;
            case PENDING -> throw new IllegalArgumentException("An order cannot return to pending");
        };
    }
}
