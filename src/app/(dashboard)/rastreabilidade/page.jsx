"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Download,
  Check,
  Network,
  CheckCircle2,
  Loader2,
  Move,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Topbar } from "@/components/layout/topbar";
import { SkeletonTable } from "@/components/ui/skeleton";
import { useProject } from "@/components/layout/project-context";
import { usePermissions } from "@/components/layout/permissions-context";
import { createClient } from "@/lib/supabase/client";
import { getProjectMembersAction } from "@/app/actions/projects";
import { toggleTraceabilityLinkAction } from "@/app/actions/user-stories";

export default function TraceabilityPage() {
  const { activeProject } = useProject();
  const { hasPermission, guardAction } = usePermissions();
  const canEditTraceability =
    hasPermission("requirements_create_edit") || hasPermission("user_stories_manage");
  const supabase = useMemo(() => createClient(), []);

  const [loading, setLoading] = useState(true);
  const [requirements, setRequirements] = useState([]);
  const [userStories, setUserStories] = useState([]);
  const [stakeholders, setStakeholders] = useState([]);
  const [links, setLinks] = useState({});
  const [savingCellKey, setSavingCellKey] = useState(null);
  const [saveFeedback, setSaveFeedback] = useState("");

  // Navegação dinâmica (arraste com botão direito / botão do meio + scroll suave)
  const matrixScrollRef = useRef(null);
  const panStateRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    startScrollLeft: 0,
    startScrollTop: 0,
  });
  const [isPanning, setIsPanning] = useState(false);

  const handleMatrixMouseDown = useCallback((e) => {
    // Ativa o arraste dinâmico ao segurar o botão direito (2) ou botão do meio (1)
    if (e.button !== 2 && e.button !== 1) return;
    const container = matrixScrollRef.current;
    if (!container) return;

    e.preventDefault();
    panStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startScrollLeft: container.scrollLeft,
      startScrollTop: container.scrollTop,
    };
    setIsPanning(true);
  }, []);

  useEffect(() => {
    if (!isPanning) return;

    const handleWindowMouseMove = (e) => {
      if (!panStateRef.current.active) return;
      const container = matrixScrollRef.current;
      if (!container) return;

      const dx = e.clientX - panStateRef.current.startX;
      const dy = e.clientY - panStateRef.current.startY;
      container.scrollLeft = panStateRef.current.startScrollLeft - dx;
      container.scrollTop = panStateRef.current.startScrollTop - dy;
    };

    const stopPanning = () => {
      panStateRef.current.active = false;
      setIsPanning(false);
    };

    window.addEventListener("mousemove", handleWindowMouseMove);
    window.addEventListener("mouseup", stopPanning);
    window.addEventListener("blur", stopPanning);

    return () => {
      window.removeEventListener("mousemove", handleWindowMouseMove);
      window.removeEventListener("mouseup", stopPanning);
      window.removeEventListener("blur", stopPanning);
    };
  }, [isPanning]);

  const scrollMatrixHorizontally = useCallback((delta) => {
    const container = matrixScrollRef.current;
    if (!container) return;
    container.scrollBy({ left: delta, behavior: "smooth" });
  }, []);

  const loadMatrixData = useCallback(async () => {
    if (!activeProject?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);

    try {
      // Disparar membros, requisitos e histórias de usuário em paralelo (Promise.all)
      const [membersRes, reqList, storiesData] = await Promise.all([
        // 1. Buscar stakeholders membros cadastrados no projeto ativo
        getProjectMembersAction(activeProject.id),

        // 2. Buscar Requisitos vinculados ao projeto ativo (via project_id direto e fallback via project_requirements)
        (async () => {
          let list = [];
          try {
            const { data: directReqs, error: directErr } = await supabase
              .from("requirements")
              .select("id, code, title, responsible_id")
              .eq("project_id", activeProject.id)
              .order("code", { ascending: true });

            if (!directErr && directReqs && directReqs.length > 0) {
              list = directReqs;
            }
          } catch {}

          if (list.length === 0) {
            try {
              const { data: linkedReqs } = await supabase
                .from("project_requirements")
                .select("requirement:requirements(id, code, title, responsible_id)")
                .eq("project_id", activeProject.id);

              list = (linkedReqs || [])
                .map((l) => l.requirement)
                .filter(Boolean)
                .sort((a, b) => (a.code || "").localeCompare(b.code || ""));
            } catch {}
          }
          return list;
        })(),

        // 3. Buscar User Stories vinculadas ao projeto ativo
        supabase
          .from("user_stories")
          .select("id, code, title")
          .eq("project_id", activeProject.id)
          .order("code", { ascending: true })
          .then(({ data }) => data || []),
      ]);

      let projectMembers = [];
      if (membersRes?.success && membersRes.data?.length > 0) {
        projectMembers = membersRes.data
          .map((m) => {
            const prof = m.profiles || {};
            const id = prof.id || m.user_id;
            const fullName = prof.full_name || "Membro";
            return {
              id,
              name: fullName.length > 15 ? fullName.split(" ")[0] : fullName,
              fullName,
              role: m.role_in_project,
            };
          })
          .filter((s) => Boolean(s.id));
      }

      setStakeholders(projectMembers);

      if (reqList.length > 0) {
        setRequirements(reqList);
        setUserStories(storiesData || []);

        const reqIds = reqList.map((r) => r.id);
        const newLinks = {};

        // Buscar vínculos reais de requirement_user_stories e requirement_stakeholders em paralelo
        const [usLinksRes, stkLinksRes] = await Promise.all([
          supabase
            .from("requirement_user_stories")
            .select("requirement_id, user_story_id")
            .in("requirement_id", reqIds),
          supabase
            .from("requirement_stakeholders")
            .select("requirement_id, stakeholder_id")
            .in("requirement_id", reqIds),
        ]);

        (usLinksRes?.data || []).forEach((item) => {
          newLinks[`${item.requirement_id}-${item.user_story_id}`] = true;
        });

        (stkLinksRes?.data || []).forEach((item) => {
          newLinks[`${item.requirement_id}-${item.stakeholder_id}`] = true;
        });

        // Vincular também o stakeholder responsável cadastrado diretamente no requisito
        reqList.forEach((r) => {
          if (r.responsible_id) {
            newLinks[`${r.id}-${r.responsible_id}`] = true;
          }
        });

        setLinks(newLinks);
      } else {
        setRequirements([]);
        setUserStories(storiesData || []);
        setLinks({});
      }
    } catch (err) {
      console.warn("Erro ao buscar dados da matriz:", err);
      setRequirements([]);
      setUserStories([]);
    } finally {
      setLoading(false);
    }
  }, [activeProject?.id, supabase]);

  useEffect(() => {
    loadMatrixData();
  }, [loadMatrixData]);

  const toggleLink = async (reqId, targetId, targetType) => {
    const actionType =
      hasPermission("requirements_create_edit")
        ? "requirements_create_edit"
        : "user_stories_manage";

    guardAction(
      actionType,
      async () => {
        const key = `${reqId}-${targetId}`;
        const currentlyLinked = Boolean(links[key]);
        const shouldLink = !currentlyLinked;

        // Atualização otimista imediata na UI
        setLinks((prev) => {
          const next = { ...prev };
          if (shouldLink) {
            next[key] = true;
          } else {
            delete next[key];
          }
          return next;
        });

        setSavingCellKey(key);
        try {
          const res = await toggleTraceabilityLinkAction({
            projectId: activeProject?.id,
            requirementId: reqId,
            targetId,
            targetType,
            shouldLink,
          });

          if (res.success) {
            setSaveFeedback("Vínculo salvo automaticamente");
            setTimeout(() => setSaveFeedback(""), 2500);
          } else {
            // Reverte em caso de erro
            setLinks((prev) => {
              const reverted = { ...prev };
              if (currentlyLinked) {
                reverted[key] = true;
              } else {
                delete reverted[key];
              }
              return reverted;
            });
          }
        } catch (err) {
          console.error("Erro ao salvar vínculo na matriz:", err);
        } finally {
          setSavingCellKey(null);
        }
      },
      "alterar vínculos na Matriz de Rastreabilidade"
    );
  };

  // Cálculo de cobertura por coluna (% de requisitos cobertos)
  const getCoverage = (targetId) => {
    if (!requirements.length) return "0%";
    const linkedCount = requirements.filter((r) => links[`${r.id}-${targetId}`]).length;
    return `${Math.round((linkedCount / requirements.length) * 100)}%`;
  };

  const handleExportCSV = () => {
    const headers = [
      "REQUISITO",
      "TITULO",
      ...userStories.map((u) => u.code),
      ...stakeholders.map((s) => s.name),
    ];
    const rows = requirements.map((req) => [
      req.code,
      `"${(req.title || "").replace(/"/g, '""')}"`,
      ...userStories.map((u) => (links[`${req.id}-${u.id}`] ? "SIM" : "NAO")),
      ...stakeholders.map((s) => (links[`${req.id}-${s.id}`] ? "SIM" : "NAO")),
    ]);

    const csvContent =
      "\uFEFF" + [headers.join(";"), ...rows.map((e) => e.join(";"))].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `matriz_rastreabilidade_${(activeProject?.name || "projeto").replace(/\s+/g, "_")}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Topbar title="Rastreabilidade" />

      <div className="p-6 md:p-8 max-w-7xl w-full mx-auto space-y-6">
        {/* Card da Matriz */}
        <div className="bg-white dark:bg-[#0f172a] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors">
          {/* Header do Card */}
          <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Matriz de Rastreabilidade Bidirecional
                </h2>
                {saveFeedback && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 animate-in fade-in">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{saveFeedback}</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Clique nas células para vincular ou desvincular Requisitos, User Stories e Stakeholders em tempo real.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
              {requirements.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span
                    className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors ${
                      isPanning
                        ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700"
                        : "bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    <Move className="w-3.5 h-3.5 shrink-0" />
                    <span>Botão direito + arraste para mover</span>
                  </span>

                  <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5">
                    <button
                      type="button"
                      onClick={() => scrollMatrixHorizontally(-360)}
                      title="Rolar matriz para a esquerda"
                      aria-label="Rolar matriz para a esquerda"
                      className="p-1.5 text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 hover:bg-white dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollMatrixHorizontally(360)}
                      title="Rolar matriz para a direita"
                      aria-label="Rolar matriz para a direita"
                      className="p-1.5 text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 hover:bg-white dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <button
                onClick={handleExportCSV}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>Exportar CSV</span>
              </button>
            </div>
          </div>

          {/* Grid da Matriz */}
          {loading ? (
            <SkeletonTable rows={7} columns={6} />
          ) : requirements.length === 0 ? (
            <div className="py-16 text-center text-slate-400 dark:text-slate-500 text-xs flex flex-col items-center justify-center gap-2">
              <Network className="w-8 h-8 text-slate-300 dark:text-slate-600 stroke-1" />
              <p className="font-semibold text-slate-600 dark:text-slate-300">
                Nenhum requisito cadastrado neste projeto ainda.
              </p>
              <p className="text-slate-400 dark:text-slate-500">
                Cadastre requisitos e vincule-os a user stories para visualizar a matriz cruzada.
              </p>
            </div>
          ) : (
            <div
              ref={matrixScrollRef}
              onMouseDown={handleMatrixMouseDown}
              onContextMenu={(e) => e.preventDefault()}
              className={`overflow-auto max-h-[calc(100vh-290px)] min-h-[360px] relative transition-shadow ${
                isPanning ? "cursor-grabbing select-none ring-2 ring-inset ring-blue-500/40" : ""
              }`}
            >
              <table className="w-full text-center border-separate border-spacing-0">
                <thead>
                  {/* Super Header */}
                  <tr className="h-10 text-xs font-bold text-blue-600 dark:text-blue-400">
                    <th className="sticky top-0 left-0 z-30 h-10 px-4 text-left border-b border-r border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold text-[11px] uppercase tracking-wider bg-slate-50 dark:bg-slate-900">
                      REQUISITO
                    </th>
                    <th
                      colSpan={userStories.length || 1}
                      className="sticky top-0 z-20 h-10 px-4 border-b border-r border-slate-200 dark:border-slate-800 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-[#0d1c38]"
                    >
                      User Stories {userStories.length > 0 && `(${userStories.length})`}
                    </th>
                    <th
                      colSpan={stakeholders.length || 1}
                      className="sticky top-0 z-20 h-10 px-4 border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900"
                    >
                      Stakeholders do Projeto {stakeholders.length > 0 && `(${stakeholders.length})`}
                    </th>
                  </tr>

                  {/* Sub Headers */}
                  <tr className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    <th className="sticky top-10 left-0 z-30 py-2.5 px-4 text-left border-b border-r border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 dark:text-slate-500 bg-white dark:bg-[#0f172a]">
                      ID / Título
                    </th>
                    {userStories.length > 0 ? (
                      userStories.map((us) => (
                        <th
                          key={us.id}
                          title={us.title}
                          className="sticky top-10 z-20 py-2.5 px-4 font-semibold text-slate-700 dark:text-slate-300 min-w-[70px] border-b border-r border-slate-200/80 dark:border-slate-800 font-mono bg-white dark:bg-[#0f172a]"
                        >
                          {us.code}
                        </th>
                      ))
                    ) : (
                      <th className="sticky top-10 z-20 py-2.5 px-4 font-normal text-slate-400 dark:text-slate-500 text-[11px] italic min-w-[100px] border-b border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
                        Nenhuma User Story
                      </th>
                    )}

                    {stakeholders.length > 0 ? (
                      stakeholders.map((stk) => (
                        <th
                          key={stk.id}
                          title={stk.fullName}
                          className="sticky top-10 z-20 py-2.5 px-4 font-semibold text-slate-700 dark:text-slate-300 min-w-[80px] border-b border-r border-slate-200/80 dark:border-slate-800 last:border-r-0 bg-white dark:bg-[#0f172a]"
                        >
                          {stk.name}
                        </th>
                      ))
                    ) : (
                      <th className="sticky top-10 z-20 py-2.5 px-4 font-normal text-slate-400 dark:text-slate-500 text-[11px] italic min-w-[120px] border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
                        Nenhum stakeholder vinculado
                      </th>
                    )}
                  </tr>
                </thead>

                <tbody className="text-xs">
                  {requirements.map((req) => (
                    <tr
                      key={req.id}
                      className="hover:bg-blue-50/30 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {/* Requisito ID (Coluna Fixa à Esquerda) */}
                      <td
                        title={req.title}
                        className="sticky left-0 z-10 py-3 px-4 text-left border-b border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)] dark:shadow-[2px_0_6px_-2px_rgba(0,0,0,0.4)]"
                      >
                        <div className="font-bold text-blue-600 dark:text-blue-400 font-mono text-xs">
                          {req.code}
                        </div>
                        {req.title && (
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate max-w-[180px]">
                            {req.title}
                          </div>
                        )}
                      </td>

                      {/* Colunas de User Stories */}
                      {userStories.length > 0 ? (
                        userStories.map((us) => {
                          const cellKey = `${req.id}-${us.id}`;
                          const isLinked = links[cellKey];
                          const isSaving = savingCellKey === cellKey;
                          return (
                            <td
                              key={us.id}
                              onClick={() => toggleLink(req.id, us.id, "story")}
                              title={`${req.code} ↔ ${us.code} (${us.title || ""})`}
                              className={`py-3 px-4 transition-colors border-b border-r border-slate-100 dark:border-slate-800 ${
                                isPanning
                                  ? "cursor-grabbing"
                                  : canEditTraceability
                                  ? "cursor-pointer"
                                  : "cursor-not-allowed opacity-75"
                              } ${
                                isLinked
                                  ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                                  : "bg-rose-50/20 dark:bg-slate-900/30 text-transparent hover:bg-slate-100 dark:hover:bg-slate-800"
                              }`}
                            >
                              {isSaving ? (
                                <Loader2 className="w-3.5 h-3.5 mx-auto animate-spin text-blue-500" />
                              ) : isLinked ? (
                                <Check className="w-4 h-4 mx-auto stroke-[2.5]" />
                              ) : (
                                <span className="inline-block w-4 h-4" />
                              )}
                            </td>
                          );
                        })
                      ) : (
                        <td className="py-3 px-4 text-slate-400 dark:text-slate-600 text-xs border-b border-r border-slate-100 dark:border-slate-800">
                          -
                        </td>
                      )}

                      {/* Colunas de Stakeholders */}
                      {stakeholders.length > 0 ? (
                        stakeholders.map((stk) => {
                          const cellKey = `${req.id}-${stk.id}`;
                          const isLinked = links[cellKey];
                          const isSaving = savingCellKey === cellKey;
                          return (
                            <td
                              key={stk.id}
                              onClick={() => toggleLink(req.id, stk.id, "stakeholder")}
                              title={`${req.code} ↔ ${stk.fullName}`}
                              className={`py-3 px-4 transition-colors border-b border-r border-slate-100 dark:border-slate-800 last:border-r-0 ${
                                isPanning
                                  ? "cursor-grabbing"
                                  : canEditTraceability
                                  ? "cursor-pointer"
                                  : "cursor-not-allowed opacity-75"
                              } ${
                                isLinked
                                  ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                                  : "bg-rose-50/20 dark:bg-slate-900/30 text-transparent hover:bg-slate-100 dark:hover:bg-slate-800"
                              }`}
                            >
                              {isSaving ? (
                                <Loader2 className="w-3.5 h-3.5 mx-auto animate-spin text-blue-500" />
                              ) : isLinked ? (
                                <Check className="w-4 h-4 mx-auto stroke-[2.5]" />
                              ) : (
                                <span className="inline-block w-4 h-4" />
                              )}
                            </td>
                          );
                        })
                      ) : (
                        <td className="py-3 px-4 text-slate-400 dark:text-slate-600 text-xs border-b border-slate-100 dark:border-slate-800">
                          -
                        </td>
                      )}
                    </tr>
                  ))}

                  {/* Linha de Cobertura (Fixa no Rodapé da Matriz) */}
                  <tr className="font-bold text-xs">
                    <td className="sticky bottom-0 left-0 z-20 py-3.5 px-4 text-left font-bold text-slate-700 dark:text-slate-300 uppercase text-[11px] tracking-wider border-t-2 border-r border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#131c31]">
                      COBERTURA
                    </td>
                    {userStories.length > 0 ? (
                      userStories.map((us) => (
                        <td
                          key={us.id}
                          className="sticky bottom-0 z-10 py-3.5 px-4 text-amber-600 dark:text-amber-400 font-bold border-t-2 border-r border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#131c31]"
                        >
                          {getCoverage(us.id)}
                        </td>
                      ))
                    ) : (
                      <td className="sticky bottom-0 z-10 py-3.5 px-4 text-slate-400 dark:text-slate-600 text-xs border-t-2 border-r border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#131c31]">
                        -
                      </td>
                    )}

                    {stakeholders.length > 0 ? (
                      stakeholders.map((stk) => (
                        <td
                          key={stk.id}
                          className="sticky bottom-0 z-10 py-3.5 px-4 text-emerald-600 dark:text-emerald-400 font-bold border-t-2 border-r border-slate-300 dark:border-slate-700 last:border-r-0 bg-slate-100 dark:bg-[#131c31]"
                        >
                          {getCoverage(stk.id)}
                        </td>
                      ))
                    ) : (
                      <td className="sticky bottom-0 z-10 py-3.5 px-4 text-slate-400 dark:text-slate-600 text-xs border-t-2 border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#131c31]">
                        -
                      </td>
                    )}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Legenda Card */}
        <div className="bg-white dark:bg-[#0f172a] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600 dark:text-slate-400 transition-colors">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center">
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            </div>
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Vínculo existente (Clique esquerdo para alterar)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded bg-rose-50/50 dark:bg-slate-900 border border-rose-200 dark:border-slate-700" />
            <span className="font-medium text-slate-700 dark:text-slate-300">Sem vínculo</span>
          </div>

          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 flex items-center justify-center">
              <Move className="w-3 h-3" />
            </div>
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Segure o botão direito do mouse e arraste para navegar livremente pela matriz
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
