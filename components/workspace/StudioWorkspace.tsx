"use client";

import { thumbnail } from "@/lib/shared/media";
import { Thumbnail } from "@/components/media/Thumbnail";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  Columns2,
  CornerDownRight,
  Download,
  Image as ImageIcon,
  Link2,
  Menu,
  Plus,
  Share2,
  X,
} from "lucide-react";
import type {
  AccountDTO,
  AnswerInputPayload,
  ArtifactDTO,
  ConversationDetailDTO,
  ConversationSummaryDTO,
  CreativeIntent,
  GenerationSettingsDTO,
  LibraryArtifactDTO,
  RecipeDTO,
  ResponseSnapshotDTO,
  SessionStatusDTO,
} from "@/lib/shared/contracts";
import {
  formatPromptWithIntent,
  isActiveStatus,
  isTerminalStatus,
  STARTER_PROMPTS,
} from "@/lib/shared/presentation";
import { ALLOWED_IMAGE_MIME_TYPES, ALLOWED_UPLOAD_MIME_TYPES, MAX_ATTACHMENTS } from "@/lib/shared/validation";
import {
  answerResponseInput,
  cancelResponse,
  ClientApiError,
  createConversation,
  createRecipe,
  deleteRecipe,
  ensureSession,
  fetchConversation,
  listConversations,
  listLibraryArtifacts,
  listRecipes,
  observeResponseStream,
  recoverResponse,
  refreshArtifact,
  retrieveResponse,
  runPlan,
  selectFinalArtifacts,
  sendMessage,
  updateConversation,
  updatePlan,
  updateRecipe,
  uploadReferenceImage,
} from "@/lib/client/api";
import { BrandMark } from "@/components/primitives/BrandMark";
import { HistorySidebar, type WorkspaceView } from "@/components/workspace/HistorySidebar";
import { AccessGateModal } from "@/components/workspace/AccessGateModal";
import { AccountModal } from "@/components/workspace/AccountModal";
import { ShareModal } from "@/components/workspace/ShareModal";
import { LibraryView } from "@/components/workspace/LibraryView";
import { RecipesView } from "@/components/workspace/RecipesView";
import { Composer, type DraftAttachment } from "@/components/composer/Composer";
import { ArtifactCard } from "@/components/media/ArtifactCard";
import { ArtifactModal } from "@/components/media/ArtifactModal";
import { CompareModal } from "@/components/media/CompareModal";
import { ActivityIndicator } from "@/components/conversation/ActivityIndicator";
import { PendingInputCard } from "@/components/conversation/PendingInputCard";
import { PlanCard } from "@/components/conversation/PlanCard";

interface StudioWorkspaceProps {
  initialConversationId?: string | null;
}

