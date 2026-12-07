// @ts-check
// Is the hourly media check due? The workflow runs every 15 minutes (cron-job.org at :00, :15,
// :30, :45, GitHub backup at :40); the media feeds are read only on the first run of each hour (UTC minute < 15) or when
// forced. Writes due=true|false to the step outputs.
import { appendFileSync } from "node:fs";
const due = process.env.FORCE === "true" || new Date().getUTCMinutes() < 15;
console.log(due ? "media check due" : "media check not due (runs once an hour)");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `due=${due}\n`);
