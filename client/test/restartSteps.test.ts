import { describe, expect, it } from "vitest";
import { composeSettings, nodeStart, runSettings } from "../src/lib/restartSteps";

describe("restart steps", () => {
  it("fills in names, addresses, and the port for each way to start", () => {
    const names = ["nerdgram.example", "fd00::1"];
    const origins = "https://nerdgram.example:8787,https://[fd00::1]:8787";
    expect(nodeStart("bash", names, "8787").command).toBe(`NERDGRAM_ALLOWED_HOSTS="nerdgram.example,fd00::1" \\\nNERDGRAM_CORS_ORIGINS="${origins}" \\\nnpm start`);
    expect(nodeStart("powershell", names, "8787").command).toBe(`$env:NERDGRAM_ALLOWED_HOSTS = "nerdgram.example,fd00::1"\n$env:NERDGRAM_CORS_ORIGINS = "${origins}"\nnpm start`);
    expect(composeSettings(names, "8787")!.command).toBe(`NERDGRAM_ALLOWED_HOSTS=nerdgram.example,fd00::1\nNERDGRAM_CORS_ORIGINS=${origins}`);
    expect(runSettings(["a.example"], "")!.command).toBe('-e "NERDGRAM_ALLOWED_HOSTS=a.example" -e "NERDGRAM_CORS_ORIGINS=https://a.example"');
  });

  it("is a plain start without names, and never pastes an unsafe one", () => {
    expect(nodeStart("bash", [], "8787").command).toBe("npm start");
    expect(nodeStart("bash", ["$(id)"], "8787").command).toBe("npm start");
    expect(composeSettings(["a b"], "8787")).toBeNull();
    expect(nodeStart("powershell", [], "", true).command).toBe("Remove-Item Env:NERDGRAM_HTTPS\nnpm start");
  });
});