export function StudioWorkspace({ initialConversationId = null }: StudioWorkspaceProps) {
  const router = useRouter();
  const [session, setSession] = useState<SessionStatusDTO | null>(null);
  const [conversations, setConversations] = useState<ConversationSummaryDTO[]>([]);
  const [activeConversation, setActiveConversation] = useState<ConversationDetailDTO | null>(null);
  const [activeId, setActiveId] = useState<string | null>(initialConversationId);
  const [activeView, setActiveView] = useState<WorkspaceView>("studio");
  const [loadingThread, setLoadingThread] = useState(true);
  const [threadNotFound, setThreadNotFound] = useState(false);

  const [libraryArtifacts, setLibraryArtifacts] = useState<LibraryArtifactDTO[]>([]);
  const [libraryError, setLibraryError] = useState(false);
  const [recipesError, setRecipesError] = useState(false);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [recipes, setRecipes] = useState<RecipeDTO[]>([]);
  const [loadingRecipes, setLoadingRecipes] = useState(false);
  const [saveRecipeOpen, setSaveRecipeOpen] = useState(false);
  const [saveRecipeName, setSaveRecipeName] = useState("");
  const [saveRecipeError, setSaveRecipeError] = useState<string | null>(null);
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [draft, setDraft] = useState("");
  const [intent, setIntent] = useState<CreativeIntent>("auto");
  const [generationSettings, setGenerationSettings] = useState<GenerationSettingsDTO>({});
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [requestDetail, setRequestDetail] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  useEffect(() => { if (!bannerError) setRequestDetail(null); }, [bannerError]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [lightboxArtifact, setLightboxArtifact] = useState<ArtifactDTO | null>(null);
  const [comparePair, setComparePair] = useState<[ArtifactDTO, ArtifactDTO] | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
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

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [notice]);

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
      // Sidebar retains previous list
    }
  }, []);

  const refreshRecipesList = useCallback(async () => {
    setLoadingRecipes(true);
    setRecipesError(false);
    try {
      const list = await listRecipes();
      setRecipes(list);
    } catch {
      setRecipesError(true);
    } finally {
      setLoadingRecipes(false);
    }
  }, []);

  const refreshLibrary = useCallback(async () => {
    setLoadingLibrary(true);
    setLibraryError(false);
    try {
      const list = await listLibraryArtifacts();
      setLibraryArtifacts(list);
    } catch {
      setLibraryError(true);
    } finally {
      setLoadingLibrary(false);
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
          return prev;
        }
        nextResponses[idx] = snapshot;
      } else {
        nextResponses.push(snapshot);
      }

      const otherArtifacts = prev.artifacts.filter((a) => a.localResponseId !== snapshot.localId);
      const nextArtifacts = [...otherArtifacts, ...snapshot.artifacts];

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

    setConversations((prev) =>
      prev.map((c) => {
        if (c.localId !== snapshot.conversationId) return c;
        const firstImage = snapshot.artifacts.map(a => thumbnail(a.files)).find(Boolean);
        return {
          ...c,
          hasActiveResponse: isActiveStatus(snapshot.status),
          activeStatus: isActiveStatus(snapshot.status) ? snapshot.status : null,
          thumbnailUrl: firstImage ?? c.thumbnailUrl,
          updatedAt: snapshot.updatedAt,
        };
      }),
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
          for (const delay of [0, 800, 1600]) {
            if (controller.signal.aborted || activeIdRef.current !== conversationId) return;
            if (delay) await new Promise((resolve) => window.setTimeout(resolve, delay));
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
          setActiveConversation((prev) =>
            !prev || prev.localId !== conversationId
              ? prev
              : {
                  ...prev,
                  responses: prev.responses.map((r) =>
                    r.localId === responseId && isActiveStatus(r.status) && !r.hasPendingSubmission
                      ? { ...r, observationState: "interrupted", canRecover: true }
                      : r,
                  ),
                },
          );
        } finally {
          if (streamAbortRef.current === controller) {
            observingResponseIdRef.current = null;
          }
        }
      })();
    },
    [mergeSnapshotIntoConversation, stopStream],
  );

  // Initial session + history + recipes + optional conversation load
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const s = await ensureSession();
        if (cancelled) return;
        setSession(s);
        const [list, savedRecipes] = await Promise.all([
          listConversations(),
          listRecipes().catch(() => [] as RecipeDTO[]),
        ]);
        if (cancelled) return;
        setConversations(list);
        setRecipes(savedRecipes);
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
    if (!el || activeView !== "studio") return;
    if (isNearBottomRef.current && activeConversation?.messages.length) {
      el.scrollTop = el.scrollHeight;
      setShowJumpToLatest(false);
    } else if (activeConversation?.messages.length) {
      setShowJumpToLatest(true);
    }
  }, [
    activeView,
    submitting,
    activeConversation?.messages.length,
    activeResponse?.outputText,
    activeResponse?.artifacts.length,
    activeResponse?.pendingInputs.length,
    activeResponse?.status,
  ]);

  // Follow late image loads and composer resizing only while the reader is at the end.
  useEffect(() => {
    const viewport = scrollContainerRef.current;
    const thread = viewport?.firstElementChild;
    if (!viewport || !thread || activeView !== "studio" || !activeConversation?.messages.length) return;
    const observer = new ResizeObserver(() => {
      if (isNearBottomRef.current) viewport.scrollTop = viewport.scrollHeight;
    });
    observer.observe(viewport);
    observer.observe(thread);
    return () => observer.disconnect();
  }, [activeView, activeConversation?.messages.length]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el || activeView !== "studio" || !activeConversation?.messages.length) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= 120;
    isNearBottomRef.current = nearBottom;
    setShowJumpToLatest(!nearBottom);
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
    setActiveView("studio");
    setActiveId(null);
    setActiveConversation(null);
    setDraft("");
    setIntent("auto");
    clearDraftAttachments();
    pendingCommandIdRef.current = null;
    router.push("/");
    window.setTimeout(() => composerRef.current?.focus(), 50);
  }, [clearDraftAttachments, router, stopStream]);

  const handleNewConversation = useCallback(() => {
    if (canLeaveDraft()) resetConversation();
  }, [canLeaveDraft, resetConversation]);

  const handleSelectView = useCallback(
    (view: WorkspaceView) => {
      scrollContainerRef.current?.scrollTo(0, 0);
      setActiveView(view);
      setBannerError(null);
      if (view === "library") void refreshLibrary();
      if (view === "recipes") void refreshRecipesList();
    },
    [refreshLibrary, refreshRecipesList],
  );

  const handleSelectConversation = useCallback(
    async (id: string) => {
      setActiveView("studio");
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
        await updateConversation(id, { archived: true });
        setConversations((prev) => prev.filter((c) => c.localId !== id));
        if (activeId === id) resetConversation();
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : "Could not remove conversation.");
      }
    },
    [activeId, resetConversation],
  );

  const handleAttachFile = useCallback(
    async (file: File) => {
      setBannerError(null);
      if (attachmentsRef.current.length >= MAX_ATTACHMENTS) {
        setBannerError(`You can attach up to ${MAX_ATTACHMENTS} items per brief.`);
        return;
      }
      const isImage = ALLOWED_IMAGE_MIME_TYPES.has(file.type);
      const maxBytes = isImage
        ? (session?.limits.maxUploadBytes ?? 10 * 1024 * 1024)
        : (session?.limits.maxVideoUploadBytes ?? 20 * 1024 * 1024);
      if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.type)) {
        setBannerError("Supported formats: PNG, JPEG, WebP images; MP4, WebM video; MP3, WAV audio.");
        return;
      }
      if (file.size > maxBytes) {
        setBannerError(`${isImage ? "Images" : "Video and audio files"} must be ${Math.floor(maxBytes / (1024 * 1024))} MB or smaller.`);
        return;
      }

      const clientId = crypto.randomUUID();
      const objectUrl = isImage ? URL.createObjectURL(file) : undefined;
      setAttachments((prev) => [
        ...prev,
        {
          clientId,
          kind: "upload",
          name: file.name,
          status: "uploading",
          sizeBytes: file.size,
          previewUrl: objectUrl,
          isObjectUrl: Boolean(objectUrl),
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
    [session?.limits.maxUploadBytes, session?.limits.maxVideoUploadBytes],
  );

  const handleAttachUrl = useCallback((url: string) => {
    setBannerError(null);
    if (attachmentsRef.current.length >= MAX_ATTACHMENTS) {
      setBannerError(`You can attach up to ${MAX_ATTACHMENTS} items per brief.`);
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
        previewUrl: url,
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
    setActiveView("studio");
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
        previewUrl: thumbnail(artifact.files),
        fallbackUrl: artifact.kind === "image" ? artifact.primaryFile?.url : undefined,
      };
      return [...prev, next];
    });
    window.setTimeout(() => composerRef.current?.focus(), 40);
  }, []);

  const handleRefreshArtifact = useCallback(async (artifactId: string) => {
    try {
      const updated = await refreshArtifact(artifactId);
      setAttachments(prev => prev.map(att => att.artifactId === artifactId
        ? { ...att, previewUrl: thumbnail(updated.files), fallbackUrl: updated.kind === "image" ? updated.primaryFile?.url : undefined }
        : att));
      void refreshHistory();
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
  }, [refreshHistory]);

  const handleSend = useCallback(async () => {
    const trimmed = formatPromptWithIntent(draft, intent);
    if (!trimmed || submitting) return;
    if (!session?.configured) {
      setBannerError("Generation isn’t set up. Open Setup details for help.");
      return;
    }

    setBannerError(null);
    setRequestDetail(null);
    setSubmitting(true);

    let targetConversationId = activeIdRef.current ?? activeId;
    const payloadAttachments = attachments
      .filter((a) => a.status === "ready")
      .map((a) => {
        if (a.kind === "upload" && a.uploadId) return { kind: "upload" as const, uploadId: a.uploadId };
        if (a.kind === "url" && a.url) return { kind: "url" as const, url: a.url, label: a.name };
        if (a.kind === "artifact" && a.artifactId) return { kind: "artifact" as const, artifactId: a.artifactId };
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    try {
      if (!targetConversationId) {
        const created = await createConversation();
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

      const hasSettings = Object.values(generationSettings).some((v) => v !== null && v !== undefined && (!Array.isArray(v) || v.length > 0));
      const fingerprint = JSON.stringify({
        conversationId: targetConversationId,
        text: trimmed,
        attachments: payloadAttachments,
        settings: hasSettings ? generationSettings : null,
      });
      if (!pendingCommandIdRef.current || pendingCommandIdRef.current.fingerprint !== fingerprint) {
        pendingCommandIdRef.current = { fingerprint, commandId: crypto.randomUUID() };
      }
      const commandId = pendingCommandIdRef.current.commandId;

      const res = await sendMessage(targetConversationId, {
        commandId,
        text: trimmed,
        attachments: payloadAttachments,
        ...(hasSettings ? { settings: generationSettings } : {}),
      });

      const detail = await fetchConversation(res.conversationId).catch(() => null);
      if (!detail) {
        setBannerError("Your request was received. Reload this conversation to see it before sending anything else.");
        await refreshHistory();
        return;
      }
      pendingCommandIdRef.current = null;
      setDraft("");
      setIntent("auto");
      clearDraftAttachments();
      isNearBottomRef.current = true;
      setActiveConversation(detail);
      await refreshHistory();
      await refreshSession();

      if (
        res.snapshot.providerResponseId &&
        isActiveStatus(res.snapshot.status) &&
        res.snapshot.status !== "waiting_for_input" &&
        !res.snapshot.hasPendingSubmission
      ) {
        startObserving(res.localResponseId, res.conversationId);
      }
    } catch (err) {
      if (err instanceof ClientApiError && err.status >= 400 && err.status < 500 && err.status !== 408) {
        pendingCommandIdRef.current = null;
      }
      if (err instanceof ClientApiError && err.correlationId) {
        setRequestDetail([err.code, "HTTP " + err.status, err.correlationId].join(" · "));
      }
      if (err instanceof ClientApiError && err.code.startsWith("PROVIDER_") && !err.recoverable) {
        pendingCommandIdRef.current = null;
      }
      setBannerError(err instanceof Error ? err.message : "Could not send your brief.");
      await refreshSession();
    } finally {
      setSubmitting(false);
    }
  }, [
    activeId,
    attachments,
    clearDraftAttachments,
    draft,
    generationSettings,
    intent,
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
        try {
          const fresh = await retrieveResponse(responseId, true);
          mergeSnapshotIntoConversation(fresh);
        } catch {
          // ignore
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
        setBannerError(err instanceof Error ? err.message : "Could not stop generation. Try again.");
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
        setBannerError(err instanceof Error ? err.message : "Could not reconnect right now.");
      } finally {
        setBusyAction(false);
      }
    },
    [mergeSnapshotIntoConversation, startObserving],
  );

  const handleUnlock = useCallback(
    async (code: string) => {
      const s = await ensureSession(code);
      setSession(s);
      await Promise.all([refreshHistory(), refreshRecipesList()]);
    },
    [refreshHistory, refreshRecipesList],
  );

  const handleSaveComposerRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveRecipeName.trim() || !draft.trim()) {
      setSaveRecipeError("Enter a short name for this recipe.");
      return;
    }
    setSavingRecipe(true);
    setSaveRecipeError(null);
    try {
      const created = await createRecipe({
        name: saveRecipeName.trim(),
        prompt: draft.trim(),
        intent,
      });
      setRecipes((prev) => [created, ...prev]);
      setSaveRecipeOpen(false);
      setSaveRecipeName("");
      setNotice(`Saved recipe “${created.name}”`);
    } catch (err) {
      setSaveRecipeError(err instanceof Error ? err.message : "Could not save recipe.");
    } finally {
      setSavingRecipe(false);
    }
  };

  const activeInThread = Boolean(activeConversation?.activeResponseId);
  const isWaitingForInput = activeResponse?.status === "waiting_for_input";
  const quotaReached = Boolean(
    session &&
      (session.limits.sessionStartsUsed >= session.limits.sessionDailyStartLimit ||
        session.limits.globalStartsUsed >= session.limits.globalDailyStartLimit),
  );

  let composerDisabledReason: string | null = null;
  if (!session) {
    composerDisabledReason = "Connecting to studio session…";
  } else if (!session.configured) {
    composerDisabledReason = "Drafts and recipes are still available.";
  } else if (session.requiresAccessCode && !session.accessGranted) {
    composerDisabledReason = "Enter the studio access code to generate.";
  } else if (activeResponse?.hasPendingSubmission) {
    composerDisabledReason = "Resume the saved answer above to continue.";
  } else if (isWaitingForInput) {
    composerDisabledReason = "Answer the pending request above to continue.";
  } else if (activeInThread) {
    composerDisabledReason = "Wait for the current response to finish or stop it first.";
  } else if (quotaReached) {
    composerDisabledReason = "Daily generation limit reached. Existing threads remain viewable.";
  }

  const composerDisabled = Boolean(composerDisabledReason);

  const timeline = useMemo(() => {
    if (!activeConversation) return [];
    const respMap = new Map(activeConversation.responses.map((r) => [r.localId, r]));
    const renderedResponses = new Set<string>();
    const items: Array<
      | {
          kind: "user";
          id: string;
          text: string;
          attachments: ConversationDetailDTO["messages"][number]["attachments"];
        }
      | {
          kind: "response";
          id: string;
          response: ResponseSnapshotDTO;
          promptHint?: string;
          isRefinementResponse: boolean;
        }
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
            isRefinementResponse: msg.attachments.some((a) => a.kind === "artifact"),
          });
        }
      }
    }

    for (const r of activeConversation.responses) {
      if (!renderedResponses.has(r.localId)) {
        items.push({ kind: "response", id: r.localId, response: r, isRefinementResponse: false });
      }
    }

    return items;
  }, [activeConversation]);

  // Pre-compute archival plate numbers for artifacts inside the active conversation
  const artifactPlateIndex = useMemo(() => {
    const map = new Map<string, string>();
    let n = 1;
    for (const item of timeline) {
      if (item.kind === "response") {
        for (const art of item.response.artifacts) {
          map.set(art.localId, `PLATE ${String(n++).padStart(2, "0")}`);
        }
      }
    }
    return map;
  }, [timeline]);

  const closeLightbox = useCallback(() => setLightboxArtifact(null), []);
  useEffect(() => {
    if (!saveRecipeOpen) return;
    const input = composerRef.current;
    return () => { requestAnimationFrame(() => input?.focus()); };
  }, [saveRecipeOpen]);

  const showAccessGate = Boolean(session?.requiresAccessCode && !session?.accessGranted);
  const headerTitle =
    activeView === "library"
      ? "Library"
      : activeView === "recipes"
        ? "Recipes"
        : activeConversation
          ? activeConversation.title
          : "New brief";

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-workspace)] text-[var(--text-primary)]">
      <div className="contents" inert={Boolean(lightboxArtifact || comparePair || accountOpen || shareOpen || showAccessGate || saveRecipeOpen)}>
      <HistorySidebar
        conversations={conversations}
        activeId={activeId}
        activeView={activeView}
        recipeCount={recipes.length}
        session={session}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectView={handleSelectView}
        onNewConversation={handleNewConversation}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onArchiveConversation={handleArchiveConversation}
        onOpenAccount={() => setAccountOpen(true)}
      />

      <main inert={mobileMenuOpen} className="flex min-w-0 flex-1 flex-col">
        {/* Crisp single-row studio header */}
        <header className="flex h-14 sm:h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-workspace)]/90 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open conversation history"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="lg:hidden">
              <BrandMark compact size="sm" />
            </div>
            <h1 className="truncate text-sm font-medium text-[var(--text-primary)]">{headerTitle}</h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {activeView === "studio" && activeConversation && (
              <>
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  aria-label="Share conversation for review"
                  title="Share read-only review link"
                  className="inline-flex h-9 items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Share</span>
                </button>
                <a
                  href={`/api/conversations/${activeConversation.localId}/export`}
                  download
                  aria-label="Export conversation manifest as JSON"
                  title="Export JSON manifest"
                  className="inline-flex h-9 w-9 items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </>
            )}
            {activeView === "studio" && recipes.length > 0 && timeline.length === 0 && (
              <button
                type="button"
                onClick={() => handleSelectView("recipes")}
                className="hidden items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] sm:inline-flex"
              >
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                {recipes.length} saved
              </button>
            )}
            <button
              type="button"
              onClick={handleNewConversation}
              aria-label="Start new brief"
              className="inline-flex h-9 items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] lg:hidden"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New
            </button>
          </div>
        </header>
        {bannerError && (
          <div
            role="alert"
            className="fade-in max-h-[18dvh] overflow-y-auto flex items-start gap-2.5 border border-[var(--danger)]/35 bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="flex-1">{bannerError}
              {requestDetail && <details className="mt-1 text-xs"><summary>Request details</summary>{requestDetail}</details>}
            </div>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="text-xs font-medium underline underline-offset-2 hover:text-[var(--text-primary)]"
            >
              Dismiss
            </button>
          </div>
        )}

        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="relative min-h-0 flex-1 overflow-y-auto scroll-py-4 px-4 sm:px-8"
        >
          {((activeView === "library" && libraryError) || (activeView === "recipes" && recipesError)) ? (
            <div role="alert" className="mx-auto max-w-xl py-16 text-center">
              <p className="font-display text-3xl">Couldn’t load your {activeView}.</p>
              <button className="mt-4 min-h-11 border px-5 hover:bg-[var(--bg-subtle)]"
                onClick={() => handleSelectView(activeView)}>Try again</button>
            </div>
          ) : activeView === "library" ? (
            <LibraryView
              artifacts={libraryArtifacts}
              loading={loadingLibrary}
              error={libraryError ? "Couldn’t load your generated works." : null}
              onRetry={() => void refreshLibrary()}
              onOpenArtifact={(art) => setLightboxArtifact(art)}
              onCompareArtifacts={(left, right) => setComparePair([left, right])}
              onOpenConversation={(convId) => void handleSelectConversation(convId)}
              onBackToStudio={() => setActiveView("studio")}
            />
          ) : activeView === "recipes" ? (
            <RecipesView
              recipes={recipes}
              loading={loadingRecipes}
              onUseRecipe={(recipe) => {
                setDraft(recipe.prompt);
                setIntent(recipe.intent);
                setActiveView("studio");
                setNotice(`Loaded recipe “${recipe.name}”`);
                window.setTimeout(() => composerRef.current?.focus(), 60);
              }}
              onCreateRecipe={async (input) => {
                const created = await createRecipe(input);
                setRecipes((prev) => [created, ...prev]);
                setNotice(`Saved recipe “${created.name}”`);
              }}
              onUpdateRecipe={async (id, patch) => {
                const updated = await updateRecipe(id, patch);
                setRecipes((prev) => prev.map((r) => (r.localId === id ? updated : r)));
                setNotice(`Updated recipe “${updated.name}”`);
              }}
              onDeleteRecipe={async (id) => {
                await deleteRecipe(id);
                setRecipes((prev) => prev.filter((r) => r.localId !== id));
                setNotice("Removed recipe");
              }}
            />
          ) : (
            <div className="mx-auto flex min-h-full w-full max-w-[960px] flex-col py-4 sm:py-6">
              {notice && (
                <div
                  role="status"
                  className="fade-in mb-4 flex items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs text-[var(--text-primary)]"
                >
                  <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                  <span>{notice}</span>
                </div>
              )}

              {loadingThread ? (
                <div className="flex flex-1 items-center justify-center py-20 text-sm text-[var(--text-muted)]">
                  Loading conversation…
                </div>
              ) : threadNotFound ? (
                <div className="flex flex-1 flex-col items-center justify-center py-20 text-center">
                  <p className="font-mono-meta text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    404 · Not found
                  </p>
                  <h2 className="font-display mt-2 text-3xl text-[var(--text-primary)]">
                    Conversation not found
                  </h2>
                  <p className="mt-2 max-w-sm text-sm text-[var(--text-secondary)]">
                    This conversation may have been removed from your history or belongs to another browser session.
                  </p>
                  <button
                    type="button"
                    onClick={handleNewConversation}
                    className="mt-6 inline-flex min-h-[42px] items-center bg-[var(--text-primary)] px-5 text-sm font-medium text-[var(--bg-surface)] transition-colors hover:bg-[var(--accent)]"
                  >
                    Start a new conversation
                  </button>
                </div>
              ) : timeline.length === 0 ? (
                <div className="flex flex-1 flex-col justify-center pb-2 pt-1 sm:pt-2">
                  {/* Editorial Hero Composition */}
                  <section className="max-w-3xl">
                    <p className="font-mono-meta text-[11px] uppercase tracking-[0.14em] text-[var(--accent)]">
                      Conversational Creative Studio
                    </p>
                    <h2 className="font-display mt-2 text-[34px] leading-[1.06] tracking-[-0.015em] text-[var(--text-primary)] sm:text-[50px]">
                      Make something worth a <em className="italic">second look.</em>
                    </h2>
                    <p className="mt-2.5 max-w-xl text-[14px] leading-relaxed text-[var(--text-secondary)] sm:text-[15px]">
                      Create images and video, add references, and refine each frame in conversation.
                    </p>
                  </section>

                  {/* Curated 4-Plate Contact Sheet of Inspiration Starters */}
                  <section aria-label="Example inspiration prompts" className="mt-4 sm:mt-6">
                    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-1 border-b border-[var(--border-subtle)] pb-2">
                      <span className="font-mono-meta text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        Select a brief to draft
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Example inspiration · not generated by FRAME
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:gap-4">
                      {STARTER_PROMPTS.map((starter) => (
                        <button
                          key={starter.id}
                          type="button"
                          onClick={() => {
                            setDraft(starter.prompt);
                            setIntent(starter.kind === "video" ? "video" : "image");
                            composerRef.current?.focus();
                          }}
                          className="group flex flex-col overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-left shadow-[var(--shadow-card)] transition-colors hover:border-[var(--text-primary)]"
                        >
                          <div className="relative aspect-[1.65] sm:aspect-[4/3] w-full overflow-hidden bg-[var(--bg-media-mat)] lg:aspect-[4/3.6]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={starter.imageUrl}
                              alt={starter.alt}
                              className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.035]"
                            />
                            <span className="font-mono-meta absolute left-2 top-2 bg-[#161513]/82 px-1.5 py-0.5 text-[10px] tracking-[0.08em] text-[#f6f3ec]">
                              {starter.frameNo}
                            </span>
                            {starter.kind === "video" && (
                              <span className="font-mono-meta absolute right-2 top-2 bg-[var(--accent)] px-1.5 py-0.5 text-[10px] uppercase tracking-[0.06em] text-[var(--accent-fg)]">
                                Motion
                              </span>
                            )}
                          </div>
                          <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-3">
                            <div>
                              <div className="flex items-start justify-between gap-1.5">
                                <span className="text-[12px] font-medium leading-snug text-[var(--text-primary)] sm:text-[13px]">
                                  {starter.category}
                                </span>
                                <ArrowUpRight
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent)]"
                                  aria-hidden="true"
                                />
                              </div>
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--text-secondary)] sm:text-xs">
                                {starter.label}
                              </p>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                </div>
              ) : (
                <div className="flex flex-col gap-10 pb-8">
                  {timeline.map((item) => {
                    if (item.kind === "user") {
                      return (
                        <div key={item.id} className="fade-in flex flex-col items-end gap-2">
                          <span className="font-mono-meta text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                            Brief
                          </span>
                          {item.attachments.length > 0 && (
                            <div className="flex flex-wrap justify-end gap-2">
                              {item.attachments.map((att) => (
                                <div
                                  key={att.id}
                                  className="flex items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-secondary)]"
                                >
                                  {att.previewUrl ? (
                                    <Thumbnail key={att.previewUrl} src={att.previewUrl} className="size-10" />
                                  ) : att.kind === "artifact" ? (
                                    <CornerDownRight className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                                  ) : att.kind === "url" ? (
                                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : (
                                    <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                  )}
                                  <span className="max-w-[200px] truncate">{att.name}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="max-w-[88%] border-r-2 border-[var(--text-primary)] bg-[var(--bg-subtle)]/75 px-4 py-3 text-[15px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words sm:max-w-[74%]">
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
                      <article key={item.id} className="fade-in flex flex-col gap-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-meta text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                            Frame
                          </span>
                          <span className="h-px flex-1 bg-[var(--border-subtle)]" aria-hidden="true" />
                        </div>

                        {showActivity && (
                          <ActivityIndicator
                            response={r}
                            busyAction={busyAction}
                            onStop={handleStop}
                            onRecover={handleRecover}
                          />
                        )}

                        {r.outputText && (
                          <div className="max-w-[68ch] text-[15px] leading-[1.68] text-[var(--text-primary)] whitespace-pre-wrap break-words">
                            {r.outputText}
                          </div>
                        )}

                        {r.pendingInputs.map((pi) => (
                          <PendingInputCard
                            key={pi.inputId}
                            pendingInput={pi}
                            disabled={busyAction}
                            hasPendingSubmission={r.hasPendingSubmission}
                            onSubmit={(answer) => handleAnswerInput(r.localId, answer)}
                            onRecover={() => handleRecover(r.localId)}
                          />
                        ))}

                        {r.plans?.map((plan) => (
                          <PlanCard
                            key={`${plan.id}-${plan.revision}`}
                            plan={plan}
                            disabled={busyAction || !session?.configured}
                            onSave={async (planId, payload) => {
                              const updated = await updatePlan(planId, {
                                conversationId: r.conversationId,
                                expectedRevision: payload.expectedRevision,
                                title: payload.title,
                                steps: payload.steps.map((s) => ({
                                  id: s.id,
                                  label: s.label,
                                  endpointId: s.endpointId ?? null,
                                  modelPinned: s.modelPinned,
                                  requiresApproval: s.requiresApproval,
                                })),
                              });
                              setActiveConversation((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      responses: prev.responses.map((resp) =>
                                        resp.localId === r.localId
                                          ? {
                                              ...resp,
                                              plans: (resp.plans ?? []).map((p) => (p.id === planId ? updated : p)),
                                            }
                                          : resp,
                                      ),
                                    }
                                  : prev,
                              );
                              setNotice("Plan updated");
                            }}
                            onRun={async (planId, expectedRevision) => {
                              const nextResp = await runPlan(planId, {
                                conversationId: r.conversationId,
                                expectedRevision,
                              });
                              mergeSnapshotIntoConversation(nextResp);
                              if (nextResp.providerResponseId && isActiveStatus(nextResp.status)) {
                                startObserving(nextResp.localId, nextResp.conversationId);
                              }
                            }}
                          />
                        ))}

                        {r.artifacts.length > 0 && (
                          <div className="space-y-3">
                            {r.artifacts.length >= 2 && (
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => setComparePair([r.artifacts[0]!, r.artifacts[1]!])}
                                  className="inline-flex min-h-[34px] items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                >
                                  <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Compare plates
                                </button>
                              </div>
                            )}
                            <div
                              className={`grid justify-items-start gap-4 ${
                                r.artifacts.length === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
                              }`}
                            >
                              {r.artifacts.map((art) => (
                                <ArtifactCard
                                  key={`${art.localId}-${art.revision ?? 1}`}
                                  artifact={art}
                                  frameIndex={artifactPlateIndex.get(art.localId)}
                                  isRefined={item.isRefinementResponse}
                                  promptHint={item.promptHint}
                                  disableRefine={activeInThread}
                                  onOpen={setLightboxArtifact}
                                  onRefine={handleRefine}
                                  onRefresh={handleRefreshArtifact}
                                  onSelectFinal={
                                    r.providerResponseId
                                      ? (selectedArt) => {
                                          void selectFinalArtifacts(r.localId, {
                                            artifactIds: [selectedArt.localId],
                                            expectedSequenceNumber: r.sequence,
                                          })
                                            .then((updated) => {
                                              mergeSnapshotIntoConversation(updated);
                                              setNotice("Selected final deliverable");
                                            })
                                            .catch((err) => {
                                              setBannerError(err instanceof Error ? err.message : "Could not mark final plate.");
                                            });
                                        }
                                      : undefined
                                  }
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {r.partialErrors.length > 0 && (
                          <div className="border-l-2 border-[var(--warning)] bg-[var(--warning-bg)] px-4 py-3 text-xs text-[var(--warning)]">
                            <details><summary className="font-medium">Some steps could not complete · Details</summary>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[var(--text-secondary)]">
                              {r.partialErrors.map((msg, idx) => (
                                <li key={idx}>{msg}</li>
                              ))}
                            </ul></details>
                          </div>
                        )}

                        {r.error && !r.hasPendingSubmission && (
                          <div className="border-l-2 border-[var(--danger)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
                            <p>{r.error.code.startsWith("PROVIDER_") && r.error.code !== "PROVIDER_REJECTED"
                              ? r.error.message
                              : r.error.recoverable ? "Reconnect to check this request." : "This request couldn’t finish. Review the details before trying again."}</p>
                            <details className="mt-2 text-xs text-[var(--text-secondary)]">
                              <summary>Request details</summary>
                              <p className="mt-1">{r.error.code} · {r.error.message}</p>
                            </details>
                            {r.status === "failed" && item.promptHint && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDraft(item.promptHint ?? "");
                                  composerRef.current?.focus();
                                }}
                                className="mt-2.5 inline-flex min-h-[36px] items-center border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                              >
                                Draft again
                              </button>
                            )}
                          </div>
                        )}

                        {isTerminalStatus(r.status) && !r.error && r.status === "cancelled" && (
                          <p className="font-mono-meta text-xs text-[var(--text-muted)]">Stopped. Edit your brief below to start again.</p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {showJumpToLatest && activeView === "studio" && (
            <div className="pointer-events-none sticky bottom-1 flex h-0 -translate-y-10 justify-center [&_button]:pointer-events-auto">
              <button
                type="button"
                onClick={scrollToLatest}
                className="inline-flex min-h-[36px] items-center gap-1.5 bg-[var(--text-primary)] px-4 text-xs font-medium text-[var(--bg-surface)] shadow-[var(--shadow-card)] hover:bg-[var(--accent)]"
              >
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                Jump to latest
              </button>
            </div>
          )}
        </div>

        {/* Sticky creative brief composer footer (Studio view) */}
        {activeView === "studio" && (
          <div className="brief-footer max-h-[48dvh] shrink-0 overflow-y-auto border-t border-[var(--border-subtle)] bg-[var(--bg-workspace)]/95 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 sm:px-8">
            <div className="mx-auto w-full max-w-[960px] space-y-2.5">
              {/* Calm, honest service availability strip instead of intrusive dev alert */}
              {session && !session.configured && (
                <details className="group border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--warning)]"
                      />
                      <span className="font-medium text-[var(--text-primary)]">
                        Generation isn’t set up
                      </span>
                      <span className="hidden text-[var(--text-muted)] sm:inline">
                        — You can still explore starters, draft briefs, and save recipes.
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[var(--text-muted)]">
                      Setup details
                      <ChevronDown
                        className="h-3.5 w-3.5 transition-transform group-open:rotate-180"
                        aria-hidden="true"
                      />
                    </span>
                  </summary>
                  <p className="mt-2 border-t border-[var(--border-subtle)] pt-2 leading-relaxed text-[var(--text-secondary)]">
                    The studio owner needs an active fal account and a restricted{" "}
                    <code className="font-mono-meta bg-[var(--bg-subtle)] px-1 py-0.5 text-[var(--text-primary)]">
                      FAL_KEY
                    </code>{" "}
                    in{" "}
                    <code className="font-mono-meta bg-[var(--bg-subtle)] px-1 py-0.5 text-[var(--text-primary)]">
                      .env.local
                    </code>{" "}
                    and, in production, DEMO_ACCESS_CODE and a SESSION_SECRET of at least 32 characters. Restart after setup.
                  </p>
                </details>
              )}

              <Composer
                value={draft}
                onChange={setDraft}
                intent={intent}
                onIntentChange={setIntent}
                settings={generationSettings}
                onSettingsChange={setGenerationSettings}
                configured={Boolean(session?.configured)}
                attachments={attachments}
                onAttachFile={handleAttachFile}
                onAttachUrl={handleAttachUrl}
                onRemoveAttachment={handleRemoveAttachment}
                onSaveRecipe={() => {
                  setSaveRecipeName(draft.trim().slice(0, 42));
                  setSaveRecipeError(null);
                  setSaveRecipeOpen(true);
                }}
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
        )}
      </main>
      </div>

      <ArtifactModal
        artifact={lightboxArtifact}
        onClose={closeLightbox}
        onRefine={handleRefine}
        openSource={activeView === "library" && lightboxArtifact && "conversationId" in lightboxArtifact &&
          lightboxArtifact.conversationId !== activeId
          ? () => void handleSelectConversation(String(lightboxArtifact.conversationId)) : undefined}
        disableRefine={activeInThread}
      />

      <CompareModal
        left={comparePair?.[0] ?? null}
        right={comparePair?.[1] ?? null}
        onClose={() => setComparePair(null)}
      />

      {accountOpen && (
        <AccountModal
          account={session?.account ?? null}
          onClose={() => setAccountOpen(false)}
          onAccountChange={(nextAccount: AccountDTO | null) => {
            setSession((prev) => (prev ? { ...prev, account: nextAccount } : prev));
            void refreshHistory();
            void refreshRecipesList();
            if (activeView === "library") void refreshLibrary();
            setNotice(nextAccount ? `Signed in as ${nextAccount.displayName}` : "Signed out");
          }}
          onDataDeleted={() => {
            setConversations([]);
            setRecipes([]);
            setLibraryArtifacts([]);
            resetConversation();
            setNotice("Local studio data deleted");
          }}
        />
      )}

      {shareOpen && activeConversation && (
        <ShareModal
          conversationId={activeConversation.localId}
          conversationTitle={activeConversation.title}
          onClose={() => setShareOpen(false)}
        />
      )}

      {showAccessGate && <AccessGateModal onUnlock={handleUnlock} />}

      {saveRecipeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Save recipe"
          onKeyDown={e => {
            if (e.key === "Escape" && !savingRecipe) setSaveRecipeOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/65 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSaveRecipeOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveComposerRecipe}
            className="fade-in w-full max-w-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-composer)]"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl text-[var(--text-primary)]">Save as recipe</h2>
              <button
                type="button"
                onClick={() => setSaveRecipeOpen(false)}
                aria-label="Close save recipe dialog"
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Saved recipes live in this session and never trigger automatic generation.
            </p>
            <label htmlFor="quick-recipe-name" className="mt-4 block text-xs font-medium text-[var(--text-secondary)]">
              Recipe name
            </label>
            <input
              id="quick-recipe-name"
              type="text"
              maxLength={60}
              value={saveRecipeName}
              onChange={(e) => {
                setSaveRecipeError(null);
                setSaveRecipeName(e.target.value);
              }}
              autoFocus
              className="mt-1.5 min-h-[42px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-3 text-sm text-[var(--text-primary)]"
            />
            {saveRecipeError && <p role="alert" className="mt-2 text-xs text-[var(--danger)]">{saveRecipeError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveRecipeOpen(false)}
                className="min-h-[40px] border border-[var(--border-subtle)] px-4 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRecipe}
                className="min-h-[40px] bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {savingRecipe ? "Saving…" : "Save recipe"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
