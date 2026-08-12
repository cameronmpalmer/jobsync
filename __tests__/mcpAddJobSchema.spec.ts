import { z } from "zod";
import { McpAddJobInputShape, McpUpdateJobInputShape } from "@/models/mcp.schema";
import { AgentAddJobSchema } from "@/models/agent.schema";

const workplaceType = (shape: Record<string, z.ZodTypeAny>) =>
  z.object({ workplaceType: shape.workplaceType });

describe("workplaceType schema", () => {
  const schema = workplaceType(McpAddJobInputShape as any);

  it("accepts the posting's own spelling and canonicalizes it", () => {
    expect(schema.parse({ workplaceType: "On-site" }).workplaceType).toBe("Onsite");
    expect(schema.parse({ workplaceType: "on site" }).workplaceType).toBe("Onsite");
  });

  it("still accepts the enum keys existing MCP callers may send", () => {
    expect(schema.parse({ workplaceType: "REMOTE" }).workplaceType).toBe("Remote");
  });

  it("stays optional", () => {
    expect(schema.parse({}).workplaceType).toBeUndefined();
  });

  it("rejects a value no spelling fold can rescue", () => {
    expect(schema.safeParse({ workplaceType: "Moon Base" }).success).toBe(false);
  });

  // The point of the change: prose in .describe() was ignored, so the model
  // has to see the options in the JSON schema the SDK generates from this.
  it("exposes the options as a JSON-schema enum, not a bare string", () => {
    const json: any = z.toJSONSchema(schema);
    expect(json.properties.workplaceType.enum).toEqual(["Remote", "Hybrid", "Onsite"]);
  });

  it("carries the same field into update_job and the agent's add_job", () => {
    expect(workplaceType(McpUpdateJobInputShape as any).parse({ workplaceType: "On-site" }).workplaceType).toBe("Onsite");
    expect(AgentAddJobSchema.parse({ company: "Acme", jobTitle: "Engineer", workplaceType: "On-site" }).workplaceType).toBe("Onsite");
  });
});

describe("tier schema", () => {
  const tier = (shape: Record<string, z.ZodTypeAny>) =>
    z.object({ tier: shape.tier });

  it("accepts canonical tier values", () => {
    for (const t of ["1a", "1b", "1c", "2a", "2b", "2c", "3", "4", "5"]) {
      expect(tier(McpAddJobInputShape as any).parse({ tier: t }).tier).toBe(t);
    }
  });

  it("folds case and a T prefix like status does", () => {
    expect(tier(McpAddJobInputShape as any).parse({ tier: "1A" }).tier).toBe("1a");
    expect(tier(McpAddJobInputShape as any).parse({ tier: "T1B" }).tier).toBe("1b");
    expect(tier(McpAddJobInputShape as any).parse({ tier: "t2c" }).tier).toBe("2c");
  });

  it("stays optional (unevaluated)", () => {
    expect(tier(McpAddJobInputShape as any).parse({}).tier).toBeUndefined();
  });

  it("rejects invalid tier values", () => {
    expect(tier(McpAddJobInputShape as any).safeParse({ tier: "6" }).success).toBe(false);
    expect(tier(McpAddJobInputShape as any).safeParse({ tier: "tier1" }).success).toBe(false);
    expect(tier(McpAddJobInputShape as any).safeParse({ tier: "1" }).success).toBe(false);
  });

  it("exposes the options as a JSON-schema enum", () => {
    const json: any = z.toJSONSchema(tier(McpAddJobInputShape as any));
    expect([...(json.properties.tier.enum as string[])].sort()).toEqual(
      ["1a", "1b", "1c", "2a", "2b", "2c", "3", "4", "5"],
    );
  });

  it("carries the same field into update_job and list_jobs", () => {
    expect(tier(McpUpdateJobInputShape as any).parse({ tier: "2c" }).tier).toBe("2c");
    expect(tier({ tier: (McpAddJobInputShape as any).tier }).parse({ tier: "5" }).tier).toBe("5");
  });
});
