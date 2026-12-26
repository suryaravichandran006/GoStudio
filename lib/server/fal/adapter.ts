import "server-only";
import {
  AgentProtocolError,
  AgentRequestError,
  type AgentAnswer,
  type AgentArtifact,
  type AgentGenerationSummary,
  type AgentPlanBlock,
  type AgentPlanUpdate,
  type AgentRequest,
  type AgentRequestOptions,
  type AgentResponseView,
  type AgentStreamOptions,
} from "@fal-ai/client";
import type { AgentModelOptionDTO } from "@/lib/shared/contracts";
import { AppError, sanitizeErrorText } from "../errors";
import { getServerFalClient } from "./client";

export interface FalAgentAdapter {
  createResponse(request: AgentRequest, options?: AgentRequestOptions): Promise<AgentResponseView>;
  retrieveResponse(responseId: string, options?: AgentRequestOptions): Promise<AgentResponseView>;
  streamResponse(responseId: string, options?: AgentStreamOptions): AsyncIterable<AgentResponseView>;
  answerResponse(
    responseId: string,
    input: { input_request_id: string; answer: AgentAnswer },
    options?: AgentRequestOptions,
  ): Promise<AgentResponseView>;
  cancelResponse(responseId: string, options?: AgentRequestOptions): Promise<AgentResponseView>;
  retrieveArtifact(artifactId: string, revision?: 1): Promise<AgentArtifact>;
  uploadFile(file: Blob): Promise<string>;
  listAgentModels?(): Promise<AgentModelOptionDTO[]>;
  selectFinalArtifacts?(
    responseId: string,
    input: { artifact_ids: string[]; expected_sequence_number: number },
  ): Promise<AgentResponseView>;
  updatePlan?(planId: string, change: AgentPlanUpdate): Promise<AgentPlanBlock>;
  runPlan?(planId: string, input: { conversation: string; expected_revision: number }): Promise<AgentResponseView>;
  getGenerationSummary?(conversationId: string): Promise<AgentGenerationSummary>;
  deleteConversation?(conversationId: string): Promise<{ id: string; deleted: boolean }>;
}

/**
 * Translates SDK/network exceptions into sanitized AppError values.
 */
export function translateProviderError(err: unknown): {
  appError: AppError;
  definitive: boolean;
  providerResponseId?: string;
  statusCode?: number;
} {
  if (err instanceof AppError) {
    return { appError: err, definitive: err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429 };
  }

  if (err instanceof AgentProtocolError) {
    return {
      definitive: false,
      appError: new AppError({
        status: 502,
        code: "PROVIDER_PROTOCOL_ERROR",
        message: "Received an unexpected response format from the generation service.",
        retryable: true,
        recoverable: true,
      }),
    };
  }

  if (err instanceof AgentRequestError) {
    const status = err.status;
    if (status === 402) {
      return {
        definitive: true, statusCode: status, providerResponseId: err.responseId,
        appError: new AppError({ status: 402, code: "PROVIDER_BILLING", message: "Generation is unavailable. Ask the studio owner to check fal credits and spending limits." }),
      };
    }
    if (status === 401 || status === 403) {
      const restricted = /account.{0,25}(locked|restricted|suspended|disabled)/i.test(err.message);
      const invalid = /invalid (api |access )?key|invalid credentials|expired (api )?key/i.test(err.message);
      const permission = /permission|insufficient scope|missing scope/i.test(err.message);
      const [code, message] = restricted
        ? ["PROVIDER_ACCOUNT_LOCKED", "The fal account is restricted. Ask the studio owner to restore access."]
        : invalid || status === 401
          ? ["PROVIDER_INVALID_CREDENTIALS", "fal could not verify the studio key. Ask the owner to check or replace it."]
          : permission
            ? ["PROVIDER_PERMISSION_DENIED", "The studio key needs additional permissions. Ask the owner to check Agent access."]
            : ["PROVIDER_AUTH_ERROR", "fal denied access. Ask the owner to check the account and key permissions."];
      return {
        definitive: true, statusCode: status, providerResponseId: err.responseId,
        appError: new AppError({ status: 503, code, message }),
      };
    }
    if (status === 404) {
      return {
        definitive: true,
        statusCode: status,
        providerResponseId: err.responseId,
        appError: new AppError({
          status: 404,
          code: "PROVIDER_NOT_FOUND",
          message: "This generation is no longer available from the provider.",
          retryable: false,
          recoverable: false,
        }),
      };
    }
    if (status === 409) {
      return {
        definitive: false,
        statusCode: status,
        providerResponseId: err.responseId,
        appError: new AppError({
          status: 409,
          code: "PROVIDER_CONFLICT",
          message: "This request conflicted with an in-progress update. Reconnect to check its latest state.",
          retryable: false,
          recoverable: true,
        }),
      };
    }
    if (status === 429) {
      return {
        definitive: false,
        statusCode: status,
        providerResponseId: err.responseId,
        appError: new AppError({
          status: 429,
          code: "PROVIDER_RATE_LIMITED",
          message: "The generation service is temporarily rate-limited. Wait a moment before retrying.",
          retryable: true,
          recoverable: true,
        }),
      };
    }
    if (status === 400 || status === 422) {
      return {
        definitive: true,
        statusCode: status,
        providerResponseId: err.responseId,
        appError: new AppError({
          status: 422,
          code: "PROVIDER_REJECTED",
          message: sanitizeErrorText(err.message, "The request could not be accepted by the generation service."),
          retryable: false,
          recoverable: false,
        }),
      };
    }
    return {
      definitive: false,
      statusCode: status,
      providerResponseId: err.responseId,
      appError: new AppError({
        status: 503,
        code: "PROVIDER_UNAVAILABLE",
        message: "Couldn't reach the generation service. Your request may still be running — reconnect first.",
        retryable: true,
        recoverable: true,
      }),
    };
  }

  return {
    definitive: false,
    appError: new AppError({
      status: 503,
      code: "PROVIDER_UNAVAILABLE",
      message: "Couldn't reach the generation service. Your request may still be running — reconnect first.",
      retryable: true,
      recoverable: true,
    }),
  };
}

