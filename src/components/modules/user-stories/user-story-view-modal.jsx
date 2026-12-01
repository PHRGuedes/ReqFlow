"use client";

import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { X, Eye, Calendar, Tag, Check, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { PriorityBadge, TypeBadge, StatusBadge } from "@/components/ui/badge";
import { RequirementViewModal } from "@/components/modules/requirements/requirement-view-modal";

const STATUS_LABELS = {
  backlog: "Product Backlog",
  todo: "A Fazer",
  in_progress: "Em Progresso",
  done: "Concluído",
};

const STATUS_BADGE_STYLES = {
  backlog:
    "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
  todo: "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60",
  in_progress:
    "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60",
  done: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60",
};

/**
 * Modal de visualização completa de uma User Story em modo estritamente somente leitura.
 * Não possui ações de edição, exclusão ou movimentação de sprint/status.
 */
export function UserStoryViewModal({
  isOpen,
  onClose,
  story,
  sprintName = null,
}) {
  const supabase = useMemo(() => createClient(), []);

  const [fetchedDetails, setFetchedDetails] = useState({
    storyId: null,
    storyData: null,
    linkedRequirements: [],
  });
  const [viewingReqState, setViewingReqState] = useState({
    forStoryId: null,
    requirement: null,
  });

  const viewingRequirement =
    viewingReqState.forStoryId === story?.id ? viewingReqState.requirement : null;

  const setViewingRequirement = (req) =>
    setViewingReqState({ forStoryId: story?.id || null, requirement: req });

  // Fechar com tecla ESC (respeitando modal filho de requisito se estiver aberto)
  useEffect(() => {
    if (!isOpen || viewingRequirement) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, viewingRequirement, onClose]);

  // Busca campos completos da história (caso faltem) e requisitos vinculados
  useEffect(() => {
    if (!isOpen || !story?.id) return;

    let cancelled = false;
    const storyId = story.id;

    async function fetchStoryDetails() {
      try {
        const needsStoryFetch =
          story.as_a === undefined ||
          story.i_want === undefined ||
          story.so_that === undefined;

        const [storyRowRes, linksRes] = await Promise.all([
          needsStoryFetch
            ? supabase
                .from("user_stories")
                .select(
                  "id, project_id, code, title, as_a, i_want, so_that, status, priority, sprint_id, created_at"
                )
                .eq("id", storyId)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          supabase
            .from("requirement_user_stories")
            .select(
              "requirement_id, requirement:requirements(id, code, title, status, type, priority)"
            )
            .eq("user_story_id", storyId),
        ]);

        if (cancelled) return;

        const reqs = (linksRes?.data || [])
          .map((row) => row.requirement)
          .filter(Boolean)
          .sort((a, b) => (a.code || "").localeCompare(b.code || ""));

        setFetchedDetails({
          storyId,
          storyData: storyRowRes?.data ? { ...story, ...storyRowRes.data } : story,
          linkedRequirements: reqs,
        });
      } catch (err) {
        console.warn("Erro ao carregar detalhes da User Story:", err);
        if (!cancelled) {
          setFetchedDetails({
            storyId,
            storyData: story,
            linkedRequirements: [],
          });
        }
      }
    }

    fetchStoryDetails();

    return () => {
      cancelled = true;
    };
  }, [isOpen, story, supabase]);

  if (!isOpen || !story || typeof document === "undefined") return null;

  const isLoaded = fetchedDetails.storyId === story.id;
  const isLoadingDetails = !isLoaded;
  const displayStory = isLoaded && fetchedDetails.storyData ? fetchedDetails.storyData : story;
  const linkedRequirements = isLoaded ? fetchedDetails.linkedRequirements : [];
  const resolvedStatus = displayStory.status || "backlog";

  const modalContent = (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center z-[100] p-4 animate-in fade-in duration-150"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="us-view-modal-title"
          className="bg-white dark:bg-[#0f172a] rounded-2xl w-full max-w-2xl max-h-[88vh] shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50/70 dark:bg-slate-900/60 shrink-0">
            <div className="min-w-0 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold text-xs border border-blue-200 dark:border-blue-800 font-mono">
                  {displayStory.code}
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                    sprintName
                      ? "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/60"
                      : "bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <Calendar className="w-3 h-3" />
                  <span>{sprintName || "Sem Sprint"}</span>
                </span>

                <PriorityBadge priority={displayStory.priority} />

                <span
                  className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                    STATUS_BADGE_STYLES[resolvedStatus] || STATUS_BADGE_STYLES.backlog
                  }`}
                >
                  {STATUS_LABELS[resolvedStatus] || "Product Backlog"}
                </span>

                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  <Eye className="w-3 h-3" />
                  Somente Leitura
                </span>
              </div>

              <h2
                id="us-view-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white leading-snug"
              >
                {displayStory.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar visualização da User Story"
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 overflow-y-auto space-y-5 flex-1">
            {/* Padrão Persona: Como / Quero / Para */}
            <div className="bg-slate-50/90 dark:bg-slate-950/70 rounded-xl p-5 border border-slate-200/80 dark:border-slate-800 space-y-2.5 text-sm">
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                <strong className="text-slate-900 dark:text-white font-semibold">
                  Como
                </strong>{" "}
                {displayStory.as_a || "usuário"},
              </p>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                <strong className="text-blue-600 dark:text-blue-400 font-semibold">
                  Quero
                </strong>{" "}
                {displayStory.i_want || "..."},
              </p>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                <strong className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  Para
                </strong>{" "}
                {displayStory.so_that || "..."}.
              </p>
            </div>

            {/* Requisitos Atendidos */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  <Tag className="w-3.5 h-3.5 text-slate-400" />
                  <span>Requisitos Atendidos ({linkedRequirements.length})</span>
                </div>
                {linkedRequirements.length > 0 && (
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    Clique em um requisito para visualizar
                  </span>
                )}
              </div>

              {isLoadingDetails ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                  <span>Carregando requisitos vinculados...</span>
                </div>
              ) : linkedRequirements.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400 dark:text-slate-500 text-center italic">
                  Nenhum requisito vinculado a esta User Story.
                </div>
              ) : (
                <div className="space-y-2">
                  {linkedRequirements.map((req) => (
                    <button
                      key={req.id}
                      type="button"
                      onClick={() => setViewingRequirement(req)}
                      title={`Visualizar detalhes completos de ${req.code}`}
                      className="w-full text-left p-3 rounded-xl bg-white dark:bg-slate-900/50 hover:bg-blue-50/60 dark:hover:bg-blue-950/30 border border-slate-200/80 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-800 transition-all flex items-center justify-between gap-3 cursor-pointer group"
                    >
                      <div className="min-w-0 flex items-center gap-2.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-[11px] border border-slate-200 dark:border-slate-700 font-mono inline-flex items-center gap-1 shrink-0">
                          <span>{req.code}</span>
                          {req.status === "approved" && (
                            <Check className="w-3 h-3 text-emerald-500" />
                          )}
                        </span>
                        {req.type && <TypeBadge type={req.type} />}
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                          {req.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {req.status && <StatusBadge status={req.status} />}
                        <span className="p-1.5 rounded-lg text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 group-hover:bg-blue-100/70 dark:group-hover:bg-blue-950/60 transition-colors">
                          <Eye className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Footer — Apenas Fechar (Somente Leitura) */}
          <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-end shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl transition-colors cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>

      {/* Drill-down somente leitura para qualquer Requisito vinculado */}
      <RequirementViewModal
        isOpen={Boolean(viewingRequirement)}
        onClose={() => setViewingRequirement(null)}
        requirementId={viewingRequirement?.id}
        initialRequirement={viewingRequirement}
        siblingRequirements={linkedRequirements}
        onSelectSibling={(req) => setViewingRequirement(req)}
        zIndexClass="z-[120]"
      />
    </>
  );

  return createPortal(modalContent, document.body);
}
