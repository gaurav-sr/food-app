package com.foodshare.foodshare.request;

/** OPEN until a cook is chosen or it's cancelled; an OPEN request past its "needed by" time is reported as EXPIRED. */
public enum RequestStatus {
    OPEN, COOK_CHOSEN, CANCELLED, EXPIRED
}
