import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { InvoiceNinjaClient } from "../client.js";
import { extractPagination } from "../schemas/common.js";

export function registerTaskTools(server: McpServer, client: InvoiceNinjaClient) {
  // List tasks
  server.tool(
    "list_tasks",
    "List tasks with optional filters",
    {
      per_page: z.number().min(1).max(100).default(20).describe("Results per page"),
      page: z.number().min(1).default(1).describe("Page number"),
      client_id: z.string().optional().describe("Filter by client ID"),
      project_id: z.string().optional().describe("Filter by project ID"),
      status: z
        .enum(["all", "invoiced", "uninvoiced", "is_running"])
        .optional()
        .describe("Filter by invoicing status"),
    },
    async (params) => {
      const query = new URLSearchParams();
      query.set("per_page", String(params.per_page));
      query.set("page", String(params.page));
      if (params.client_id) query.set("client_id", params.client_id);
      if (params.project_id) query.set("project_id", params.project_id);
      // Invoice Ninja v5 filters tasks via the `client_status` query param, not `status`.
      if (params.status) query.set("client_status", params.status);

      const data = await client.get<{
        data: Array<{
          id: string;
          number: string;
          description: string;
          client_id: string;
          project_id: string;
          rate: number;
          status_id: string;
          is_running: boolean;
          time_log: string;
          calculated_hours: number;
        }>;
        meta?: unknown;
      }>(`/tasks?${query}`);

      const tasks = data.data.map((t) => ({
        id: t.id,
        number: t.number,
        description: t.description,
        client_id: t.client_id,
        project_id: t.project_id,
        rate: t.rate,
        status_id: t.status_id,
        is_running: t.is_running,
        hours: t.calculated_hours,
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { tasks, count: tasks.length, pagination: extractPagination(data.meta) },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Get single task
  server.tool(
    "get_task",
    "Get details of a specific task",
    {
      task_id: z.string().describe("Task ID (hashed string)"),
    },
    async ({ task_id }) => {
      const data = await client.get<{ data: unknown }>(`/tasks/${task_id}`);
      return {
        content: [{ type: "text", text: JSON.stringify(data.data, null, 2) }],
      };
    }
  );

  // Create task
  server.tool(
    "create_task",
    "Create a new task for time tracking",
    {
      client_id: z.string().describe("Client ID (hashed string)"),
      description: z.string().describe("Task description"),
      rate: z.number().optional().describe("Hourly rate (defaults to client rate)"),
      project_id: z.string().optional().describe("Project ID"),
      status_id: z.string().optional().describe("Task status ID"),
      custom_value1: z.string().optional().describe("Custom field 1"),
      custom_value2: z.string().optional().describe("Custom field 2"),
    },
    async (params) => {
      const data = await client.post<{
        data: { id: string; number: string; description: string; rate: number };
      }>("/tasks", params);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Task #${data.data.number} created successfully`,
                task_id: data.data.id,
                task_number: data.data.number,
                description: data.data.description,
                rate: data.data.rate,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Update task
  server.tool(
    "update_task",
    "Update an existing task",
    {
      task_id: z.string().describe("Task ID (hashed string)"),
      description: z.string().optional().describe("Task description"),
      rate: z.number().optional().describe("Hourly rate"),
      project_id: z.string().optional().describe("Project ID"),
      custom_value1: z.string().optional().describe("Custom field 1"),
      custom_value2: z.string().optional().describe("Custom field 2"),
    },
    async ({ task_id, ...params }) => {
      const data = await client.put<{
        data: { id: string; number: string; description: string };
      }>(`/tasks/${task_id}`, params);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Task #${data.data.number} updated successfully`,
                task_id: data.data.id,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Start task timer
  server.tool(
    "start_task",
    "Start the timer for a task",
    {
      task_id: z.string().describe("Task ID (hashed string)"),
    },
    async ({ task_id }) => {
      // Get current task to access time_log
      const current = await client.get<{
        data: { time_log: string; is_running: boolean };
      }>(`/tasks/${task_id}`);

      if (current.data.is_running) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  success: false,
                  message: "Task timer is already running",
                },
                null,
                2
              ),
            },
          ],
        };
      }

      // Parse existing time_log and add new start entry
      let timeLog: Array<[number, number]> = [];
      try {
        timeLog = JSON.parse(current.data.time_log || "[]");
      } catch {
        timeLog = [];
      }

      // Add new time entry with start time (Unix timestamp)
      const startTime = Math.floor(Date.now() / 1000);
      timeLog.push([startTime, 0]);

      const data = await client.put<{
        data: { id: string; number: string; is_running: boolean };
      }>(`/tasks/${task_id}`, {
        time_log: JSON.stringify(timeLog),
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Timer started for task #${data.data.number}`,
                task_id: data.data.id,
                is_running: data.data.is_running,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Stop task timer
  server.tool(
    "stop_task",
    "Stop the timer for a task",
    {
      task_id: z.string().describe("Task ID (hashed string)"),
    },
    async ({ task_id }) => {
      // Get current task to access time_log
      const current = await client.get<{
        data: { time_log: string; is_running: boolean };
      }>(`/tasks/${task_id}`);

      if (!current.data.is_running) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  success: false,
                  message: "Task timer is not running",
                },
                null,
                2
              ),
            },
          ],
        };
      }

      // Parse time_log and update the last entry with end time
      let timeLog: Array<[number, number]> = [];
      try {
        timeLog = JSON.parse(current.data.time_log || "[]");
      } catch {
        timeLog = [];
      }

      // Update last entry with end time
      if (timeLog.length > 0) {
        const lastEntry = timeLog[timeLog.length - 1];
        lastEntry[1] = Math.floor(Date.now() / 1000);
      }

      const data = await client.put<{
        data: { id: string; number: string; is_running: boolean; calculated_hours: number };
      }>(`/tasks/${task_id}`, {
        time_log: JSON.stringify(timeLog),
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Timer stopped for task #${data.data.number}`,
                task_id: data.data.id,
                is_running: data.data.is_running,
                total_hours: data.data.calculated_hours,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Delete task
  server.tool(
    "delete_task",
    "Delete a task",
    {
      task_id: z.string().describe("Task ID (hashed string)"),
    },
    async ({ task_id }) => {
      await client.delete(`/tasks/${task_id}`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Task ${task_id} deleted successfully`,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Log time manually (without using start/stop)
  server.tool(
    "log_task_time",
    "Log time manually to a task without using start/stop timer",
    {
      task_id: z.string().describe("Task ID (hashed string)"),
      hours: z.number().min(0).describe("Hours to log (e.g., 1.5 for 1 hour 30 minutes)"),
      date: z.string().optional().describe("Date for the time entry (YYYY-MM-DD), defaults to today"),
    },
    async ({ task_id, hours, date }) => {
      // Get current task to access time_log
      const current = await client.get<{
        data: { time_log: string };
      }>(`/tasks/${task_id}`);

      // Parse existing time_log
      let timeLog: Array<[number, number]> = [];
      try {
        timeLog = JSON.parse(current.data.time_log || "[]");
      } catch {
        timeLog = [];
      }

      // Calculate start and end times
      const entryDate = date ? new Date(date) : new Date();
      entryDate.setHours(9, 0, 0, 0); // Default to 9 AM
      const startTime = Math.floor(entryDate.getTime() / 1000);
      const endTime = startTime + Math.floor(hours * 3600);

      // Add the time entry
      timeLog.push([startTime, endTime]);

      const data = await client.put<{
        data: { id: string; number: string; calculated_hours: number };
      }>(`/tasks/${task_id}`, {
        time_log: JSON.stringify(timeLog),
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Logged ${hours} hours to task #${data.data.number}`,
                task_id: data.data.id,
                total_hours: data.data.calculated_hours,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );
}
