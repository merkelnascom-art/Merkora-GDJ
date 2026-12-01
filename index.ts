import { generateText } from "ai";

async function main() {
  const { text } = await generateText({
    model: "google/gemini-2.5-flash-lite",
    prompt:
      "Invent a completely new holiday. Give it a memorable name, explain what it celebrates, and describe its traditions, foods, decorations, and how people observe it.",
  });

  // Print only the generated answer; never print environment variables or secrets.
  process.stdout.write(`${text}\n`);
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : "An unknown error occurred.";
  process.stderr.write(`AI Gateway example failed: ${message}\n`);
  process.exitCode = 1;
});
