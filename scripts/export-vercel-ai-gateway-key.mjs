import fs from "node:fs";

const envPath = process.argv[2] ?? ".env.factory";
if (!process.env.GITHUB_ENV) throw new Error("GITHUB_ENV is unavailable.");
if (!fs.existsSync(envPath)) throw new Error("Vercel environment file is missing.");

let apiKey = "";
try {
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  const entry = lines.find((line) => line.startsWith("AI_GATEWAY_API_KEY="));
  if (!entry) throw new Error("AI_GATEWAY_API_KEY is not configured in Vercel Preview.");
  const raw = entry.slice("AI_GATEWAY_API_KEY=".length).trim();
  if (raw.startsWith('"') && raw.endsWith('"')) apiKey = JSON.parse(raw);
  else if (raw.startsWith("'") && raw.endsWith("'")) apiKey = raw.slice(1, -1);
  else apiKey = raw;
  if (!apiKey || /[\r\n]/.test(apiKey)) throw new Error("AI_GATEWAY_API_KEY is empty or malformed.");
  fs.appendFileSync(
    process.env.GITHUB_ENV,
    `AI_GATEWAY_API_KEY<<MERKORA_AI_GATEWAY_KEY\n${apiKey}\nMERKORA_AI_GATEWAY_KEY\n`,
    { mode: 0o600 },
  );
  console.log("AI Gateway credential loaded from Vercel Preview without printing its value.");
} finally {
  apiKey = "";
  fs.rmSync(envPath, { force: true });
}
