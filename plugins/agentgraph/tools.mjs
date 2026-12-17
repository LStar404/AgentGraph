import { fields, states } from "./graph.mjs";
const str = { type: "string" },
  int = { type: "integer", minimum: 0 };
const schema = (properties) => ({
  type: "object",
  properties,
  additionalProperties: false,
});
const base = {
  path: { ...str, description: "Absolute workspace path" },
  agent: {
    ...str,
    description: "Unique actor if no thread ID or separate subagent",
  },
};
export const tools = [
  {
    name: "graph_read",
    description:
      "Default: compact handoff with blockers and acceptance. Read id for details, handoff for a page of dependencies and checkpoints, summary for history. dashboard/widget/overview return links for open_in_codex.",
    inputSchema: schema({
      ...base,
      view: {
        enum: "focus handoff check summary ready open mine critical search history heartbeat widget dashboard show overview".split(
          " ",
        ),
        type: "string",
      },
      targets: {
        type: "array",
        items: str,
        description:
          "handoff: fetch these IDs in order. check: report these leaves with full prerequisite checks.",
      },
      candidates: {
        type: "array",
        items: str,
        description:
          "check: preview leaf IDs without accepting them. Omit for review tasks with evidence.",
      },
      id: str,
      search: str,
      limit: int,
      offset: int,
      before: int,
      depth: int,
    }),
  },
  {
    name: "graph_update",
    description:
      "Initialize and batch patch project tasks. New: id and title. Edits: id and version from the last read or matching ids[i], versions[i]. claim:true takes lease. Use review for outstanding checks. done needs evidence and records task progress only. Use source user for explicit requirements.",
    inputSchema: {
      ...schema({
        ...base,
        name: str,
        goal: str,
        parentAgent: str,
        expectedCount: {
          type: "integer",
          minimum: 1,
          maximum: 5000,
          description:
            "Optional independent count of distinct task IDs. Reject incomplete or duplicate batches.",
        },
        changes: {
          type: "array",
          items: schema({
            ...Object.fromEntries(fields.map((k) => [k, str])),
            id: str,
            version: {
              ...int,
              description: "Required per edit. Omit on create.",
            },
            state: { type: "string", enum: states },
            reason: str,
            claim: { type: "boolean" },
            mergeInto: str,
            deps: { type: "array", items: str },
            weight: { type: "number" },
          }),
        },
      }),
      required: ["changes"],
    },
  },
];
