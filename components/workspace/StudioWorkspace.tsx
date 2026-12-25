"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUpRight, AlertTriangle, Menu, Plus, Sparkles, Link2, Image as ImageIcon } from "lucide-react";
import type {
  AnswerInputPayload,
  ArtifactDTO,
  ConversationDetailDTO,
  ConversationSummaryDTO,
  ResponseSnapshotDTO,
  SessionStatusDTO,
} from "@/lib/shared/contracts";
import { isActiveStatus, isTerminalStatus, STARTER_PROMPTS } from "@/lib/shared/presentation";
import { ALLOWED_IMAGE_MIME_TYPES, MAX_ATTACHMENTS } from "@/lib/shared/validation";
import {
  answerResponseInput,
  cancelResponse,
  ClientApiError,
  createConversation,
  ensureSession,
  fetchConversation,
  listConversations,
  observeResponseStream,
  recoverResponse,
  refreshArtifact,
  retrieveResponse,
  sendMessage,
  updateConversation,
  uploadReferenceImage,
} from "@/lib/client/api";
import { BrandMark } from "@/components/primitives/BrandMark";
import { HistorySidebar } from "@/components/workspace/HistorySidebar";
import { AccessGateModal } from "@/components/workspace/AccessGateModal";
import { Composer, type DraftAttachment } from "@/components/composer/Composer";
import { ArtifactCard } from "@/components/media/ArtifactCard";
import { ArtifactModal } from "@/components/media/ArtifactModal";
import { ActivityIndicator } from "@/components/conversation/ActivityIndicator";
import { PendingInputCard } from "@/components/conversation/PendingInputCard";

interface StudioWorkspaceProps {
  initialConversationId?: string | null;
}

