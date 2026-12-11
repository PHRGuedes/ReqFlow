"use client";

import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Eye,
  History,
  MessageSquare,
  GitBranch,
  AlertTriangle,
  Loader2,
  User,
  BookOpen,
  FileCheck2,
  HelpCircle,
  FileText,
  Layers,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { TypeBadge, PriorityBadge, StatusBadge } from "@/components/ui/badge";
import {
  PRIORITY_LABELS,
  REQUIREMENT_STATUS_LABELS,
  normalizeRequirementStatus,
} from "@/lib/constants/statuses";
import {
  getRequirementCommentsAction,
  getRequirementDependenciesAction,
} from "@/app/actions/requirements";

const DEPENDENCY_TYPE_LABELS = {
  depends_on: "Depende de",
  complements: "Complementa",
  refines: "Refina",
  conflict: "Conflita com",
};

const DEPENDENCY_TYPE_COLORS = {
  depends_on:
    "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800/60",
  complements:
    "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60",
  refines:
    "bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-400 border-purple-200 dark:border-purple-800/60",
  conflict:
    "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/60",
};

const COLS_FULL =
  "id, code, title, description, type, priority, status, justification, source, acceptance_criteria, rejection_reason, responsible_id, project_id, current_version, created_at, updated_at, profiles:responsible_id(full_name)";

const COLS_SAFE =
  "id, code, title, description, type, priority, status, justification, source, acceptance_criteria, responsible_id, project_id, current_version, created_at, updated_at, profiles:responsible_id(full_name)";

/**
 * Modal de visualização completa de um Requisito em modo estritamente somente leitura.
 * Não possui ações de edição, exclusão, restauração ou adição de registros.
 */
