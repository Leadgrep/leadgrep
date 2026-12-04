import { describe, expect, it, vi } from "vitest";
import {
  BusinessValidationError,
  ConflictError,
  createCompositeEventPublisher,
  InvalidStateError,
  isDomainError,
  NotFoundError,
  type DomainEvent,
} from "./index";

describe("domain errors", () => {
  it("carry a code and suggested HTTP status", () => {
    expect(new NotFoundError("Project")).toMatchObject({
      code: "not_found",
      status: 404,
      message: "Project not found",
    });
    expect(new ConflictError("Slug taken")).toMatchObject({ code: "conflict", status: 409 });
    expect(new InvalidStateError("Paused")).toMatchObject({ code: "invalid_state", status: 409 });
    expect(new BusinessValidationError("Bad", "keywords")).toMatchObject({
      code: "validation_failed",
      status: 422,
      field: "keywords",
    });
  });

  it("are distinguishable from unexpected errors", () => {
    expect(isDomainError(new NotFoundError("Lead"))).toBe(true);
    expect(isDomainError(new Error("boom"))).toBe(false);
  });
});

describe("composite event publisher", () => {
  const event: DomainEvent = {
    type: "lead.status_changed",
    workspaceId: "w",
    leadId: "l",
    actorUserId: null,
    from: "new",
    to: "contacted",
    occurredAt: new Date(),
  };

  it("delivers to every subscriber and isolates failures", async () => {
    const received = vi.fn(async () => undefined);
    const failing = vi.fn(async () => {
      throw new Error("slack down");
    });
    const onError = vi.fn();

    await createCompositeEventPublisher(
      [{ publish: failing }, { publish: received }],
      onError,
    ).publish(event);

    expect(received).toHaveBeenCalledWith(event);
    expect(onError).toHaveBeenCalledWith(expect.any(Error), event);
  });
});
