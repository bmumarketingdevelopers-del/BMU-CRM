import { describe, expect, it } from "vitest";
import { clientsContactSchema, clientsCreateSchema } from "./index.js";

const base = { businessName: "Poorva Clothings", contactName: "Poorva Shetty", contactPhone: "9876543210", industry: "Fashion", billingName: "Poorva Clothings", billingAddress: "12 MG Road, Bengaluru", branchId: "b1" };

describe("client contact email is optional (v59)", () => {
  it("adds a client with no email, or an empty one", () => {
    expect(clientsCreateSchema.safeParse(base).success).toBe(true);
    const r = clientsCreateSchema.safeParse({ ...base, contactEmail: "   " });
    expect(r.success && r.data.contactEmail).toBe("");
  });
  it("checks and lower-cases an email when one is given", () => {
    const ok = clientsCreateSchema.safeParse({ ...base, contactEmail: " Owner@Poorva.IN " });
    expect(ok.success && ok.data.contactEmail).toBe("owner@poorva.in");
    expect(clientsCreateSchema.safeParse({ ...base, contactEmail: "not-an-email" }).success).toBe(false);
  });
  it("lets a client owner save their contact without an email", () => {
    expect(clientsContactSchema.safeParse({ contactName: "Poorva", contactPhone: "9876543210" }).success).toBe(true);
  });
});
