export class InsufficientStockError extends Error {
  constructor(message = "Not enough stock available") {
    super(message);
    this.name = "InsufficientStockError";
  }
}

export class ReservationExpiredError extends Error {
  constructor(message = "Reservation has expired") {
    super(message);
    this.name = "ReservationExpiredError";
  }
}

export class ReservationNotFoundError extends Error {
  constructor(message = "Reservation not found") {
    super(message);
    this.name = "ReservationNotFoundError";
  }
}

export class InvalidReservationStateError extends Error {
  constructor(message = "Reservation is not in a valid state for this action") {
    super(message);
    this.name = "InvalidReservationStateError";
  }
}

export class LockAcquisitionError extends Error {
  constructor(message = "Could not acquire distributed lock, please retry") {
    super(message);
    this.name = "LockAcquisitionError";
  }
}
