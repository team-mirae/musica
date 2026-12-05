import { EXAMPLES, TEMPLATES } from "@musica/format";
import { beforeEach, describe, expect, it } from "vitest";
import { normalizePassphrase, sessionKey } from "./passphrase";
import { agentEdit, createSession, endSession, readSession, resolveProposal, rotateSession, saveSource, SessionError, setAgentDirect } from "./sessions";
import { MemoryStore, setStoreForTests } from "./store";

const piano = TEMPLATES[0]!.source;
const write = (text: string) => [{ op: "write" as const, text }];

beforeEach(() => setStoreForTests(new MemoryStore()));

describe("passphrases", () => {
  it("are seven words and normalise what people type", async () => {
    const { passphrase } = await createSession(piano);
    expect(passphrase.split("-")).toHaveLength(7);
    expect(normalizePassphrase(passphrase.toUpperCase().replace(/-/g, " "))).toBe(passphrase);
    expect(normalizePassphrase("too-short")).toBeNull();
  });

  it("are stored only as a hash", () => {
    expect(sessionKey("a-b-c")).toMatch(/^[0-9a-f]{64}$/);
    expect(sessionKey("a-b-c")).not.toContain("a-b-c");
  });
});

describe("sessions", () => {
  it("rejects invalid scores", async () => {
    await expect(createSession("not a score")).rejects.toBeInstanceOf(SessionError);
  });

  it("turns agent edits into proposals by default, applied on accept", async () => {
    const { passphrase: p } = await createSession(piano);
    const r = await agentEdit(p, write("1 rh: c5/1"), "melody");
    expect(r.applied).toBe(false);
    expect((await readSession(p)).doc.proposals).toHaveLength(1);
    await resolveProposal(p, r.proposalId!, true);
    const { doc } = await readSession(p);
    expect(doc.source).toContain("1 rh: c5/1");
    expect(doc.version).toBe(2);
    expect(doc.proposals).toHaveLength(0);
  });

  it("applies agent edits directly when allowed", async () => {
    const { passphrase: p } = await createSession(piano);
    await setAgentDirect(p, true);
    const r = await agentEdit(p, write("2 lh: c3/1"), "bass");
    expect(r.applied).toBe(true);
    expect((await readSession(p)).doc.source).toContain("2 lh: c3/1");
  });

  it("rejects edits that would break the score, with the reason", async () => {
    const { passphrase: p } = await createSession(piano);
    await expect(agentEdit(p, write("1 rh: c5/4"), "bad")).rejects.toThrow(/add up/);
  });

  it("refuses stale writes", async () => {
    const { passphrase: p } = await createSession(piano);
    await saveSource(p, EXAMPLES[1]!.source, 1);
    await expect(saveSource(p, piano, 1)).rejects.toMatchObject({ status: 409 });
    await expect(agentEdit(p, write("1 rh: c5/2."), "x", 1)).rejects.toMatchObject({ status: 409 });
  });

  it("rotates and ends", async () => {
    const { passphrase: p } = await createSession(piano);
    const q = await rotateSession(p);
    await expect(readSession(p)).rejects.toMatchObject({ status: 404 });
    expect((await readSession(q)).doc.source).toBe(piano);
    await endSession(q);
    await expect(readSession(q)).rejects.toMatchObject({ status: 404 });
  });

  it("caps pending proposals", async () => {
    const { passphrase: p } = await createSession(piano);
    for (let i = 0; i < 20; i++) await agentEdit(p, write("1 rh: c5/1"), `${i}`);
    await expect(agentEdit(p, write("1 rh: c5/1"), "21")).rejects.toMatchObject({ status: 429 });
  });
});
