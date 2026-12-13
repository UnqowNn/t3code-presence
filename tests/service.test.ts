import { describe, expect, it } from "vitest";
import { isEphemeralInstall } from "../src/autostart.js";
import { backgroundArgs } from "../src/service.js";

describe("backgroundArgs", () => {
  it("starts the same hidden daemon that autostart runs at sign-in", () => {
    expect(backgroundArgs("/opt/x/dist/cli.js")).toEqual(["/opt/x/dist/cli.js", "start", "--background"]);
  });
});

describe("isEphemeralInstall", () => {
  it("recognises the npx cache on every platform", () => {
    expect(isEphemeralInstall("C:\\Users\\a\\AppData\\Local\\npm-cache\\_npx\\abc\\node_modules\\t3code-presence\\dist\\cli.js")).toBe(true);
    expect(isEphemeralInstall("/home/a/.npm/_npx/abc/node_modules/t3code-presence/dist/cli.js")).toBe(true);
  });

  it("treats a global install as stable", () => {
    expect(isEphemeralInstall("C:\\Users\\a\\AppData\\Roaming\\npm\\node_modules\\t3code-presence\\dist\\cli.js")).toBe(false);
    expect(isEphemeralInstall("/usr/local/lib/node_modules/t3code-presence/dist/cli.js")).toBe(false);
  });
});
