import { z } from "zod";
import prisma from "@/lib/db";
import { McpGetJobSchema } from "@/models/mcp.schema";
import { checkMcpRateLimit } from "@/lib/mcp/rate-limit";

// get_job — full single-job read. Complements find_job (URL lookup) with
// id-based retrieval so an agent can pull complete context for a job found
// via list_jobs. Always scoped to the requesting user; a job that exists
// for another user is treated as not found (no cross-tenant reads).
export async function handleGetJob(
  input: z.infer<typeof McpGetJobSchema>,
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
    const job = await prisma.job.findFirst({
      where: { id: input.jobId, userId },
      select: {
        id: true,
        description: true,
        jobType: true,
        workplaceType: true,
        jobUrl: true,
        createdAt: true,
        applied: true,
        appliedDate: true,
        dueDate: true,
        salaryRange: true,
        matchScore: true,
        tier: true,
        createdVia: true,
        Status: { select: { value: true } },
        JobTitle: { select: { label: true } },
        Company: { select: { label: true } },
        JobSource: { select: { label: true } },
        Location: { select: { label: true } },
        tags: { select: { label: true } },
        Notes: { select: { content: true } },
      },
    });

    if (!job) {
      return {
        content: [
          {
            type: "text",
            text: `No job found with id "${input.jobId}". Use list_jobs to see available jobs.`,
          },
        ],
      };
    }

    const status = job.Status?.value ?? "unknown";
    const title = job.JobTitle?.label ?? "Untitled";
    const company = job.Company?.label ?? "Unknown company";
    const source = job.JobSource?.label ?? "unknown";
    const location = job.Location?.label ?? "unspecified";
    const score = job.matchScore != null ? `${job.matchScore}%` : "not scored";
    const tags = job.tags.length ? job.tags.map((t) => t.label).join(", ") : "none";
    const appliedLine = job.applied
      ? `Applied: ${job.appliedDate?.toISOString().slice(0, 10) ?? "yes (no date)"}`
      : "Not applied yet";
    const dueLine = job.dueDate ? `\nDue: ${job.dueDate.toISOString().slice(0, 10)}` : "";
    const salary = job.salaryRange ? `\nSalary: ${job.salaryRange}` : "";
    const url = job.jobUrl ? `\nURL: ${job.jobUrl}` : "";
    const notes = job.Notes.length
      ? `\nNotes:\n${job.Notes.map((n) => `  - ${n.content}`).join("\n")}`
      : "";
    const provenance = job.createdVia
      ? `\nAdded via MCP (token: ${job.createdVia})`
      : "\nAdded via web UI";
    const tierLine = job.tier ? `\nTier: T${job.tier}` : "\nTier: unevaluated";

    const text =
      `Job: ${title} @ ${company}\n` +
      `ID: ${job.id}\n` +
      `Status: ${status}\n` +
      `${tierLine}\n` +
      `Type: ${job.jobType}${job.workplaceType ? ` (${job.workplaceType})` : ""}\n` +
      `Location: ${location}\n` +
      `Source: ${source}\n` +
      `${appliedLine}${dueLine}${salary}${url}\n` +
      `Match: ${score} | Tags: ${tags}${provenance}${notes}\n\n` +
      `Description:\n${job.description}`;

    return { content: [{ type: "text", text }] };
  } catch (err: any) {
    return {
      content: [{ type: "text", text: `Error: ${err?.message ?? "Unknown error"}` }],
    };
  }
}
