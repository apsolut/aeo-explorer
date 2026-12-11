import type { ACTIONS } from "./permissions";

/** Thrown by assertCan; orgAction maps it to a typed error result. */
export class ForbiddenError extends Error {
  readonly action: keyof typeof ACTIONS;

  constructor(action: keyof typeof ACTIONS) {
    super(`Forbidden: ${action}`);
    this.name = "ForbiddenError";
    this.action = action;
  }
}

/** Sentinel for errors that are safe/appropriate to surface to the end user (e.g. validation, business rules). */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}
