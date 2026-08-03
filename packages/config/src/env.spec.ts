import { describe, expect, it } from "vitest";
import { parseEnv } from "./env.js";

// The closed feedback loop for the env layer: a process that boots with
// silently-wrong configuration is the failure mode this schema exists to
// prevent, so "invalid input produces a readable error" is the actual
// requirement under test — not merely "valid input parses".
describe("parseEnv", () => {
  it("rejects an empty environment — DATABASE_URL is required", () => {
    // DATABASE_URL became required when packages/db landed (packages/core DbModule
    // opens a connection pool at boot). Parsing {} must throw naming DATABASE_URL.
    expect(() => parseEnv({})).toThrowError(/DATABASE_URL/);
  });

  it("applies other defaults when only DATABASE_URL is supplied", () => {
    const env = parseEnv({
      DATABASE_URL: "postgresql://lastro:lastro@localhost:5432/lastro",
    });

    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(3000);
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.DATABASE_URL).toBe(
      "postgresql://lastro:lastro@localhost:5432/lastro",
    );
  });

  it("coerces PORT from its string form, as the environment always supplies it", () => {
    const env = parseEnv({
      PORT: "8080",
      DATABASE_URL: "postgresql://lastro:lastro@localhost:5432/lastro",
    });

    // process.env values are always strings; an uncoerced schema would make
    // every port comparison downstream a subtle string/number bug.
    expect(env.PORT).toBe(8080);
  });

  it("rejects a malformed DATABASE_URL, naming the variable", () => {
    expect(() => parseEnv({ DATABASE_URL: "not-a-url" })).toThrowError(
      /DATABASE_URL/,
    );
  });

  it("rejects an out-of-range PORT, naming the variable", () => {
    expect(() =>
      parseEnv({
        PORT: "70000",
        DATABASE_URL: "postgresql://lastro:lastro@localhost:5432/lastro",
      }),
    ).toThrowError(/PORT/);
  });

  it("rejects an unknown NODE_ENV, naming the variable", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "staging",
        DATABASE_URL: "postgresql://lastro:lastro@localhost:5432/lastro",
      }),
    ).toThrowError(/NODE_ENV/);
  });

  it("reports every offending variable at once, not just the first", () => {
    // Fixing config one error per restart is how a bad deploy becomes a long
    // outage. The error must be actionable in a single pass.
    try {
      parseEnv({ NODE_ENV: "staging", PORT: "70000", DATABASE_URL: "nope" });
      expect.unreachable("should have thrown");
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toMatch(/NODE_ENV/);
      expect(message).toMatch(/PORT/);
      expect(message).toMatch(/DATABASE_URL/);
      expect(message).toMatch(/\.env\.example/);
    }
  });
});