export function createRealFalAgentAdapter(): FalAgentAdapter {
  return {
    createResponse(request, options) {
      return getServerFalClient().agent.responses.create(request, options);
    },
    retrieveResponse(responseId, options) {
      return getServerFalClient().agent.responses.retrieve(responseId, options);
    },
    streamResponse(responseId, options) {
      return getServerFalClient().agent.responses.stream(responseId, options);
    },
    answerResponse(responseId, input, options) {
      return getServerFalClient().agent.responses.answer(responseId, input, options);
    },
    cancelResponse(responseId, options) {
      return getServerFalClient().agent.responses.cancel(responseId, options);
    },
    retrieveArtifact(artifactId, revision) {
      return getServerFalClient().agent.artifacts.retrieve(artifactId, revision ? { revision } : undefined);
    },
    uploadFile(file) {
      return getServerFalClient().storage.upload(file, {
        lifecycle: { expiresIn: "1d" },
      });
    },
    listAgentModels() {
      return getServerFalClient().agent.models.listAgentModels();
    },
    selectFinalArtifacts(responseId, input) {
      return getServerFalClient().agent.responses.selectFinalArtifacts(responseId, input);
    },
    updatePlan(planId, change) {
      return getServerFalClient().agent.plans.update(planId, change);
    },
    runPlan(planId, input) {
      return getServerFalClient().agent.plans.run(planId, input);
    },
    getGenerationSummary(conversationId) {
      return getServerFalClient().agent.conversations.generationSummary(conversationId);
    },
    deleteConversation(conversationId) {
      return getServerFalClient().agent.conversations.delete(conversationId);
    },
  };
}

let testAdapterOverride: FalAgentAdapter | null = null;

export function getFalAgentAdapter(): FalAgentAdapter {
  // Test double injection is ONLY available inside Vitest/test code via direct import,
  // never selectable via HTTP request, query param, or production config.
  if (testAdapterOverride && process.env.NODE_ENV === "test") {
    return testAdapterOverride;
  }
  return createRealFalAgentAdapter();
}

export function setFalAgentAdapterForTests(adapter: FalAgentAdapter | null): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("setFalAgentAdapterForTests may only be used in tests.");
  }
  testAdapterOverride = adapter;
}
