"use client";

import React, { useState } from "react";
import { ArrowUpRight, Pencil, Bookmark, Plus, Trash2, Check, X } from "lucide-react";
import type { CreativeIntent, RecipeDTO } from "@/lib/shared/contracts";

interface RecipesViewProps {
  recipes: RecipeDTO[];
  loading: boolean;
  onUseRecipe: (recipe: RecipeDTO) => void;
  onCreateRecipe: (input: { name: string; prompt: string; intent: CreativeIntent }) => Promise<void>;
  onUpdateRecipe: (id: string, patch: { name: string; prompt: string; intent: CreativeIntent }) => Promise<void>;
  onDeleteRecipe: (id: string) => Promise<void>;
}

export function RecipesView({
  recipes,
  loading,
  onUseRecipe,
  onCreateRecipe,
  onUpdateRecipe,
  onDeleteRecipe,
}: RecipesViewProps) {
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [intent, setIntent] = useState<CreativeIntent>("auto");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const resetForm = () => {
    setCreating(false);
    setEditingId(null);
    setName("");
    setPrompt("");
    setIntent("auto");
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim()) {
      setError("Enter both a short name and a prompt.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (editingId) {
        await onUpdateRecipe(editingId, { name: name.trim(), prompt: prompt.trim(), intent });
      } else {
        await onCreateRecipe({ name: name.trim(), prompt: prompt.trim(), intent });
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save recipe.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Saved creative recipes" className="mx-auto w-full max-w-[920px] py-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div>
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Reusable briefs
          </p>
          <h2 className="font-display mt-2 text-3xl leading-tight text-[var(--text-primary)] sm:text-4xl">
            Creative recipes
          </h2>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Reuse a brief as a draft. You decide when to send it.
          </p>
        </div>
        {!creating && !editingId && (
          <button
            type="button"
            onClick={() => {
              resetForm();
              setCreating(true);
            }}
            className="inline-flex min-h-[42px] items-center gap-2 bg-[var(--text-primary)] px-4 text-sm font-medium text-[var(--bg-surface)] transition-colors hover:bg-[var(--accent)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New recipe
          </button>
        )}
      </div>

      {(creating || editingId) && (
        <form
          onSubmit={handleSave}
          className="fade-in mt-6 space-y-4 border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-2xl text-[var(--text-primary)]">
              {editingId ? "Edit recipe" : "Save a recipe"}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              aria-label="Cancel recipe form"
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <div>
              <label htmlFor="recipe-name" className="block text-xs font-medium text-[var(--text-secondary)]">
                Name
              </label>
              <input
                id="recipe-name" autoFocus
                type="text"
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Warm ceramic packshot"
                className="mt-1.5 min-h-[42px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>
            <div>
              <label htmlFor="recipe-intent" className="block text-xs font-medium text-[var(--text-secondary)]">
                Intent
              </label>
              <select
                id="recipe-intent"
                value={intent}
                onChange={(e) => setIntent(e.target.value as CreativeIntent)}
                className="mt-1.5 min-h-[42px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="auto">Auto</option>
                <option value="image">Image</option>
                <option value="video">Video</option>
                <option value="audio">Audio</option>
                <option value="3d">3D</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="recipe-prompt" className="block text-xs font-medium text-[var(--text-secondary)]">
              Brief prompt
            </label>
            <textarea
              id="recipe-prompt"
              rows={3}
              maxLength={4000}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Subject, lighting, surface texture, composition…"
              className="mt-1.5 w-full resize-y border border-[var(--border-strong)] bg-[var(--bg-workspace)] p-3 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>
          {error && <p role="alert" className="text-xs text-[var(--danger)]">{error}</p>}
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[40px] items-center gap-1.5 bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {busy ? "Saving…" : "Save recipe"}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex min-h-[40px] items-center border border-[var(--border-subtle)] px-4 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && !creating && !editingId && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{error}</p>}
      {loading ? (
        <p role="status" className="py-12 text-sm text-[var(--text-muted)]">Loading recipes…</p>
      ) : recipes.length === 0 && !creating ? (
        <div className="mt-8  px-6 py-14 text-center">
          <Bookmark aria-hidden="true" strokeWidth={1.25} className="mx-auto mb-4 size-9 text-[var(--accent)]" />
          <p className="font-display text-3xl text-[var(--text-primary)]">No saved recipes yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-secondary)]">
            Choose New recipe or bookmark a draft in the studio. Recipes keep the wording and intent. Add references each time.
          </p>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          {recipes.map((recipe) => (
            <li
              key={recipe.localId}
              className="flex flex-col gap-3 p-4 transition-colors hover:bg-[var(--bg-surface)] sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-2xl leading-tight text-[var(--text-primary)]">{recipe.name}</h3>
                  <span className="font-mono-meta text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    {recipe.intent}
                  </span>
                </div>
                <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
                  {recipe.prompt}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUseRecipe(recipe)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--text-primary)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
                >
                  Use brief
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(recipe.localId);
                    setCreating(false);
                    setName(recipe.name);
                    setPrompt(recipe.prompt);
                    setIntent(recipe.intent);
                    setError(null);
                  }}
                  aria-label={`Edit recipe ${recipe.name}`}
                  className="inline-flex h-[38px] w-[38px] items-center justify-center border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm("Delete this recipe? This cannot be undone.")) return;
                    setBusy(true);
                    setError(null);
                    try {
                      await onDeleteRecipe(recipe.localId);
                      if (editingId === recipe.localId) resetForm();
                    } catch {
                      setError("Couldn’t delete the recipe. Please try again.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                  aria-label={`Delete recipe ${recipe.name}`}
                  className="inline-flex h-[38px] w-[38px] items-center justify-center border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
