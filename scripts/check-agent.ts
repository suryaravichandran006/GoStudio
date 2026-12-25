import { AgentRequestError, createFalClient } from "@fal-ai/client";

// Read-only credential check. Never create a conversation, upload or run a model.
async function checkAgent() {
  const credentials = process.env.FAL_KEY?.trim();
  if (!credentials) throw new Error("Missing key");
  const client = createFalClient({ credentials });
  const models = await client.agent.models.listAgentModels({ timeoutMs: 15000 });
  if (!Array.isArray(models)) throw new Error("Unexpected response");
  console.log("The fal Agent model list is accessible. No generation was requested.");
}

checkAgent().catch((error: unknown) => {
  const status = error instanceof AgentRequestError ? error.status : undefined;
  console.error(!process.env.FAL_KEY?.trim() ? "Set FAL_KEY in .env.local." :
    error instanceof AgentRequestError && status === 403 && /account is locked/i.test(error.message)
      ? "fal returned HTTP 403. Account is locked. Resolve the account restriction with fal before testing generation."
      : status ? `Agent model list returned HTTP ${status}. Check API access and the AGENT permission preset.` :
      "Agent model list unavailable. Check connectivity and SDK compatibility.");
  process.exitCode = 1;
});