export function RequirementViewModal({
  isOpen,
  onClose,
  requirementId,
  initialRequirement = null,
  siblingRequirements = [],
  onSelectSibling = null,
  zIndexClass = "z-[110]",
}) {
  const supabase = useMemo(() => createClient(), []);

  const [fetchedData, setFetchedData] = useState({
    id: null,
    requirement: null,
    versions: [],
    comments: [],
    dependencies: [],
    impactedStories: [],
  });
  const [tabState, setTabState] = useState({
    forId: null,
    rightTab: "versions",
    selectedVersionForDiff: null,
  });

  const rightTab = tabState.forId === requirementId ? tabState.rightTab : "versions";
  const selectedVersionForDiff =
    tabState.forId === requirementId ? tabState.selectedVersionForDiff : null;

  const setRightTab = (nextTab) =>
    setTabState((prev) => ({
      forId: requirementId,
      rightTab: nextTab,
      selectedVersionForDiff: prev.forId === requirementId ? prev.selectedVersionForDiff : null,
    }));

  const setSelectedVersionForDiff = (ver) =>
    setTabState((prev) => ({
      forId: requirementId,
      rightTab: prev.forId === requirementId ? prev.rightTab : "versions",
      selectedVersionForDiff: ver,
    }));

  // Fechar com tecla ESC
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Carrega detalhes completos do requisito e painel lateral em paralelo
  useEffect(() => {
    if (!isOpen || !requirementId) return;

    let cancelled = false;

    async function fetchRequirementDetails() {
      try {
        const fetchReqRow = async () => {
          let res = await supabase
            .from("requirements")
            .select(COLS_FULL)
            .eq("id", requirementId)
            .maybeSingle();

          if (
            res.error &&
            (res.error.message?.includes("rejection_reason") ||
              res.error.code === "42703")
          ) {
            res = await supabase
              .from("requirements")
              .select(COLS_SAFE)
              .eq("id", requirementId)
              .maybeSingle();
          }
          return res.data || null;
        };

        const [reqRow, versionsRes, commentsRes, depsRes] = await Promise.all([
          fetchReqRow(),
          supabase
            .from("requirement_versions")
            .select("*, profiles(full_name)")
            .eq("requirement_id", requirementId)
            .order("version_number", { ascending: false }),
          getRequirementCommentsAction(requirementId).catch(() => ({
            success: false,
            data: [],
          })),
          getRequirementDependenciesAction(requirementId).catch(() => ({
            success: false,
            dependencies: [],
            impactedStories: [],
          })),
        ]);

        if (cancelled) return;

        const resolvedReq = reqRow
          ? {
              ...reqRow,
              responsible_name:
                reqRow.profiles?.full_name || initialRequirement?.responsible_name || null,
            }
          : initialRequirement;

        const rawVersions = versionsRes?.data || [];
        let resolvedVersions = [];
        if (rawVersions.length > 0) {
          resolvedVersions = rawVersions.map((v) => ({
            id: v.id,
            versionNumber: v.version_number,
            version: `v${v.version_number}`,
            author: v.profiles?.full_name || "Membro da equipe",
            date: new Date(v.created_at).toLocaleString("pt-BR", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }),
            comment: v.change_summary,
            snapshot: v.snapshot || null,
          }));
        } else if (resolvedReq) {
          resolvedVersions = [
            {
              id: "v1-default",
              versionNumber: resolvedReq.current_version || 1,
              version: `v${resolvedReq.current_version || 1}`,
              author: resolvedReq.responsible_name || "Membro da equipe",
              date: "Criação inicial",
              comment: "Criação inicial do requisito.",
              snapshot: {
                title: resolvedReq.title,
                description: resolvedReq.description,
                priority: resolvedReq.priority,
                status: resolvedReq.status,
                justification: resolvedReq.justification,
                source: resolvedReq.source,
                acceptance_criteria: resolvedReq.acceptance_criteria,
              },
            },
          ];
        }

        setFetchedData({
          id: requirementId,
          requirement: resolvedReq,
          versions: resolvedVersions,
          comments: commentsRes?.success ? commentsRes.data || [] : [],
          dependencies: depsRes?.success ? depsRes.dependencies || [] : [],
          impactedStories: depsRes?.success ? depsRes.impactedStories || [] : [],
        });
      } catch (err) {
        console.warn("Erro ao carregar detalhes do requisito para visualização:", err);
        if (!cancelled) {
          setFetchedData({
            id: requirementId,
            requirement: initialRequirement,
            versions: [],
            comments: [],
            dependencies: [],
            impactedStories: [],
          });
        }
      }
    }

    fetchRequirementDetails();

    return () => {
      cancelled = true;
    };
  }, [isOpen, requirementId, initialRequirement, supabase]);

  if (!isOpen || typeof document === "undefined") return null;

  const isLoaded = fetchedData.id === requirementId;
  const isLoading = !isLoaded;
  const requirement = isLoaded ? fetchedData.requirement : initialRequirement;
  const versions = isLoaded ? fetchedData.versions : [];
  const comments = isLoaded ? fetchedData.comments : [];
  const dependencies = isLoaded ? fetchedData.dependencies : [];
  const impactedStories = isLoaded ? fetchedData.impactedStories : [];

  const normalizedStatus = normalizeRequirementStatus(requirement?.status);
  const hasSiblings = Array.isArray(siblingRequirements) && siblingRequirements.length > 1;

  const modalContent = (
    <div
      onClick={onClose}
      className={`fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center ${zIndexClass} p-4 animate-in fade-in duration-150`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="req-view-modal-title"
        className="bg-white dark:bg-[#0f172a] rounded-2xl w-full max-w-5xl max-h-[90vh] shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50/70 dark:bg-slate-900/60 shrink-0">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold text-xs border border-blue-200 dark:border-blue-800 font-mono">
                {requirement?.code || "REQ"}
              </span>
              {requirement?.type && <TypeBadge type={requirement.type} />}
              {requirement?.priority && <PriorityBadge priority={requirement.priority} />}
              {requirement?.status && <StatusBadge status={normalizedStatus} />}
              {requirement?.current_version && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-mono">
                  v{requirement.current_version}
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                <Eye className="w-3 h-3" />
                Somente Leitura
              </span>
            </div>

            <h2
              id="req-view-modal-title"
              className="text-base font-bold text-slate-900 dark:text-white leading-snug"
            >
              {requirement?.title || (isLoading ? "Carregando requisito..." : "Sem título")}
            </h2>

            {/* Navegação rápida entre requisitos da mesma User Story */}
            {hasSiblings && onSelectSibling && (
              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                  Requisitos vinculados:
                </span>
                {siblingRequirements.map((sib) => {
                  const isActive = sib.id === requirementId;
                  return (
                    <button
                      key={sib.id}
                      type="button"
                      onClick={() => !isActive && onSelectSibling(sib)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                        isActive
                          ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400"
                      }`}
                    >
                      {sib.code}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar visualização do requisito"
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {isLoading && !requirement?.description ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400 dark:text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600 dark:text-blue-400" />
              <span className="text-xs font-medium">
                Carregando detalhes completos do requisito...
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Coluna Esquerda: Especificação Completa (7 cols) */}
              <div className="lg:col-span-7 space-y-4">
                {/* Motivo da Não Aprovação (se houver) */}
                {normalizedStatus === "not_approved" && requirement?.rejection_reason && (
                  <div className="p-4 rounded-2xl bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>Motivo da Não Aprovação</span>
                    </div>
                    <p className="text-xs text-rose-800 dark:text-rose-200 leading-relaxed whitespace-pre-wrap">
                      {requirement.rejection_reason}
                    </p>
                  </div>
                )}

                {/* Descrição */}
                <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <FileText className="w-3.5 h-3.5 text-blue-500" />
                    <span>Descrição do Requisito</span>
                  </div>
                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {requirement?.description || "Nenhuma descrição informada."}
                  </p>
                </div>

                {/* Justificativa */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/40 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <HelpCircle className="w-3.5 h-3.5 text-amber-500" />
                    <span>Justificativa</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {requirement?.justification || (
                      <span className="italic text-slate-400 dark:text-slate-500">
                        Não informada.
                      </span>
                    )}
                  </p>
                </div>

                {/* Critérios de Aceitação */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/40 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <FileCheck2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Critério de Aceitação</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {requirement?.acceptance_criteria || (
                      <span className="italic text-slate-400 dark:text-slate-500">
                        Não informado.
                      </span>
                    )}
                  </p>
                </div>

                {/* Metadados: Origem & Responsável */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      <BookOpen className="w-3 h-3 text-slate-400" />
                      <span>Fonte / Origem</span>
                    </div>
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {requirement?.source || (
                        <span className="italic text-slate-400 dark:text-slate-500">
                          Não informada
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      <User className="w-3 h-3 text-slate-400" />
                      <span>Stakeholder Responsável</span>
                    </div>
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {requirement?.responsible_name || (
                        <span className="italic text-slate-400 dark:text-slate-500">
                          Não atribuído
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* Coluna Direita: Versões, Decisões e Impacto em Somente Leitura (5 cols) */}
              <div className="lg:col-span-5 bg-slate-50/80 dark:bg-slate-950/60 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 flex flex-col max-h-[540px]">
                {/* Abas */}
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl mb-4 shrink-0">
                  <button
                    type="button"
                    onClick={() => setRightTab("versions")}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      rightTab === "versions"
                        ? "bg-white dark:bg-[#0f172a] text-blue-600 dark:text-blue-400 shadow-2xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    <span>Versões ({versions.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRightTab("comments")}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      rightTab === "comments"
                        ? "bg-white dark:bg-[#0f172a] text-blue-600 dark:text-blue-400 shadow-2xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                    <span>Decisões ({comments.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRightTab("dependencies")}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      rightTab === "dependencies"
                        ? "bg-white dark:bg-[#0f172a] text-blue-600 dark:text-blue-400 shadow-2xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                  >
                    <GitBranch className="w-3.5 h-3.5 shrink-0" />
                    <span>Impacto ({dependencies.length + impactedStories.length})</span>
                  </button>
                </div>

                {/* Aba 1: Histórico de Versões (somente visualização) */}
                {rightTab === "versions" && (
                  <div className="flex-1 overflow-y-auto pr-1 space-y-3">
                    {selectedVersionForDiff?.snapshot && (
                      <div className="p-3.5 rounded-xl bg-white dark:bg-[#0f172a] border border-blue-200 dark:border-blue-800/80 shadow-xs space-y-2 animate-in fade-in">
                        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                          <div>
                            <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
                              Snapshot da {selectedVersionForDiff.version}
                            </span>
                            <p className="text-[10px] text-slate-400">
                              {selectedVersionForDiff.author} • {selectedVersionForDiff.date}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedVersionForDiff(null)}
                            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="space-y-2 text-[11px]">
                          <div>
                            <span className="font-bold text-slate-500 dark:text-slate-400 block">
                              Título:
                            </span>
                            <span className="text-slate-800 dark:text-slate-200">
                              {selectedVersionForDiff.snapshot.title || "—"}
                            </span>
                          </div>
                          <div>
                            <span className="font-bold text-slate-500 dark:text-slate-400 block">
                              Descrição:
                            </span>
                            <p className="text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 p-2 rounded-lg border border-slate-200/70 dark:border-slate-800">
                              {selectedVersionForDiff.snapshot.description || "—"}
                            </p>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <span className="font-bold text-slate-500 dark:text-slate-400 block">
                                Prioridade:
                              </span>
                              <span className="text-slate-800 dark:text-slate-200">
                                {PRIORITY_LABELS[selectedVersionForDiff.snapshot.priority] ||
                                  selectedVersionForDiff.snapshot.priority ||
                                  "—"}
                              </span>
                            </div>
                            <div>
                              <span className="font-bold text-slate-500 dark:text-slate-400 block">
                                Status:
                              </span>
                              <span className="text-slate-800 dark:text-slate-200">
                                {REQUIREMENT_STATUS_LABELS[
                                  normalizeRequirementStatus(
                                    selectedVersionForDiff.snapshot.status
                                  )
                                ] || "—"}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {versions.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400 dark:text-slate-500">
                        Nenhuma versão registrada.
                      </div>
                    ) : (
                      <div className="space-y-3 relative before:absolute before:left-3 before:top-3 before:bottom-3 before:w-0.5 before:bg-blue-200/60 dark:before:bg-blue-900/60">
                        {versions.map((ver, idx) => {
                          const isSelected = selectedVersionForDiff?.version === ver.version;
                          return (
                            <div key={ver.id || idx} className="relative pl-8">
                              <span className="absolute left-1 top-0.5 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px] font-bold ring-4 ring-white dark:ring-slate-900">
                                {ver.version.replace("v", "")}
                              </span>
                              <div
                                onClick={() =>
                                  ver.snapshot &&
                                  setSelectedVersionForDiff(isSelected ? null : ver)
                                }
                                className={`p-2.5 rounded-xl border transition-all ${
                                  ver.snapshot ? "cursor-pointer" : ""
                                } ${
                                  isSelected
                                    ? "bg-blue-50/70 dark:bg-blue-950/40 border-blue-300 dark:border-blue-700"
                                    : "bg-white dark:bg-[#0f172a] border-slate-200/80 dark:border-slate-800 hover:border-blue-200 dark:hover:border-slate-700"
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-bold text-blue-700 dark:text-blue-400">
                                    {ver.version}
                                  </span>
                                  {ver.snapshot && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                      <Eye className="w-3 h-3" />
                                      {isSelected ? "Ocultar" : "Ver snapshot"}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium leading-tight mt-0.5">
                                  {ver.author} • {ver.date}
                                </div>
                                <p className="text-xs text-slate-700 dark:text-slate-300 mt-1 leading-snug">
                                  {ver.comment}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Aba 2: Comentários e Decisões (somente visualização) */}
                {rightTab === "comments" && (
                  <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                    {comments.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400 dark:text-slate-500 bg-white dark:bg-[#0f172a] rounded-xl border border-slate-200 dark:border-slate-800">
                        Nenhum comentário ou decisão registrada neste requisito.
                      </div>
                    ) : (
                      comments.map((c) => (
                        <div
                          key={c.id}
                          className={`p-3 rounded-xl border text-xs space-y-1 ${
                            c.commentType === "decision"
                              ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60"
                              : "bg-white dark:bg-[#0f172a] border-slate-200 dark:border-slate-800"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {c.author}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                c.commentType === "decision"
                                  ? "bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300"
                                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                              }`}
                            >
                              {c.commentType === "decision" ? "Decisão" : "Comentário"}
                            </span>
                          </div>
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                            {c.content}
                          </p>
                          <span className="block text-[10px] text-slate-400">
                            {new Date(c.createdAt).toLocaleString("pt-BR", {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Aba 3: Dependências e Impacto (somente visualização) */}
                {rightTab === "dependencies" && (
                  <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider block">
                        Requisitos Relacionados ({dependencies.length})
                      </span>
                      {dependencies.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400 dark:text-slate-500 bg-white dark:bg-[#0f172a] rounded-xl border border-slate-200 dark:border-slate-800">
                          Nenhuma dependência registrada para este requisito.
                        </div>
                      ) : (
                        dependencies.map((dep) => (
                          <div
                            key={dep.id}
                            className="p-2.5 rounded-xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                  DEPENDENCY_TYPE_COLORS[dep.dependencyType] ||
                                  DEPENDENCY_TYPE_COLORS.depends_on
                                }`}
                              >
                                {DEPENDENCY_TYPE_LABELS[dep.dependencyType] ||
                                  dep.dependencyType}
                              </span>
                              <span className="text-xs font-bold font-mono text-slate-900 dark:text-white">
                                {dep.relatedReq?.code}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                              {dep.relatedReq?.title}
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-blue-500" />
                        <span>User Stories Impactadas ({impactedStories.length})</span>
                      </span>
                      {impactedStories.length === 0 ? (
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                          Nenhuma User Story vinculada a este requisito.
                        </p>
                      ) : (
                        impactedStories.map((us) => (
                          <div
                            key={us.id}
                            className="p-2.5 rounded-xl bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 text-xs"
                          >
                            <span className="font-bold font-mono text-blue-700 dark:text-blue-400">
                              [{us.code}]
                            </span>{" "}
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {us.title}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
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
  );

  return createPortal(modalContent, document.body);
}
