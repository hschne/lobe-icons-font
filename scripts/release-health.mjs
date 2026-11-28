import { execFileSync } from "node:child_process";

const TITLE = "Release health: icon updates need attention";
const FAILURE = new Set(["failure", "timed_out", "startup_failure", "action_required"]);

function gh(...args) {
  return execFileSync("gh", args, { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 }).trim();
}

async function email(issue, kind, text) {
  const { GH_REPO, RESEND_API_KEY, RELEASE_ALERT_FROM, RELEASE_ALERT_TO } = process.env;
  if (!RESEND_API_KEY || !RELEASE_ALERT_FROM || !RELEASE_ALERT_TO) {
    throw new Error("Set RESEND_API_KEY, RELEASE_ALERT_TO, and RELEASE_ALERT_FROM before sending release alerts");
  }
  const result = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `${GH_REPO}/release-health/${issue.number}/${kind}`,
    },
    body: JSON.stringify({
      from: RELEASE_ALERT_FROM,
      to: [RELEASE_ALERT_TO],
      subject: `[${GH_REPO}] ${kind === "alert" ? "Release needs attention" : "Release recovered"}`,
      text: `${text}\n\n${issue.html_url}`,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!result.ok) throw new Error(`Resend returned HTTP ${result.status}`);
}

const repo = process.env.GH_REPO;
const runs = JSON.parse(gh("run", "list", "--workflow", "release.yml", "--branch", "main",
  "--status", "completed", "--limit", "2", "--json", "attempt,conclusion,url"));
const [latest, previous] = runs;
const repeatedFailure = FAILURE.has(latest?.conclusion) &&
  (latest.attempt > 1 || FAILURE.has(previous?.conclusion));

const issues = JSON.parse(gh("api", `repos/${repo}/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100`));
let issue = issues.find(({ title, user }) => title === TITLE && user?.login === "github-actions[bot]");
if (repeatedFailure && !issue) {
  issue = JSON.parse(gh("api", `repos/${repo}/issues`, "-f", `title=${TITLE}`,
    "-f", `body=Release failed again: ${latest.url}`));
}

if (issue && repeatedFailure && !issue.body.includes("<!-- alert-sent -->")) {
  await email(issue, "alert", issue.body);
  gh("api", "-X", "PATCH", `repos/${repo}/issues/${issue.number}`, "-f", `body=${issue.body}\n\n<!-- alert-sent -->`);
} else if (issue && latest?.conclusion === "success") {
  const release = JSON.parse(gh("release", "view", "--json", "publishedAt,url"));
  // release.yml publishes the font only after deploying Pages.
  if (Date.parse(release.publishedAt) > Date.parse(issue.created_at)) {
    if (issue.body.includes("<!-- alert-sent -->")) {
      await email(issue, "recovery", `The font shipped and Pages deployed: ${release.url}`);
    }
    gh("api", "-X", "PATCH", `repos/${repo}/issues/${issue.number}`, "-f", "state=closed",
      "-f", `body=${issue.body}\n\nRecovered: ${release.url}`);
  }
}
