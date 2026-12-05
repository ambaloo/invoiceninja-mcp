import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { InvoiceNinjaClient } from "../client.js";

// Invoice Ninja time_log entries: [start, end, note, billable] (Unix seconds)
type TimeLogEntry = [number, number, string?, boolean?];

// Dates and times are interpreted in the server's local time zone.
// Set TZ (e.g. TZ=America/Toronto) in the MCP server env to pin it.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

const pad = (n: number) => String(n).padStart(2, "0");

function todayLocal(): string {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}

/**
 * Convert a local date (YYYY-MM-DD) and time (HH:MM) to a Unix timestamp.
 * Note: `new Date("YYYY-MM-DD")` parses as UTC midnight, which lands on the
 * previous day in time zones west of UTC, so the parts are built explicitly.
 */
function localEpoch(dateStr: string, timeStr: string): number {
  if (!DATE_RE.test(dateStr)) throw new Error(`Invalid date "${dateStr}", expected YYYY-MM-DD`);
  if (!TIME_RE.test(timeStr)) throw new Error(`Invalid time "${timeStr}", expected HH:MM (24h)`);
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  return Math.floor(new Date(y, m - 1, d, hh, mm, 0, 0).getTime() / 1000);
}

interface EntryInput {
  date?: string;
  start_time?: string;
  end_time?: string;
  hours?: number;
  note?: string;
  billable?: boolean;
}

function buildEntry({ date, start_time, end_time, hours, note, billable }: EntryInput): TimeLogEntry {
  const day = date || todayLocal();
  const start = localEpoch(day, start_time || "09:00");
  let end: number;
  if (end_time) {
    end = localEpoch(day, end_time);
    if (end <= start) end += 24 * 3600; // crosses midnight
  } else if (typeof hours === "number") {
    end = start + Math.round(hours * 3600);
  } else {
    throw new Error("Provide either end_time or hours");
  }
  return [start, end, note || "", billable !== false];
}