export function StudioWorkspace({ initialConversationId = null }: StudioWorkspaceProps) {
  const router = useRouter();
  const [session, setSession] = useState<SessionStatusDTO | null>(null);
  const [conversations, setConversations] = useState<ConversationSummaryDTO[]>([]);
  const [activeConversation, setActiveConversation] = useState<ConversationDetailDTO | null>(null);
  const [activeId, setActiveId] = useState<string | null>(initialConversationId);
  const [loadingThread, setLoadingThread] = useState(true);
  const [threadNotFound, setThreadNotFound] = useState(false);

  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [lightboxArtifact, setLightboxArtifact] = useState<ArtifactDTO | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const activeIdRef = useRef<string | null>(initialConversationId);
  const streamAbortRef = useRef<AbortController | null>(null);
  const observingResponseIdRef = useRef<string | null>(null);
  const pendingCommandIdRef = useRef<{ fingerprint: string; commandId: string } | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const attachmentsRef = useRef<DraftAttachment[]>([]);

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      for (const att of attachmentsRef.current) {
        if (att.isObjectUrl && att.previewUrl) {
          URL.revokeObjectURL(att.previewUrl);
        }
      }
      streamAbortRef.current?.abort();
    };
  }, []);

  const stopStream = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    observingResponseIdRef.current = null;
  }, []);

  const refreshHistory = useCallback(async () => {
    try {
      const list = await listConversations();
      setConversations(list);
    } catch {
      // Non-fatal; sidebar retains previous list
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const s = await ensureSession();
      setSession(s);
    } catch {
      // ignore
    }
  }, []);

  const mergeSnapshotIntoConversation = useCallback((snapshot: ResponseSnapshotDTO) => {
    if (activeIdRef.current !== snapshot.conversationId) return;

    setActiveConversation((prev) => {
      if (!prev || prev.localId !== snapshot.conversationId) return prev;

      const idx = prev.responses.findIndex((r) => r.localId === snapshot.localId);
      const nextResponses = [...prev.responses];
      if (idx >= 0) {
        const existing = nextResponses[idx]!;
        if (
          existing.providerResponseId &&
          snapshot.providerResponseId === existing.providerResponseId &&
          existing.sequence > snapshot.sequence
        ) {
          return prev; // ignore stale snapshot
        }
        nextResponses[idx] = snapshot;
      } else {
        nextResponses.push(snapshot);
      }

      // Deduplicate/upsert artifacts for this response
      const otherArtifacts = prev.artifacts.filter((a) => a.localResponseId !== snapshot.localId);
      const nextArtifacts = [...otherArtifacts, ...snapshot.artifacts];

      // Upsert single assistant message for this response
      const nextMessages = [...prev.messages];
      const msgIdx = nextMessages.findIndex(
        (m) => m.role === "assistant" && m.localResponseId === snapshot.localId,
      );
      if (msgIdx >= 0) {
        nextMessages[msgIdx] = { ...nextMessages[msgIdx]!, text: snapshot.outputText };
      } else if (
        snapshot.outputText ||
        snapshot.artifacts.length > 0 ||
        snapshot.pendingInputs.length > 0 ||
        snapshot.error
      ) {
        nextMessages.push({
          localId: `assistant-${snapshot.localId}`,
          conversationId: snapshot.conversationId,
          role: "assistant",
          text: snapshot.outputText,
          localResponseId: snapshot.localId,
          attachments: [],
          createdAt: snapshot.startedAt,
        });
      }

      const activeResp = [...nextResponses].reverse().find((r) => isActiveStatus(r.status));
      return {
        ...prev,
        responses: nextResponses,
        artifacts: nextArtifacts,
        messages: nextMessages,
        activeResponseId: activeResp?.localId ?? null,
        updatedAt: snapshot.updatedAt,
      };
    });

    // Update sidebar active dot status
    setConversations((prev) =>
      prev.map((c) =>
        c.localId === snapshot.conversationId
          ? {
              ...c,
              hasActiveResponse: isActiveStatus(snapshot.status),
              activeStatus: isActiveStatus(snapshot.status) ? snapshot.status : null,
              updatedAt: snapshot.updatedAt,
            }
          : c,
      ),
    );
  }, []);

  const startObserving = useCallback(
    (responseId: string, conversationId: string) => {
      if (activeIdRef.current !== conversationId || observingResponseIdRef.current === responseId) return;
      stopStream();

      const controller = new AbortController();
      streamAbortRef.current = controller;
      observingResponseIdRef.current = responseId;

      void (async () => {
        try {
          await observeResponseStream(responseId, controller.signal, (event) => {
            if (controller.signal.aborted || activeIdRef.current !== conversationId) return;
            if (event.type === "snapshot") {
              mergeSnapshotIntoConversation(event.data);
            }
          });
        } catch {
          // Poll only this accepted response. Offer manual reconnect after three reads.
          for (const delay of [0, 800, 1600]) {
            if (controller.signal.aborted || activeIdRef.current !== conversationId) return;
            if (delay) await new Promise(resolve => window.setTimeout(resolve, delay));
            if (controller.signal.aborted || activeIdRef.current !== conversationId) return;
            try {
              const snap = await retrieveResponse(responseId, true, controller.signal);
              if (controller.signal.aborted || activeIdRef.current !== conversationId) return;
              if (!isActiveStatus(snap.status) || snap.hasPendingSubmission || snap.status === "waiting_for_input") {
                mergeSnapshotIntoConversation(snap);
                return;
              }
              mergeSnapshotIntoConversation({ ...snap, observationState: "reconnecting" });
            } catch (error) {
              if (error instanceof ClientApiError && error.status >= 400 && error.status < 500) break;
            }
          }
          if (controller.signal.aborted || activeIdRef.current !== conversationId) return;
          setActiveConversation(prev => !prev || prev.localId !== conversationId ? prev : {
            ...prev,
            responses: prev.responses.map(r => r.localId === responseId && isActiveStatus(r.status) && !r.hasPendingSubmission
              ? { ...r, observationState: "interrupted", canRecover: true } : r),
          });
        } finally {
          if (streamAbortRef.current === controller) {
            observingResponseIdRef.current = null;
          }
        }
      })();
    },
    [mergeSnapshotIntoConversation, stopStream],
  );

  // Initial session + history + optional conversation load
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const s = await ensureSession();
        if (cancelled) return;
        setSession(s);
        const list = await listConversations();
        if (cancelled) return;
        setConversations(list);
        if (!initialConversationId) setLoadingThread(false);

        if (initialConversationId && activeIdRef.current === initialConversationId) {
          setLoadingThread(true);
          setThreadNotFound(false);
          try {
            const detail = await fetchConversation(initialConversationId);
            if (cancelled || activeIdRef.current !== initialConversationId) return;
            setActiveConversation(detail);
            setActiveId(detail.localId);
            const active = detail.responses.find((r) => r.localId === detail.activeResponseId);
            if (
              active &&
              active.providerResponseId &&
              active.status !== "waiting_for_input" &&
              !active.hasPendingSubmission
            ) {
              startObserving(active.localId, detail.localId);
            }
          } catch (err) {
            if (cancelled) return;
            if (err instanceof ClientApiError && err.status === 404) {
              setThreadNotFound(true);
              setActiveConversation(null);
            } else {
              setBannerError(err instanceof Error ? err.message : "Could not load this conversation.");
            }
          } finally {
            if (!cancelled) setLoadingThread(false);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setBannerError(err instanceof Error ? err.message : "Failed to initialize studio session.");
          setLoadingThread(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialConversationId, startObserving]);

  // Smart scroll following
  const activeResponse = useMemo(() => {
    if (!activeConversation) return null;
    return (
      activeConversation.responses.find((r) => r.localId === activeConversation.activeResponseId) ??
      activeConversation.responses[activeConversation.responses.length - 1] ??
      null
    );
  }, [activeConversation]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      setShowJumpToLatest(false);
    } else if (activeConversation?.messages.length) {
      setShowJumpToLatest(true);
    }
  }, [
    submitting,
    activeConversation?.messages.length,
    activeResponse?.outputText,
    activeResponse?.artifacts.length,
    activeResponse?.pendingInputs.length,
    activeResponse?.status,
  ]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= 120;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) setShowJumpToLatest(false);
  };

  const scrollToLatest = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reduced ? "auto" : "smooth" });
    isNearBottomRef.current = true;
    setShowJumpToLatest(false);
  };

  const clearDraftAttachments = useCallback(() => {
    setAttachments((prev) => {
      for (const att of prev) {
        if (att.isObjectUrl && att.previewUrl) URL.revokeObjectURL(att.previewUrl);
      }
      return [];
    });
  }, []);

  const canLeaveDraft = useCallback(() => {
    if (submitting) {
      setBannerError("Wait for the server to confirm this request before switching conversations.");
      return false;
    }
    return (!draft.trim() && !attachments.length) || window.confirm("Discard this unsent draft and its references?");
  }, [attachments.length, draft, submitting]);

  const resetConversation = useCallback(() => {
    isNearBottomRef.current = true;
    activeIdRef.current = null;
    setLoadingThread(false);
    stopStream();
    setBannerError(null);
    setThreadNotFound(false);
    setActiveId(null);
    setActiveConversation(null);
    setDraft("");
    clearDraftAttachments();
    pendingCommandIdRef.current = null;
    router.push("/");
    window.setTimeout(() => composerRef.current?.focus(), 50);
  }, [clearDraftAttachments, router, stopStream]);

  const handleNewConversation = useCallback(() => {
    if (canLeaveDraft()) resetConversation();
  }, [canLeaveDraft, resetConversation]);

  const handleSelectConversation = useCallback(
    async (id: string) => {
      if (id === activeId && activeConversation) return;
      if (!canLeaveDraft()) return;
      isNearBottomRef.current = true;
      stopStream();
      setBannerError(null);
      setThreadNotFound(false);
      activeIdRef.current = id;
      setDraft("");
      setActiveConversation(null);
      setActiveId(id);
      setLoadingThread(true);
      pendingCommandIdRef.current = null;
      clearDraftAttachments();
      router.push(`/chat/${id}`);

      try {
        const detail = await fetchConversation(id);
        if (activeIdRef.current !== id) return;
        setActiveConversation(detail);
        const active = detail.responses.find((r) => r.localId === detail.activeResponseId);
        if (
          active &&
          active.providerResponseId &&
          active.status !== "waiting_for_input" &&
          !active.hasPendingSubmission
        ) {
          startObserving(active.localId, detail.localId);
        }
      } catch (err) {
        if (activeIdRef.current !== id) return;
        if (err instanceof ClientApiError && err.status === 404) {
          setThreadNotFound(true);
          setActiveConversation(null);
        } else {
          setBannerError(err instanceof Error ? err.message : "Could not load conversation.");
        }
      } finally {
        if (activeIdRef.current === id) setLoadingThread(false);
      }
    },
    [activeConversation, activeId, canLeaveDraft, clearDraftAttachments, router, startObserving, stopStream],
  );

  const handleRenameConversation = useCallback(async (id: string, title: string) => {
    try {
      const updated = await updateConversation(id, { title });
      setConversations((prev) =>
        prev.map((c) => (c.localId === id ? { ...c, title: updated.title, updatedAt: updated.updatedAt } : c)),
      );
      setActiveConversation((prev) => (prev && prev.localId === id ? { ...prev, title: updated.title } : prev));
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Could not rename conversation.");
    }
  }, []);

  const handleArchiveConversation = useCallback(
    async (id: string) => {
      try {
        if (activeId === id && !canLeaveDraft()) return;
        await updateConversation(id, { archived: true });
        setConversations((prev) => prev.filter((c) => c.localId !== id));
        if (activeIdRef.current === id) {
          resetConversation();
        }
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : "Could not remove conversation.");
      }
    },
    [activeId, canLeaveDraft, resetConversation],
  );

  const handleAttachFile = useCallback(
    async (file: File) => {
      setBannerError(null);
      if (attachmentsRef.current.length >= MAX_ATTACHMENTS) {
        setBannerError(`You can attach up to ${MAX_ATTACHMENTS} items per prompt.`);
        return;
      }
      const maxBytes = session?.limits.maxUploadBytes ?? 10 * 1024 * 1024;
      if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
        setBannerError("Only PNG, JPEG, and WebP images are supported right now.");
        return;
      }
      if (file.size > maxBytes) {
        setBannerError(`Images must be ${Math.floor(maxBytes / (1024 * 1024))} MB or smaller.`);
        return;
      }

      const clientId = crypto.randomUUID();
      const objectUrl = URL.createObjectURL(file);
      setAttachments((prev) => [
        ...prev,
        {
          clientId,
          kind: "upload",
          name: file.name,
          status: "uploading",
          sizeBytes: file.size,
          previewUrl: objectUrl,
          isObjectUrl: true,
        },
      ]);

      try {
        const uploaded = await uploadReferenceImage(file);
        setAttachments((prev) =>
          prev.map((a) =>
            a.clientId === clientId
              ? { ...a, status: "ready", uploadId: uploaded.localId, name: uploaded.name }
              : a,
          ),
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "Upload failed.";
        setAttachments((prev) =>
          prev.map((a) => (a.clientId === clientId ? { ...a, status: "error", error: message } : a)),
        );
      }
    },
    [session?.limits.maxUploadBytes],
  );

  const handleAttachUrl = useCallback((url: string) => {
    setBannerError(null);
    if (attachmentsRef.current.length >= MAX_ATTACHMENTS) {
      setBannerError(`You can attach up to ${MAX_ATTACHMENTS} items per prompt.`);
      return;
    }
    let host = "Image URL";
    try {
      host = new URL(url).hostname;
    } catch {
      // ignore
    }
    setAttachments((prev) => [
      ...prev,
      {
        clientId: crypto.randomUUID(),
        kind: "url",
        name: host,
        status: "ready",
        url,

      },
    ]);
  }, []);

  const handleRemoveAttachment = useCallback((clientId: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.clientId === clientId);
      if (target?.isObjectUrl && target.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((a) => a.clientId !== clientId);
    });
  }, []);

  const handleRefine = useCallback((artifact: ArtifactDTO) => {
    setBannerError(null);
    if (attachmentsRef.current.length >= MAX_ATTACHMENTS) {
      setBannerError("Remove a reference before adding another.");
      return;
    }
    setAttachments((prev) => {
      if (prev.some((a) => a.kind === "artifact" && a.artifactId === artifact.localId)) {
        return prev;
      }
      const next: DraftAttachment = {
        clientId: crypto.randomUUID(),
        kind: "artifact",
        name: artifact.title || (artifact.kind === "video" ? "Generated video" : "Generated image"),
        status: "ready",
        artifactId: artifact.localId,
        previewUrl: artifact.kind === "image" ? artifact.primaryFile?.url : undefined,
      };
      return [...prev, next];
    });
    requestAnimationFrame(() => composerRef.current?.focus());
  }, []);

  const handleRefreshArtifact = useCallback(async (artifactId: string) => {
    try {
      const updated = await refreshArtifact(artifactId);
      setActiveConversation((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          artifacts: prev.artifacts.map((a) => (a.localId === artifactId ? updated : a)),
          responses: prev.responses.map((r) => ({
            ...r,
            artifacts: r.artifacts.map((a) => (a.localId === artifactId ? updated : a)),
          })),
        };
      });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Could not refresh media link.");
    }
  }, []);

  const handleSend = useCallback(async () => {
    const trimmed = draft.trim();
    if (!trimmed || submitting) return;
    if (!session?.configured) {
      setBannerError("Generation requires FAL_KEY to be configured on the server.");
      return;
    }

    setBannerError(null);
    setSubmitting(true);

    const payloadAttachments = attachments
      .filter((a) => a.status === "ready")
      .map((a) => {
        if (a.kind === "upload" && a.uploadId) return { kind: "upload" as const, uploadId: a.uploadId };
        if (a.kind === "url" && a.url) return { kind: "url" as const, url: a.url, label: a.name };
        if (a.kind === "artifact" && a.artifactId) return { kind: "artifact" as const, artifactId: a.artifactId };
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    let targetConversationId = activeId;
    try {
      if (!targetConversationId) {
        const created = await createConversation();
        if (activeIdRef.current !== activeId) return;
        targetConversationId = created.localId;
        setActiveId(targetConversationId);
        activeIdRef.current = targetConversationId;
        setActiveConversation({
          localId: created.localId,
          title: created.title,
          providerConversationLinked: false,
          messages: [],
          responses: [],
          artifacts: [],
          activeResponseId: null,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        });
        window.history.replaceState(null, "", `/chat/${targetConversationId}`);
      }

      const fingerprint = JSON.stringify({ conversationId: targetConversationId, text: trimmed, attachments: payloadAttachments });
      if (!pendingCommandIdRef.current || pendingCommandIdRef.current.fingerprint !== fingerprint) {
        pendingCommandIdRef.current = { fingerprint, commandId: crypto.randomUUID() };
      }
      const commandId = pendingCommandIdRef.current.commandId;

      const res = await sendMessage(targetConversationId, {
        commandId,
        text: trimmed,
        attachments: payloadAttachments,
      });

      if (activeIdRef.current !== res.conversationId) return;
      pendingCommandIdRef.current = null;
      setDraft("");
      clearDraftAttachments();
      isNearBottomRef.current = true;

      // An accepted command must remain observable even if the history read fails.
      const detail = await fetchConversation(res.conversationId).catch(() => null);
      if (activeIdRef.current !== res.conversationId) return;
      if (detail) setActiveConversation(detail);
      else {
        mergeSnapshotIntoConversation(res.snapshot);
        setBannerError("Request recorded. Reload this conversation to restore its full history.");
      }
      void refreshHistory();
      void refreshSession();

      if (
        res.snapshot.providerResponseId &&
        isActiveStatus(res.snapshot.status) &&
        res.snapshot.status !== "waiting_for_input" &&
        !res.snapshot.hasPendingSubmission
      ) {
        startObserving(res.localResponseId, res.conversationId);
      }
    } catch (err) {
      if (activeIdRef.current !== targetConversationId) return;
      if (targetConversationId) {
        const detail = await fetchConversation(targetConversationId).catch(() => null);
        if (activeIdRef.current !== targetConversationId) return;
        if (detail) {
          setActiveConversation(detail);
          void refreshHistory();
          const active = detail.responses.find(r => r.localId === detail.activeResponseId);
          if (active?.providerResponseId && active.status !== "waiting_for_input" && !active.hasPendingSubmission) {
            startObserving(active.localId, detail.localId);
          }
        }
      }
      if (err instanceof ClientApiError && err.status >= 400 && err.status < 500 && err.status !== 408) {
        // Definitive rejection — safe to allow a fresh commandId after edit
        pendingCommandIdRef.current = null;
      }
      setBannerError(err instanceof Error ? err.message : "Could not send your prompt.");
      await refreshSession();
    } finally {
      setSubmitting(false);
    }
  }, [
    activeId,
    attachments,
    clearDraftAttachments,
    draft,
    mergeSnapshotIntoConversation,
    refreshHistory,
    refreshSession,
    session?.configured,
    startObserving,
    submitting,
  ]);

  const handleAnswerInput = useCallback(
    async (responseId: string, answer: AnswerInputPayload) => {
      setBannerError(null);
      setBusyAction(true);
      try {
        const commandId = crypto.randomUUID();
        const updated = await answerResponseInput(responseId, { commandId, answer });
        mergeSnapshotIntoConversation(updated);
        if (
          updated.providerResponseId &&
          isActiveStatus(updated.status) &&
          updated.status !== "waiting_for_input" &&
          !updated.hasPendingSubmission
        ) {
          startObserving(updated.localId, updated.conversationId);
        }
      } catch (err) {
        // Re-sync so stale questions update immediately
        try {
          const fresh = await retrieveResponse(responseId, true);
          mergeSnapshotIntoConversation(fresh);
          if (fresh.providerResponseId && isActiveStatus(fresh.status) && fresh.status !== "waiting_for_input" && !fresh.hasPendingSubmission) {
            startObserving(responseId, fresh.conversationId);
          }
        } catch {
          // ignore secondary error
        }
        throw err;
      } finally {
        setBusyAction(false);
      }
    },
    [mergeSnapshotIntoConversation, startObserving],
  );

  const handleStop = useCallback(
    async (responseId: string) => {
      setBannerError(null);
      setBusyAction(true);
      try {
        const updated = await cancelResponse(responseId);
        mergeSnapshotIntoConversation(updated);
        if (isActiveStatus(updated.status) && updated.providerResponseId) {
          startObserving(updated.localId, updated.conversationId);
        }
      } catch (err) {
        const fresh = await retrieveResponse(responseId, true).catch(() => null);
        if (fresh) mergeSnapshotIntoConversation(fresh);
        if (!fresh || isActiveStatus(fresh.status)) setBannerError(err instanceof Error ? err.message : "Could not stop generation. Try again.");
      } finally {
        setBusyAction(false);
      }
    },
    [mergeSnapshotIntoConversation, startObserving],
  );

  const handleRecover = useCallback(
    async (responseId: string) => {
      setBannerError(null);
      setBusyAction(true);
      try {
        const updated = await recoverResponse(responseId);
        mergeSnapshotIntoConversation(updated);
        if (
          updated.providerResponseId &&
          isActiveStatus(updated.status) &&
          updated.status !== "waiting_for_input" &&
          !updated.hasPendingSubmission
        ) {
          startObserving(updated.localId, updated.conversationId);
        }
      } catch (err) {
        const fresh = await retrieveResponse(responseId, true).catch(() => null);
        if (fresh) mergeSnapshotIntoConversation(fresh);
        setBannerError(err instanceof Error ? err.message : "Could not reconnect right now.");
      } finally {
        setBusyAction(false);
      }
    },
    [mergeSnapshotIntoConversation, startObserving],
  );

  const handleUnlock = useCallback(async (code: string) => {
    const s = await ensureSession(code);
    setSession(s);
    requestAnimationFrame(() => composerRef.current?.focus());
    await refreshHistory();
  }, [refreshHistory]);

  const activeInThread = Boolean(activeConversation?.activeResponseId);
  const isWaitingForInput = activeResponse?.status === "waiting_for_input";
  const quotaReached = Boolean(
    session &&
      (session.limits.sessionStartsUsed >= session.limits.sessionDailyStartLimit ||
        session.limits.globalStartsUsed >= session.limits.globalDailyStartLimit),
  );

  let composerDisabledReason: string | null = null;
  if (loadingThread) {
    composerDisabledReason = "Connecting to the studio…";
  } else if (!session || (activeId && !activeConversation)) {
    composerDisabledReason = "Reload the studio or open a new conversation.";
  } else if (!session.configured) {
    composerDisabledReason = "You can draft a prompt. Sending is unavailable.";
  } else if (submitting) {
    composerDisabledReason = "Sending your request…";
  } else if (session && session.requiresAccessCode && !session.accessGranted) {
    composerDisabledReason = "Enter the demo access code to generate.";
  } else if (isWaitingForInput) {
    composerDisabledReason = "Answer the pending request above to continue.";
  } else if (activeInThread) {
    composerDisabledReason = "Wait for the current response to finish or stop it first.";
  } else if (quotaReached) {
    composerDisabledReason = "Daily generation limit reached. Existing threads remain viewable.";
  }

  const otherActive = conversations.find(c => c.localId !== activeId && c.hasActiveResponse);
  if (!composerDisabledReason && otherActive) composerDisabledReason = "Finish the active conversation before sending.";
  const composerDisabled = Boolean(composerDisabledReason);

  const visibleStarters = useMemo(
    () => STARTER_PROMPTS.filter((s) => s.kind === "image" || session?.videoStarterEnabled),
    [session?.videoStarterEnabled],
  );

  // Build ordered timeline entries pairing user messages & their corresponding responses
  const timeline = useMemo(() => {
    if (!activeConversation) return [];
    const respMap = new Map(activeConversation.responses.map((r) => [r.localId, r]));
    const renderedResponses = new Set<string>();
    const items: Array<
      | { kind: "user"; id: string; text: string; attachments: ConversationDetailDTO["messages"][number]["attachments"] }
      | { kind: "response"; id: string; response: ResponseSnapshotDTO; promptHint?: string }
    > = [];

    for (const msg of activeConversation.messages) {
      if (msg.role === "user") {
        items.push({ kind: "user", id: msg.localId, text: msg.text, attachments: msg.attachments });
        if (msg.localResponseId && respMap.has(msg.localResponseId)) {
          renderedResponses.add(msg.localResponseId);
          items.push({
            kind: "response",
            id: msg.localResponseId,
            response: respMap.get(msg.localResponseId)!,
            promptHint: msg.text,
          });
        }
      }
    }

    for (const r of activeConversation.responses) {
      if (!renderedResponses.has(r.localId)) {
        items.push({ kind: "response", id: r.localId, response: r });
      }
    }

    return items;
  }, [activeConversation]);

  const pendingMessage = (
    <div role="status" className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-[12px] bg-[var(--bg-surface)] p-4">
      {draft}
      <p className="mt-2 text-sm text-[var(--text-secondary)]">Waiting for confirmation…</p>
    </div>
  );
  const closePreview = useCallback(() => setLightboxArtifact(null), []);
  const showAccessGate = Boolean(session?.configured && session.requiresAccessCode && !session?.accessGranted);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-workspace)] text-[var(--text-primary)]">
      <div className="contents" inert={showAccessGate || Boolean(lightboxArtifact)}>
        <HistorySidebar
          conversations={conversations}
          activeId={activeId}
          session={session}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onNewConversation={handleNewConversation}
          onSelectConversation={handleSelectConversation}
          onRenameConversation={handleRenameConversation}
          onArchiveConversation={handleArchiveConversation}
        />

        <main inert={mobileMenuOpen} className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open conversation history"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="lg:hidden">
                <BrandMark compact />
              </div>
              <h1 className="truncate text-sm font-medium text-[var(--text-primary)]">
                {activeConversation ? activeConversation.title : "New conversation"}
              </h1>
            </div>

            <button
              type="button"
              onClick={handleNewConversation}
              aria-label="Start new conversation"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:hidden"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New
            </button>
          </header>

          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="relative min-h-0 flex-1 overflow-y-auto px-4 sm:px-6"
          >
            <div className="mx-auto flex min-h-full w-full max-w-[820px] flex-col py-6 sm:py-10">
              {session && !session.configured && (
                <div className="mb-3 border-b border-[var(--border-subtle)] pb-4 text-sm text-[var(--text-primary)]">
                  <details>
                    <summary className="font-medium text-[var(--warning)]">Server configuration required</summary>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                      Configure FAL_KEY in .env.local and restart the server. Production also requires DEMO_ACCESS_CODE and SESSION_SECRET.
                    </p>
                  </details>
                </div>
              )}

              {loadingThread ? (
                <div role="status" className="flex flex-1 items-center justify-center py-20 text-sm text-[var(--text-muted)]">
                  Loading conversation…
                </div>
              ) : threadNotFound ? (
                <div className="flex flex-1 flex-col items-center justify-center py-20 text-center">
                  <p className="text-lg font-medium text-[var(--text-primary)]">Conversation not found</p>
                  <p className="mt-2 max-w-sm text-sm text-[var(--text-secondary)]">
                    This conversation may have been removed from your history or belongs to another browser session.
                  </p>
                  <button
                    type="button"
                    onClick={handleNewConversation}
                    className="mt-5 inline-flex min-h-[40px] items-center rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                  >
                    Start a new conversation
                  </button>
                </div>
              ) : submitting && !timeline.length ? (
                pendingMessage
              ) : timeline.length === 0 ? (
                <div className="welcome flex flex-1 flex-col justify-center pb-8 pt-6 sm:pt-12">
                  <div className="max-w-xl">
                    <h2 className="text-[26px] font-medium leading-tight tracking-[-0.02em] text-[var(--text-primary)] sm:text-[38px]">
                      What&apos;s your next frame?
                    </h2>
                    <p className="mt-3 text-[15px] leading-relaxed text-[var(--text-secondary)] sm:text-base">
                      Describe {session?.videoStarterEnabled ? "an image or a short video" : "an image"} or bring a reference. Refine the result in this conversation.
                    </p>
                  </div>

                  <div className={`mt-7 grid gap-3 sm:grid-cols-2 ${visibleStarters.length === 3 ? "lg:grid-cols-3" : ""}`}>
                    {visibleStarters.map((starter) => (
                      <button
                        key={starter.id}
                        type="button"
                        onClick={() => {
                          if (draft.trim() && draft !== starter.prompt && !window.confirm("Replace your draft with this example?")) return;
                          setDraft(starter.prompt);
                          composerRef.current?.focus();
                        }}
                        className="group flex flex-col items-start gap-2 rounded-[10px] border border-[var(--border-subtle)] p-4 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface)]"
                      >
                        <span className="flex w-full items-center justify-between text-sm font-medium text-[var(--accent)]">
                          {starter.label}
                          <ArrowUpRight className="h-4 w-4 motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
                        </span>
                        <span className="text-sm leading-relaxed text-[var(--text-secondary)]">
                          {starter.prompt}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-8 pb-8">
                  {timeline.map((item) => {
                    if (item.kind === "user") {
                      return (
                        <div key={item.id} className="fade-in flex flex-col items-end gap-2">
                          {item.attachments.length > 0 && (
                            <div className="flex flex-wrap justify-end gap-2">
                              {item.attachments.map((att) => (
                                <div
                                  key={att.id}
                                  className="flex items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-secondary)]"
                                >
                                  {att.previewUrl && att.kind !== "url" && !att.mimeType?.startsWith("video/") ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={att.previewUrl}
                                      alt={att.name}
                                      className="h-6 w-6 rounded object-cover"
                                    />
                                  ) : att.kind === "artifact" ? (
                                    <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                                  ) : att.kind === "url" ? (
                                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : (
                                    <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                  )}
                                  <span className="max-w-[180px] truncate">{att.name}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="max-w-[85%] rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-[15px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words sm:max-w-[75%]">
                            {item.text}
                          </div>
                        </div>
                      );
                    }

                    const r = item.response;
                    const showActivity =
                      isActiveStatus(r.status) ||
                      r.observationState === "interrupted" ||
                      r.observationState === "pending_submission";

                    return (
                      <article key={item.id} className="fade-in flex flex-col gap-3">
                        {showActivity && (
                          <ActivityIndicator
                            response={r}
                            busyAction={busyAction}
                            onStop={handleStop}
                            onRecover={handleRecover}
                          />
                        )}

                        {isTerminalStatus(r.status) && !r.error && r.status !== "cancelled" && (
                          <p role="status" className="text-sm text-[var(--text-secondary)]">
                            {r.status === "failed" ? "Generation failed." : r.status === "incomplete" ? "Generation ended before completion." :
                              !r.outputText && !r.artifacts.length ? "The agent finished without returning text or media." :
                              <span className="sr-only">Response complete</span>}
                          </p>
                        )}
                        {r.outputText && (
                          <div className="max-w-[72ch] text-[15px] leading-[1.62] text-[var(--text-primary)] whitespace-pre-wrap break-words">
                            {r.outputText}
                          </div>
                        )}

                        {r.status === "waiting_for_input" && !r.hasPendingSubmission && r.pendingInputs.map((pi) => (
                          <PendingInputCard
                            key={pi.inputId}
                            pendingInput={pi}
                            disabled={busyAction}
                            onSubmit={(answer) => handleAnswerInput(r.localId, answer)}
                          />
                        ))}

                        {r.artifacts.length > 0 && (
                          <div
                            className={`grid gap-3 ${
                              r.artifacts.length === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
                            }`}
                          >
                            {r.artifacts.map((art) => (
                              <ArtifactCard
                                key={`${art.localId}-${art.revision ?? 1}`}
                                artifact={art}
                                promptHint={item.promptHint}
                                disableRefine={activeInThread}
                                onOpen={setLightboxArtifact}
                                onRefine={handleRefine}
                                onRefresh={handleRefreshArtifact}
                              />
                            ))}
                          </div>
                        )}

                        {r.partialErrors.length > 0 && (
                          <div className="rounded-[10px] border border-[var(--warning)]/35 bg-[var(--warning-bg)] px-3.5 py-2.5 text-xs text-[var(--warning)]">
                            <p className="font-medium">Some steps could not complete</p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[var(--text-secondary)]">
                              {r.partialErrors.map((msg, idx) => (
                                <li key={idx}>{msg}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {r.error && (
                          <div className="rounded-[10px] border border-[var(--danger)]/35 bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
                            <p>{r.error.message}</p>
                            {r.status === "failed" && item.promptHint && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDraft(item.promptHint ?? "");
                                  composerRef.current?.focus();
                                }}
                                className="mt-2 inline-flex min-h-[34px] items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-workspace)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                              >
                                Draft again
                              </button>
                            )}
                          </div>
                        )}

                        {isTerminalStatus(r.status) && !r.error && r.status === "cancelled" && (
                          <p className="text-xs text-[var(--text-muted)]">Stopped before completion.</p>
                        )}
                      </article>
                    );
                  })}
                  {submitting && draft && pendingMessage}
                </div>
              )}
            </div>

            {showJumpToLatest && (
              <div className="sticky bottom-4 flex justify-center">
                <button
                  type="button"
                  onClick={scrollToLatest}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] shadow-md hover:bg-[var(--bg-hover)]"
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  Jump to latest
                </button>
              </div>
            )}
          </div>

          <div className="max-h-[60dvh] shrink-0 overflow-y-auto border-t border-[var(--border-subtle)]/60 bg-[var(--bg-workspace)] px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 sm:px-6">
            <div className="mx-auto w-full max-w-[820px]">
              {bannerError && (
                <div
                  role="alert"
                  className="mb-2 flex items-start gap-2.5 rounded-[10px] border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="flex-1">{bannerError}</span>
                  <button
                    type="button"
                    onClick={() => setBannerError(null)}
                    className="text-xs underline underline-offset-2 hover:text-[var(--text-primary)]"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {otherActive && !activeInThread && (
                <button type="button" className="mb-2 block max-w-full truncate py-2 text-sm text-[var(--accent)] hover:underline"
                  onClick={() => handleSelectConversation(otherActive.localId)}>
                  Return to active request · {otherActive.title}
                </button>
              )}
              <Composer
                key={activeId ?? "new"}
                value={draft}
                onChange={setDraft}
                attachments={attachments}
                onAttachFile={handleAttachFile}
                onAttachUrl={handleAttachUrl}
                onRemoveAttachment={handleRemoveAttachment}
                onSubmit={handleSend}
                disabled={composerDisabled}
                disabledReason={composerDisabledReason}
                submitting={submitting}
                isWaitingForInput={isWaitingForInput}
                maxUploadBytes={session?.limits.maxUploadBytes ?? 10 * 1024 * 1024}
                textareaRef={composerRef}
              />
            </div>
          </div>
        </main>
      </div>

      <ArtifactModal
        artifact={lightboxArtifact}
        onClose={closePreview}
        onRefine={handleRefine}
        disableRefine={activeInThread}
      />

      {showAccessGate && <AccessGateModal onUnlock={handleUnlock} />}
    </div>
  );
}
