import { handleGetJob } from "@/lib/mcp/tools/getJob";
import { checkMcpRateLimit } from "@/lib/mcp/rate-limit";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

vi.mock("@prisma/client", () => {
  const mPrismaClient = { job: { findFirst: vi.fn() } };
  return { PrismaClient: vi.fn(function () { return mPrismaClient; }) };
});

vi.mock("@/lib/mcp/rate-limit", () => ({
  checkMcpRateLimit: vi.fn(() => ({ allowed: true, remaining: 59, resetIn: 0 })),
}));

describe("handleGetJob", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (checkMcpRateLimit as any).mockReturnValue({ allowed: true, remaining: 59, resetIn: 0 });
  });

  it("respects the rate limit", async () => {
    (checkMcpRateLimit as any).mockReturnValue({ allowed: false, remaining: 0, resetIn: 60000 });

    const result = await handleGetJob({ jobId: "job-1" }, "user-1");

    expect(result.content[0].text).toContain("Rate limit exceeded");
    expect(prisma.job.findFirst).not.toHaveBeenCalled();
  });

  it("reports when the job is not found", async () => {
    (prisma.job.findFirst as any).mockResolvedValue(null);

    const result = await handleGetJob({ jobId: "missing" }, "user-1");

    expect(result.content[0].text).toContain("No job found with id");
    // Must scope by user: an id that exists for another user is "not found"
    const where = (prisma.job.findFirst as any).mock.calls[0][0].where;
    expect(where.id).toBe("missing");
    expect(where.userId).toBe("user-1");
  });

  it("returns full job detail when found", async () => {
    (prisma.job.findFirst as any).mockResolvedValue({
      id: "job-1",
      description: "Full job posting text here",
      jobType: "full-time",
      workplaceType: "remote",
      jobUrl: "https://example.com/jobs/1",
      createdAt: new Date("2026-08-01T10:00:00Z"),
      applied: true,
      appliedDate: new Date("2026-08-02T10:00:00Z"),
      dueDate: new Date("2026-09-01T10:00:00Z"),
      salaryRange: "$150k-$180k",
      matchScore: 82,
      tier: "2b",
      createdVia: "my-token",
      Status: { value: "interview" },
      JobTitle: { label: "AI Solutions Engineer" },
      Company: { label: "Acme" },
      JobSource: { label: "Greenhouse" },
      Location: { label: "Miami, FL" },
      tags: [{ label: "Remote" }, { label: "AI" }],
      Notes: [{ content: "Recruiter call Thursday" }],
    });

    const result = await handleGetJob({ jobId: "job-1" }, "user-1");
    const text = result.content[0].text;

    expect(text).toContain("AI Solutions Engineer");
    expect(text).toContain("Acme");
    expect(text).toContain("interview");
    expect(text).toContain("Miami, FL");
    expect(text).toContain("Greenhouse");
    expect(text).toContain("full-time");
    expect(text).toContain("remote");
    expect(text).toContain("82%");
    expect(text).toContain("$150k-$180k");
    expect(text).toContain("Remote, AI");
    expect(text).toContain("Tier: T2b");
    expect(text).toContain("Recruiter call Thursday");
    expect(text).toContain("my-token");
  });

  it("returns error text when the query fails", async () => {
    (prisma.job.findFirst as any).mockRejectedValue(new Error("db down"));

    const result = await handleGetJob({ jobId: "job-1" }, "user-1");

    expect(result.content[0].text).toContain("Error");
    expect(result.content[0].text).toContain("db down");
  });
});
