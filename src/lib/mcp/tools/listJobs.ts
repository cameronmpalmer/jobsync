import { z } from "zod";
import prisma from "@/lib/db";
import { McpListJobsSchema } from "@/models/mcp.schema";
import { checkMcpRateLimit } from "@/lib/mcp/rate-limit";

// list_jobs — the read-side survey tool. Enables board overviews and weekly
// reviews over MCP without touching the web UI. Always scoped to the
// requesting user; never cross-tenant.
export async function handleListJobs(
  input: z.infer<typeof McpListJobsSchema>,
  userId: string,
): Promise<{ content: Array<{ type: "text"; text: string }> }> {
  const rateCheck = checkMcpRateLimit(userId);
  if (!rateCheck.allowed) {
    const resetSec = Math.ceil(rateCheck.resetIn / 1000);
    return {
      content: [{ type: "text", text: `Rate limit exceeded. Try again in ${resetSec}s.` }],
    };
  }

  try {
    const where: Record<string, unknown> = { userId };
    if (input.status) where.Status = { value: input.status };
    // Top-level tier ("1".."5") matches all sub-tiers via prefix ("1a","1b","1c");
    // a sub-tier ("1a") matches exactly. This is what makes "Tier 1 only"
    // weekly reviews a single call.
    if (input.tier) {
      where.tier = /^[1-5]$/.test(input.tier)
        ? { startsWith: input.tier }
        : input.tier;
    }
    if (input.applied !== undefined) where.applied = input.applied;
    if (input.company) where.Company = { label: { contains: input.company } };

    const jobs = await prisma.job.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: Math.min(input.limit, 200),
      select: {
        id: true,
        jobUrl: true,
        createdAt: true,
        applied: true,
        appliedDate: true,
        matchScore: true,
        salaryRange: true,
        tier: true,
        Status: { select: { value: true } },
        JobTitle: { select: { label: true } },
        Company: { select: { label: true } },
        tags: { select: { label: true } },
      },
    });

    if (jobs.length === 0) {
      return {
        content: [
          { type: "text", text: "No jobs found matching the given filters." },
        ],
      };
    }

    const lines = jobs.map((job) => {
      const status = job.Status?.value ?? "unknown";
      const title = job.JobTitle?.label ?? "Untitled";
      const company = job.Company?.label ?? "Unknown company";
      const score = job.matchScore != null ? `${job.matchScore}%` : "not scored";
      const tags = job.tags.length ? job.tags.map((t) => t.label).join(", ") : "none";
      const appliedDate = job.appliedDate
        ? job.appliedDate.toISOString().slice(0, 10)
        : job.applied
          ? "applied (no date)"
          : "not applied";
      const salary = job.salaryRange ? ` [${job.salaryRange}]` : "";
      const tier = job.tier ? ` [T${job.tier}]` : "";
      return (
        `- ${job.id} | ${company} | ${title} | ${status} | applied: ${appliedDate} | ` +
        `match: ${score} | tags: ${tags}${tier}${salary}`
      );
    });

    const filterNote =
      input.status || input.tier || input.applied !== undefined || input.company
        ? ` (filtered: status=${input.status ?? "-"}, tier=${input.tier ?? "-"}, applied=${input.applied ?? "-"}, company=${input.company ?? "-"})`
        : "";

    return {
      content: [
        {
          type: "text",
          text:
            `${jobs.length} job(s) found${filterNote}:\n` +
            lines.join("\n") +
            `\n\nCall get_job with a job id for full details, or update_job to change a status.`,
        },
      ],
    };
  } catch (err: any) {
    return {
      content: [{ type: "text", text: `Error: ${err?.message ?? "Unknown error"}` }],
    };
  }
}
