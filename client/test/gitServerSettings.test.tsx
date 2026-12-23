/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GitServerForm } from "../src/components/GitServerForm";
import { ApiError, api } from "../src/api";
import { githubSyncStatusCopy, syncConflictText, syncRepoName } from "../src/lib/githubSyncStatus";

let root: Root | null = null;
const errors: unknown[] = [];

beforeEach(async () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const run = async (action: () => Promise<void>) => action().catch((err: unknown) => void errors.push(err));
  await act(async () =>
    root?.render(
      <MemoryRouter>
        <GitServerForm busy={false} run={run} />
      </MemoryRouter>,
    ),
  );
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  errors.length = 0;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function field(label: string): HTMLInputElement | HTMLSelectElement {
  const found = [...document.querySelectorAll("label")].find((item) => item.textContent?.startsWith(label));
  return document.getElementById(found?.htmlFor ?? "") as HTMLInputElement;
}

async function set(label: string, value: string) {
  const target = field(label);
  const proto = target.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(target, value);
    target.dispatchEvent(new Event(target.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
}

const press = (label: string) =>
  act(async () => [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === label)?.click());

describe("another Git server in Settings", () => {
  it("sends the token once and clears it from the page", async () => {
    const send = vi.spyOn(api, "connectGitServer").mockResolvedValue({} as never);
    await set("Repository address", " https://git.example.com/team/a.git ");
    await set("User name", "casey");
    await set("Access token", "secret-token");
    expect((field("Access token") as HTMLInputElement).type).toBe("password");
    await press("Sign in");
    expect(send).toHaveBeenCalledWith({
      url: "https://git.example.com/team/a.git",
      branch: "",
      signIn: "token",
      username: "casey",
      token: "secret-token",
      allowHttp: false,
    });
    expect(field("Access token").value).toBe("");
  });

  it("asks for a client ID, and no token, for company sign-in", async () => {
    const send = vi.spyOn(api, "connectGitServer").mockResolvedValue({} as never);
    await set("Repository address", "https://git.example.com/team/a.git");
    await set("Access token", "typed-first");
    await set("Sign in with", "gitlab");
    expect(document.body.textContent).not.toContain("User name");
    await set("Client ID", "company-app-id");
    await press("Sign in");
    expect(send.mock.calls[0]?.[0]).toEqual({
      url: "https://git.example.com/team/a.git",
      branch: "",
      signIn: "gitlab",
      clientId: "company-app-id",
      allowHttp: false,
    });
  });

  it("asks before it uses an unencrypted address", async () => {
    const send = vi.spyOn(api, "connectGitServer").mockRejectedValue(new ApiError(400, { error: "unencrypted", code: "insecure_http" }));
    await set("Repository address", "http://git.example.com/a.git");
    await set("Access token", "secret-token");
    await press("Sign in");
    expect(document.querySelector("[role='alertdialog'], [role='dialog']")?.textContent).toContain("travel unencrypted");
    await press("Cancel");
    expect(send).toHaveBeenCalledTimes(1);
    expect(errors).toEqual([]);
    send.mockResolvedValue({} as never);
    send.mockRejectedValueOnce(new ApiError(400, { error: "unencrypted", code: "insecure_http" }));
    await press("Sign in");
    await press("Use http:// anyway");
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ allowHttp: true }));
  });

  it("names the server instead of GitHub", () => {
    const base = { enabled: true, login: "casey", tokenSource: "file" as const, repo: { owner: "", name: "diagrams" }, error: null, device: null, place: "git.example.com" };
    expect(syncRepoName({ owner: "team/net", name: "a" })).toBe("team/net/a");
    expect(githubSyncStatusCopy(base).label).toBe("Connected to diagrams");
    expect(githubSyncStatusCopy({ ...base, enabled: false }).label).toBe("Signed in as casey");
    expect(syncConflictText({ reason: "remote_deleted", locked: false }, "git.example.com")).toContain("deleted on git.example.com");
  });
});
