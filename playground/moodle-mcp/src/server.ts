import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { MoodleClient } from "./moodle.js";

export function createServer(client: MoodleClient): McpServer {
  const server = new McpServer({ name: "moodle-mcp", version: "0.1.0" });
  const id = z.number().int().positive();
  const tools: {
    name: string;
    description: string;
    schema: z.ZodRawShape;
    run: (args: Record<string, unknown>) => Promise<unknown>;
  }[] = [
    {
      name: "moodle_site_info",
      description:
        "Get the connected Moodle site, current user, and available functions.",
      schema: {},
      run: () => client.call("core_webservice_get_site_info"),
    },
    {
      name: "moodle_my_courses",
      description: "List courses enrolled in by the current user.",
      schema: {},
      run: async () => {
        const site = await client.call("core_webservice_get_site_info");
        return client.call("core_enrol_get_users_courses", {
          userid: site.userid,
        });
      },
    },
    {
      name: "moodle_course_contents",
      description:
        "Get course sections, modules, and file metadata. File URLs may require authentication.",
      schema: { courseId: id },
      run: (args: Record<string, unknown>) =>
        client.call("core_course_get_contents", { courseid: args.courseId }),
    },
    {
      name: "moodle_assignments",
      description: "List assignments in the specified courses.",
      schema: { courseIds: z.array(id).min(1).max(100) },
      run: (args: Record<string, unknown>) =>
        client.call("mod_assign_get_assignments", {
          courseids: args.courseIds,
        }),
    },
    {
      name: "moodle_assignment_status",
      description:
        "Read current user submission and grading status for an assignment.",
      schema: { assignmentId: id },
      run: (args: Record<string, unknown>) =>
        client.call("mod_assign_get_submission_status", {
          assignid: args.assignmentId,
        }),
    },
  ];
  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.schema,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          openWorldHint: true,
        },
      },
      async (args) => {
        try {
          return {
            content: [
              {
                type: "text" as const,
                text: JSON.stringify(await tool.run(args), null, 2),
              },
            ],
          };
        } catch (error) {
          return {
            isError: true,
            content: [
              {
                type: "text" as const,
                text:
                  error instanceof Error
                    ? error.message
                    : "Moodle request failed.",
              },
            ],
          };
        }
      },
    );
  }
  return server;
}
