import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const DAY = 24 * 60 * 60 * 1000;
const TITLE = "Release health: icon updates need attention";
const FAILURE = new Set(["failure", "timed_out", "startup_failure", "action_required"]);

export function releaseProblem(runs, blocked, overdue, now = Date.now()) {
  if (runs[0]?.failed && (runs[0].attempt > 1 || runs[1]?.failed)) {
    return `Publishing or deploying failed again: ${runs[0].url}`;
  }
  if (blocked && now - Date.parse(blocked.createdAt) >= DAY) {
    return `An SVG update PR is still blocked: ${blocked.url}`;
  }
  if (overdue && now - Date.parse(overdue.mergedAt) >= DAY * 2) {
    return `A merged SVG update has not been released: ${overdue.url}`;
  }
  return null;
}

export function incidentAction(issue, problem, publishedAt) {
  if (!issue) return problem ? "open" : null;
  if (!issue.alerted) return problem ? "alert" : "dismiss";
  if (!problem && publishedAt && Date.parse(publishedAt) > Date.parse(issue.createdAt)) {
    return "recover";
  }
  return null;
}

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
      text: `${text}\n\n${issue.url}`,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!result.ok) throw new Error(`Resend returned HTTP ${result.status}`);
}

async function main() {
  const repo = process.env.GH_REPO;
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const prs = ["--author", "app/dependabot", "--base", "main", "--limit", "50"];
  const svgPr = (pr) => pr.title.includes("@lobehub/icons-static-svg");
  const openPrs = JSON.parse(gh("pr", "list", ...prs, "--json", "title,createdAt,url,statusCheckRollup"));
  const blocked = openPrs.filter(svgPr).find((pr) => pr.statusCheckRollup.some(
    (check) => check.name === "check" && FAILURE.has(check.conclusion?.toLowerCase()),
  ));
  const history = JSON.parse(gh("run", "list", "--workflow", "release.yml", "--branch", "main",
    "--status", "completed", "--limit", "30", "--json", "attempt,conclusion,databaseId,url"));
  const release = JSON.parse(gh("release", "list", "--limit", "10", "--json", "tagName,isDraft,publishedAt"))
    .find(({ tagName, isDraft }) => tagName === `v${pkg.version}` && !isDraft);
  // release.yml creates the release only after deploying Pages.
  let publishedAt = release?.publishedAt;
  let publishedUrl = release && `https://github.com/${repo}/releases/tag/${release.tagName}`;
  const runs = [];
  for (const run of history) {
    const jobs = JSON.parse(gh("run", "view", String(run.databaseId), "--attempt", String(run.attempt), "--json", "jobs")).jobs;
    if (jobs.some(({ name }) => name === "detect")) break; // Old release workflow.
    const steps = jobs.find(({ name }) => name === "publish")?.steps ?? [];
    const publish = steps.find(({ name }) => name === "Publish font release");
    if (run.conclusion === "success" && publish?.conclusion === "success") {
      publishedAt = publish.completedAt;
      publishedUrl = run.url;
      break;
    }
    // A successful docs-only run or no-op does not reset the release failure count.
    if (FAILURE.has(run.conclusion)) runs.push({ ...run, failed: true });
    if (runs.length === 2) break;
  }
  const merged = JSON.parse(gh("pr", "list", ...prs, "--state", "merged", "--json", "title,mergedAt,url"))
    .filter(svgPr).sort((left, right) => right.mergedAt.localeCompare(left.mergedAt))[0];
  const overdue = merged && (pkg.releasedSvgVersion !== pkg.dependencies["@lobehub/icons-static-svg"] ||
    !publishedAt || Date.parse(publishedAt) < Date.parse(merged.mergedAt)) ? merged : null;
  const problem = releaseProblem(runs, blocked, overdue);

  const issues = JSON.parse(gh("api", `repos/${repo}/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100`));
  let issue = issues.find((issue) => issue.title === TITLE && issue.user?.login === "github-actions[bot]");
  if (issue) {
    issue = {
      ...issue,
      url: issue.html_url,
      createdAt: issue.created_at,
      alerted: issue.body?.includes("<!-- alert-sent -->"),
    };
  }
  let action = incidentAction(issue, problem, publishedAt);
  if (action === "open") {
    const created = JSON.parse(gh("api", `repos/${repo}/issues`, "-f", `title=${TITLE}`, "-f", `body=${problem}`));
    issue = { number: created.number, url: created.html_url, body: created.body };
    action = "alert";
  }
  if (action === "alert") {
    await email(issue, "alert", issue.body);
    gh("api", "-X", "PATCH", `repos/${repo}/issues/${issue.number}`, "-f", `body=${issue.body}\n\n<!-- alert-sent -->`);
  } else if (action === "recover") {
    await email(issue, "recovery", `The font was published and the docs deployed: ${publishedUrl}`);
    gh("api", "-X", "PATCH", `repos/${repo}/issues/${issue.number}`, "-f", "state=closed",
      "-f", `body=${issue.body}\n\nRecovered: ${publishedUrl}`);
  } else if (action === "dismiss") {
    gh("api", "-X", "PATCH", `repos/${repo}/issues/${issue.number}`, "-f", "state=closed");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
