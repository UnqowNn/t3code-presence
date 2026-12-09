export type Lang = "en" | "tr";

export type Phase =
  | "starting"
  | "queued"
  | "thinking"
  | "reading"
  | "editing"
  | "running_command"
  | "searching"
  | "browsing"
  | "delegating"
  | "using_tools"
  | "writing"
  | "working"
  | "waiting_approval"
  | "waiting_input"
  | "idle";

export interface Strings {
  phase: Record<Phase, string>;
  lastUsed: (model: string) => string;
  moreRunning: (count: number) => string;
  via: (model: string, provider: string) => string;
  appIdle: string;
  /** Appended to the phase while another thread runs alongside. */
  parallel: string;
}

const en: Strings = {
  phase: {
    starting: "Starting up",
    queued: "Queued",
    thinking: "Thinking",
    reading: "Reading files",
    editing: "Editing code",
    running_command: "Running commands",
    searching: "Searching the codebase",
    browsing: "Researching the web",
    delegating: "Delegating to subagents",
    using_tools: "Using tools",
    writing: "Writing a response",
    working: "Working",
    waiting_approval: "Waiting for approval",
    waiting_input: "Waiting for input",
    idle: "Idle",
  },
  lastUsed: (model) => `Last used ${model}`,
  moreRunning: (count) => `+${count} more running`,
  via: (model, provider) => `${model} via ${provider}`,
  appIdle: "T3 Code",
  parallel: "Parallel",
};

const tr: Strings = {
  phase: {
    starting: "Başlatılıyor",
    queued: "Sırada",
    thinking: "Düşünüyor",
    reading: "Dosyaları okuyor",
    editing: "Kod düzenliyor",
    running_command: "Komut çalıştırıyor",
    searching: "Kod tabanında arıyor",
    browsing: "Web'de araştırıyor",
    delegating: "Alt ajanlara görev veriyor",
    using_tools: "Araç kullanıyor",
    writing: "Yanıt yazıyor",
    working: "Çalışıyor",
    waiting_approval: "Onay bekliyor",
    waiting_input: "Yanıt bekliyor",
    idle: "Boşta",
  },
  lastUsed: (model) => `Son model: ${model}`,
  moreRunning: (count) => `+${count} paralel görev`,
  via: (model, provider) => `${model} · ${provider}`,
  appIdle: "T3 Code",
  parallel: "Paralel",
};

export function strings(lang: Lang): Strings {
  return lang === "tr" ? tr : en;
}
