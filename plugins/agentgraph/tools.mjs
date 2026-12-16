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
      "Read local project memory. widget or show returns a compact link, dashboard a full project link, overview a cross-project directory link without registering a project. For open requests use open_in_codex in the right panel.",
    inputSchema: schema({
      ...base,
      view: {
        enum: "summary ready open mine critical search history heartbeat widget dashboard show overview".split(
          " ",
        ),
        type: "string",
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
      "Initialize and batch patch project tasks. Use unique id on create, version on edits. claim:true takes lease. done requires evidence. Use source user for explicit requirements.",
    inputSchema: {
      ...schema({
        ...base,
        name: str,
        goal: str,
        parentAgent: str,
        changes: {
          type: "array",
          items: schema({
            ...Object.fromEntries(fields.map((k) => [k, str])),
            id: str,
            version: int,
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
