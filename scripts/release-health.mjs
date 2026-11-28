import { execFileSync } from "node:child_process";

const { GH_REPO, RELEASE_RUN_ID, RESEND_API_KEY, RELEASE_ALERT_FROM, RELEASE_ALERT_TO } = process.env;
const runs = JSON.parse(execFileSync("gh", ["run", "list", "--workflow", "release.yml", "--branch", "main",
  "--status", "completed", "--limit", "4", "--json", "databaseId,conclusion,url"], { encoding: "utf8" }));

const [latest, ...previous] = runs;
if (String(latest?.databaseId) === RELEASE_RUN_ID &&
    [latest, previous[0], previous[1]].every((run) => run?.conclusion === "failure") &&
    previous[2]?.conclusion !== "failure") {
  if (!RESEND_API_KEY || !RELEASE_ALERT_FROM || !RELEASE_ALERT_TO) {
    throw new Error("Set RELEASE_ALERT_FROM to a verified Resend sender and configure the key and recipient secrets");
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `${GH_REPO}/release-failure/${RELEASE_RUN_ID}`,
    },
    body: JSON.stringify({
      from: RELEASE_ALERT_FROM,
      to: [RELEASE_ALERT_TO],
      subject: `[${GH_REPO}] Release failed three times in a row`,
      text: [latest, ...previous.slice(0, 2)].map((run) => run.url).join("\n"),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Resend returned HTTP ${response.status}`);
}