function formatEntry(e: TimeLogEntry) {
  const f = (t: number) => {
    const d = new Date(t * 1000);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  return {
    start: f(e[0]),
    end: e[1] ? f(e[1]) : null,
    hours: e[1] ? +((e[1] - e[0]) / 3600).toFixed(2) : null,
    note: e[2] || "",
    billable: e[3] !== false,
  };
}

function parseTimeLog(raw: string | undefined): TimeLogEntry[] {
  try {
    return JSON.parse(raw || "[]");
  } catch {
    return [];
  }
}

const entrySchema = {
  date: z.string().optional().describe("Date (YYYY-MM-DD, local time zone). Defaults to today"),
  start_time: z.string().optional().describe("Start time HH:MM (24h, local). Defaults to 09:00"),
  end_time: z.string().optional().describe("End time HH:MM (24h, local). Use this or hours"),
  hours: z.number().min(0).optional().describe("Duration in hours (used when end_time is not given)"),
  note: z.string().optional().describe("Note for this time entry"),
  billable: z.boolean().optional().describe("Billable (default true)"),
};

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
        .enum(["logged", "running", "invoiced"])
        .optional()
        .describe("Filter by status"),
    },
    async (params) => {
      const query = new URLSearchParams();
      query.set("per_page", String(params.per_page));
      query.set("page", String(params.page));
      if (params.client_id) query.set("client_id", params.client_id);
      if (params.project_id) query.set("project_id", params.project_id);
      if (params.status) query.set("status", params.status);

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
            text: JSON.stringify({ tasks, count: tasks.length }, null, 2),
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
      date: z.string().optional().describe("Date of the first time entry (YYYY-MM-DD, local). Used with start_time/end_time/hours"),
      start_time: z.string().optional().describe("Start time HH:MM (24h, local) of the first time entry"),
      end_time: z.string().optional().describe("End time HH:MM (24h, local) of the first time entry"),
      hours: z.number().min(0).optional().describe("Duration in hours of the first time entry (if no end_time)"),
      billable: z.boolean().optional().describe("First time entry billable (default true)"),
    },
    async ({ date, start_time, end_time, hours, billable, ...params }) => {
      const body: Record<string, unknown> = { ...params };
      if (end_time || typeof hours === "number") {
        body.time_log = JSON.stringify([buildEntry({ date, start_time, end_time, hours, billable })]);
      }
      const data = await client.post<{
        data: { id: string; number: string; description: string; rate: number; time_log: string };
      }>("/tasks", body);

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
                time_log: parseTimeLog(data.data.time_log).map(formatEntry),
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
      // Send the current number back, otherwise Invoice Ninja assigns a new one on every save
      const current = await client.get<{ data: { number: string } }>(`/tasks/${task_id}`);
      const data = await client.put<{
        data: { id: string; number: string; description: string };
      }>(`/tasks/${task_id}`, { number: current.data.number, ...params });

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
        data: { number: string; time_log: string; is_running: boolean };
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
      const timeLog = parseTimeLog(current.data.time_log);

      // Add new time entry with start time (Unix timestamp)
      const startTime = Math.floor(Date.now() / 1000);
      timeLog.push([startTime, 0]);

      const data = await client.put<{
        data: { id: string; number: string; is_running: boolean };
      }>(`/tasks/${task_id}`, {
        number: current.data.number,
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
        data: { number: string; time_log: string; is_running: boolean };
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
      const timeLog = parseTimeLog(current.data.time_log);

      // Update last entry with end time
      if (timeLog.length > 0) {
        const lastEntry = timeLog[timeLog.length - 1];
        lastEntry[1] = Math.floor(Date.now() / 1000);
      }

      const data = await client.put<{
        data: { id: string; number: string; is_running: boolean; calculated_hours: number };
      }>(`/tasks/${task_id}`, {
        number: current.data.number,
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
    "Add a time entry to a task. Date and times are in the server's local time zone. Give start_time plus end_time, or start_time plus hours.",
    {
      task_id: z.string().describe("Task ID (hashed string)"),
      ...entrySchema,
    },
    async ({ task_id, ...entry }) => {
      const current = await client.get<{
        data: { number: string; time_log: string };
      }>(`/tasks/${task_id}`);

      const timeLog = parseTimeLog(current.data.time_log);
      const newEntry = buildEntry(entry);
      timeLog.push(newEntry);

      const data = await client.put<{
        data: { id: string; number: string; date: string; calculated_hours: number };
      }>(`/tasks/${task_id}`, {
        number: current.data.number,
        time_log: JSON.stringify(timeLog),
      });

      const formatted = formatEntry(newEntry);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Logged ${formatted.hours} hours to task #${data.data.number}`,
                task_id: data.data.id,
                entry: formatted,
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

  // Show a task's time entries
  server.tool(
    "get_task_time_log",
    "Show a task's time entries in local time, with their index",
    {
      task_id: z.string().describe("Task ID (hashed string)"),
    },
    async ({ task_id }) => {
      const current = await client.get<{ data: { number: string; time_log: string } }>(`/tasks/${task_id}`);
      const entries = parseTimeLog(current.data.time_log).map((e, index) => ({ index, ...formatEntry(e) }));
      return {
        content: [
          { type: "text", text: JSON.stringify({ task_id, number: current.data.number, entries }, null, 2) },
        ],
      };
    }
  );

  // Replace one time entry
  server.tool(
    "update_task_time_entry",
    "Replace one time entry of a task (index from get_task_time_log). Date and times are local.",
    {
      task_id: z.string().describe("Task ID (hashed string)"),
      index: z.number().int().min(0).describe("Index of the entry to replace"),
      ...entrySchema,
    },
    async ({ task_id, index, ...entry }) => {
      const current = await client.get<{ data: { number: string; time_log: string } }>(`/tasks/${task_id}`);
      const timeLog = parseTimeLog(current.data.time_log);
      if (index >= timeLog.length) {
        throw new Error(`Task has ${timeLog.length} entries; index ${index} does not exist`);
      }
      const before = formatEntry(timeLog[index]);
      timeLog[index] = buildEntry({
        ...entry,
        note: entry.note ?? timeLog[index][2] ?? "",
        billable: entry.billable ?? timeLog[index][3] !== false,
      });
      const data = await client.put<{ data: { id: string; number: string; date: string } }>(`/tasks/${task_id}`, {
        number: current.data.number,
        time_log: JSON.stringify(timeLog),
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { success: true, task_id: data.data.id, number: data.data.number, before, after: formatEntry(timeLog[index]) },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Remove one time entry
  server.tool(
    "delete_task_time_entry",
    "Remove one time entry from a task (index from get_task_time_log)",
    {
      task_id: z.string().describe("Task ID (hashed string)"),
      index: z.number().int().min(0).describe("Index of the entry to remove"),
    },
    async ({ task_id, index }) => {
      const current = await client.get<{ data: { number: string; time_log: string } }>(`/tasks/${task_id}`);
      const timeLog = parseTimeLog(current.data.time_log);
      if (index >= timeLog.length) {
        throw new Error(`Task has ${timeLog.length} entries; index ${index} does not exist`);
      }
      const [removed] = timeLog.splice(index, 1);
      const data = await client.put<{ data: { id: string } }>(`/tasks/${task_id}`, {
        number: current.data.number,
        time_log: JSON.stringify(timeLog),
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { success: true, task_id: data.data.id, removed: formatEntry(removed), remaining: timeLog.map(formatEntry) },
              null,
              2
            ),
          },
        ],
      };
    }
  );
}
