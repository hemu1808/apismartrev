const request = require("supertest");
const app = require("../dist/index.js").default;

describe("App", () => {
  it("should export an app", () => {
    expect(app).toBeDefined();
    expect(typeof app.listen).toBe("function");
  });
});

describe("Health Check", () => {
  it("should return health status", async () => {
    const response = await request(app).get("/health");
    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    expect(response.body.service).toBe("knowledge.smartrev-backend");
  });
});