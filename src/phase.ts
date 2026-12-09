import type { Phase } from "./i18n.js";

/** The only fields of a thread activity item this app looks at. Item text is never requested. */
export interface ActivityItemLike {
  type: string;
  status?: string | null;
  title?: string | null;
}

/**
 * Tool items carry a short label such as "Read src/app.ts" or "Searched foo in src".
 * Only its leading verb is matched, locally, to pick a generic phase. The label itself
 * never leaves this machine.
 */
const TOOL_VERBS: Array<[RegExp, Phase]> = [
  [/^(read|view|open|list|ls|cat|inspect)/i, "reading"],
  [/^(edit|write|wrote|update|create|patch|apply|replace|insert|delete|remove|rename|move)/i, "editing"],
  [/^(search|grep|glob|find|look)/i, "searching"],
  [/^(run|ran|exec|bash|shell|powershell|command|terminal)/i, "running_command"],
  [/^(fetch|web|browse|navigate|http)/i, "browsing"],
  [/^(agent|task|delegat|spawn|subagent)/i, "delegating"],
];

function toolPhase(title: string | null | undefined): Phase {
  const label = (title ?? "").trim();
  for (const [pattern, phase] of TOOL_VERBS) if (pattern.test(label)) return phase;
  return "using_tools";
}

/** Maps the newest activity item of a running thread to what the agent is doing right now. */
export function phaseFromItem(item: ActivityItemLike | undefined): Phase {
  if (!item) return "working";
  switch (item.type) {
    case "reasoning":
      return "thinking";
    case "user_message":
      // The prompt just landed; the model is about to respond.
      return "thinking";
    case "assistant_message":
      return "writing";
    case "command_execution":
      return "running_command";
    case "file_change":
    case "file_edit":
    case "patch":
      return "editing";
    case "web_search":
      return "browsing";
    case "dynamic_tool":
    case "mcp_tool_call":
    case "tool_call":
      return toolPhase(item.title);
    default:
      return "working";
  }
}
