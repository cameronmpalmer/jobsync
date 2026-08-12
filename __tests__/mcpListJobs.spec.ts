import { handleListJobs } from "@/lib/mcp/tools/listJobs";
import { checkMcpRateLimit } from "@/lib/mcp/rate-limit";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

vi.mock("@prisma/client", () => {
  const mPrismaClient = { job: { findMany: vi.fn() } };
  return { PrismaClient: vi.fn(function () { return mPrismaClient; }) };
});

vi.mock("@/lib/mcp/rate-limit", () => ({
  checkMcpRateLimit: vi.fn(() => ({ allowed: true, remaining: 59, resetIn: 0 })),
}));

describe("handleListJobs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (checkMcpRateLimit as any).mockReturnValue({ allowed: true, remaining: 59, resetIn: 0 });
  });

  it("respects the rate limit", async () => {
    (checkMcpRateLimit as any).mockReturnValue({ allowed: false, remaining: 0, resetIn: 60000 });

    const result = await handleListJobs({ limit: 25 }, "user-1");

    expect(result.content[0].text).toContain("Rate limit exceeded");
    expect(prisma.job.findMany).not.toHaveBeenCalled();
  });

  it("reports an empty board when the user has no jobs", async () => {
    (prisma.job.findMany as any).mockResolvedValue([]);

    const result = await handleListJobs({ limit: 25 }, "user-1");

    expect(result.content[0].text).toContain("No jobs found");
  });

  it("lists jobs scoped to the requesting user with core fields", async () => {
    (prisma.job.findMany as any).mockResolvedValue([
      {
        id: "job-1",
        jobUrl: "https://example.com/jobs/1",
        createdAt: new Date("2026-08-01T10:00:00Z"),
        applied: true,
        appliedDate: new Date("2026-08-02T10:00:00Z"),
        matchScore: 82,
        salaryRange: "$150k-$180k",
        tier: "1b",
        Status: { value: "applied" },
        JobTitle: { label: "AI Solutions Engineer" },
        Company: { label: "Acme" },
        tags: [{ label: "Remote" }, { label: "AI" }],
      },
    ]);

    const result = await handleListJobs({ limit: 25 }, "user-1");
    const text = result.content[0].text;

    expect(text).toContain("job-1");
    expect(text).toContain("AI Solutions Engineer");
    expect(text).toContain("Acme");
    expect(text).toContain("applied");
    expect(text).toContain("82%");
    expect(text).toContain("$150k-$180k");
    expect(text).toContain("Remote, AI");
    expect(text).toContain("[T1b]");

    // Must never leak other users' data: query is filtered by userId
    const where = (prisma.job.findMany as any).mock.calls[0][0].where;
    expect(where.userId).toBe("user-1");
  });

  it("passes status, tier, applied, company and limit filters through", async () => {
    (prisma.job.findMany as any).mockResolvedValue([]);

    await handleListJobs(
      { status: "interview", tier: "1a", applied: true, company: "Acme", limit: 10 },
      "user-1",
    );

    const call = (prisma.job.findMany as any).mock.calls[0][0];
    expect(call.where.Status).toEqual({ value: "interview" });
    expect(call.where.tier).toBe("1a");
    expect(call.where.applied).toBe(true);
    expect(call.where.Company).toEqual({ label: { contains: "Acme" } });
    expect(call.take).toBe(10);
  });

  it("expands a top-level tier filter to sub-tiers via prefix match", async () => {
    (prisma.job.findMany as any).mockResolvedValue([]);

    await handleListJobs({ tier: "1", limit: 50 }, "user-1");

    const call = (prisma.job.findMany as any).mock.calls[0][0];
    expect(call.where.tier).toEqual({ startsWith: "1" });
  });

  it("caps the limit at the server maximum", async () => {
    (prisma.job.findMany as any).mockResolvedValue([]);

    await handleListJobs({ limit: 500 }, "user-1");

    const call = (prisma.job.findMany as any).mock.calls[0][0];
    expect(call.take).toBe(200);
  });

  it("returns error text when the query fails", async () => {
    (prisma.job.findMany as any).mockRejectedValue(new Error("db down"));

    const result = await handleListJobs({ limit: 25 }, "user-1");

    expect(result.content[0].text).toContain("Error");
    expect(result.content[0].text).toContain("db down");
  });
});
