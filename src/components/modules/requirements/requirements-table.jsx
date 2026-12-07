"use client";

import { useState, useEffect } from "react";
import { Search, Eye, Pencil, Trash2, AlertTriangle, Layers, Globe, Check, X, RotateCcw, Loader2 } from "lucide-react";
import { TypeBadge, PriorityBadge, StatusBadge } from "@/components/ui/badge";
import { usePermissions } from "@/components/layout/permissions-context";
import { updateRequirementStatusAction } from "@/app/actions/requirements";
import { SkeletonTableRows } from "@/components/ui/skeleton";
import { Pagination } from "@/components/ui/pagination";
import { useDebounce } from "@/hooks/use-debounce";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  REQUIREMENT_STATUSES,
  REQUIREMENT_STATUS_LABELS,
  REQUIREMENT_TYPES,
} from "@/lib/constants/statuses";

export function RequirementsTable({
  scope = "project",
  requirements = [],
  loading = false,
  totalCount = 0,
  page = 1,
  pageSize = 20,
  onPageChange,
  onPageSizeChange,
  search = "",
  onSearchChange,
  filterType = "all",
  onFilterTypeChange,
  filterPriority = "all",
  onFilterPriorityChange,
  filterStatus = "all",
  onFilterStatusChange,
  onSelectRequirement,
  onDeleteRequirement,
  onStatusChange,
}) {
  const { hasPermission, guardAction } = usePermissions();
  const canApprove = hasPermission("requirements_approve");
  const [actionInProgressId, setActionInProgressId] = useState(null);

  // Busca com debounce de 300ms
  const [searchInput, setSearchInput] = useState(search);
  const debouncedSearch = useDebounce(searchInput, 300);

  useEffect(() => {
    if (debouncedSearch !== search) {
      onSearchChange?.(debouncedSearch);
    }
  }, [debouncedSearch, search, onSearchChange]);

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  const handleStatusClick = async (req, newStatus) => {
    guardAction(
      "requirements_approve",
      async () => {
        let rejectionReason = null;
        if (newStatus === "not_approved") {
          const input = window.prompt(
            `Informe o Motivo da Não Aprovação do requisito "${req.code}":\n\n(Ex: Rejeitado por sobrecarga documental e duplicidade de esforço. Substituído por User Stories...)`,
            req.rejection_reason || ""
          );
          if (input === null) return; // Usuário cancelou
          rejectionReason = input.trim();
        }

        setActionInProgressId(req.id);
        try {
          const res = await updateRequirementStatusAction({
            id: req.id,
            status: newStatus,
            rejectionReason,
          });
          if (res.success) {
            if (typeof onStatusChange === "function") {
              onStatusChange(req.id, newStatus, rejectionReason);
            }
          } else {
            alert(res.error || "Não foi possível atualizar o status.");
          }
        } catch (err) {
          console.error("Erro ao alterar status:", err);
        } finally {
          setActionInProgressId(null);
        }
      },
      "aprovar ou alterar o status deste requisito"
    );
  };

  return (
    <div className="space-y-4">
      {/* Search and Filters Bar */}
      <div className="bg-white dark:bg-[#0f172a] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        {/* Search Input */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            placeholder="Buscar por ID, título ou descrição do requisito..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/60 text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
          />
        </div>

        {/* Filter Dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {/* Tipo */}
          <div>
            <label className="block text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1">
              Tipo
            </label>
            <select
              value={filterType}
              onChange={(e) => onFilterTypeChange?.(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="all">Todos os tipos</option>
              <option value={REQUIREMENT_TYPES.RF}>RF — Funcional</option>
              <option value={REQUIREMENT_TYPES.RNF}>RNF — Não-Funcional</option>
            </select>
          </div>

          {/* Prioridade */}
          <div>
            <label className="block text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1">
              Prioridade
            </label>
            <select
              value={filterPriority}
              onChange={(e) => onFilterPriorityChange?.(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="all">Todas as prioridades</option>
              {Object.entries(PRIORITY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {/* Status (Apenas no escopo de Projeto) */}
          {scope === "project" ? (
            <div>
              <label className="block text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1">
                Status
              </label>
              <select
                value={filterStatus}
                onChange={(e) => onFilterStatusChange?.(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">Todos os status</option>
                {Object.entries(REQUIREMENT_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1">
                Escopo
              </label>
              <div className="px-3 py-2 rounded-xl border border-purple-200 dark:border-purple-800/60 bg-purple-50/50 dark:bg-purple-950/30 text-xs font-semibold text-purple-700 dark:text-purple-300 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                <span>Biblioteca Global Pessoal</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Requirements Table Card */}
      <div className="bg-white dark:bg-[#0f172a] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-4 px-6 w-28">ID</th>
                <th className="py-4 px-6">Descrição</th>
                <th className="py-4 px-6 w-24">Tipo</th>
                <th className="py-4 px-6 w-32">Prioridade</th>
                {scope === "project" && <th className="py-4 px-6 w-60">Status & Decisão</th>}
                <th className="py-4 px-6 w-44">
                  {scope === "project" ? "Responsável" : "Origem"}
                </th>
                <th className="py-4 px-6 text-right w-24">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
              {loading ? (
                <SkeletonTableRows rows={6} columns={scope === "project" ? 7 : 6} />
              ) : requirements.length === 0 ? (
                <tr>
                  <td
                    colSpan={scope === "project" ? 7 : 6}
                    className="py-12 text-center text-slate-400 dark:text-slate-500"
                  >
                    {scope === "global"
                      ? "Nenhum requisito global cadastrado na sua biblioteca pessoal."
                      : "Nenhum requisito encontrado para os filtros selecionados."}
                  </td>
                </tr>
              ) : (
                requirements.map((req) => (
                  <tr
                    key={req.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors group"
                  >
                    {/* Código */}
                    <td className="py-4 px-6 font-mono font-bold text-slate-900 dark:text-slate-100">
                      {req.code}
                    </td>

                    {/* Descrição & Alerta de Incompletude */}
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-2">
                        {req.is_incomplete && (
                          <span
                            title="Requisito incompleto: faltam critérios de aceitação, fonte ou justificativa."
                            className="text-amber-500 shrink-0"
                          >
                            <AlertTriangle className="w-4 h-4" />
                          </span>
                        )}
                        <span className="font-medium text-slate-800 dark:text-slate-200 line-clamp-2">
                          {req.title || req.description}
                        </span>
                      </div>
                    </td>

                    {/* Tipo */}
                    <td className="py-4 px-6">
                      <TypeBadge type={req.type} />
                    </td>

                    {/* Prioridade */}
                    <td className="py-4 px-6">
                      <PriorityBadge priority={req.priority} />
                    </td>

                    {/* Status & Decisão Direta (se projeto) */}
                    {scope === "project" && (
                      <td className="py-4 px-6">
                        <div className="flex flex-col gap-1.5 items-start">
                          <StatusBadge status={req.status || "under_review"} />
                          {req.status === "not_approved" && (req.rejection_reason || req.rejectionReason) && (
                            <div
                              title={`Motivo da Não Aprovação: ${req.rejection_reason || req.rejectionReason}`}
                              className="text-[10px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900/60 px-2 py-0.5 rounded-md font-medium max-w-[210px] truncate"
                            >
                              Motivo: {req.rejection_reason || req.rejectionReason}
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {/* Botão Aprovar Requisito (Apenas visível se estiver Em Análise) */}
                            {(req.status === "under_review" || !req.status) && (
                              <button
                                type="button"
                                onClick={() => handleStatusClick(req, "approved")}
                                disabled={actionInProgressId === req.id}
                                title={
                                  canApprove
                                    ? "Aprovar requisito diretamente (1 clique)"
                                    : "Apenas perfis com permissão podem aprovar requisitos neste projeto"
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800/60 shadow-2xs transition-all cursor-pointer ${
                                  !canApprove ? "opacity-60 hover:opacity-85" : ""
                                }`}
                              >
                                {actionInProgressId === req.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                )}
                                <span>Aprovar</span>
                              </button>
                            )}

                            {/* Botão Não Aprovar (Apenas visível se estiver Em Análise) */}
                            {(req.status === "under_review" || !req.status) && (
                              <button
                                type="button"
                                onClick={() => handleStatusClick(req, "not_approved")}
                                disabled={actionInProgressId === req.id}
                                title={
                                  canApprove
                                    ? "Marcar como Não Aprovado"
                                    : "Apenas perfis com permissão podem desaprovar requisitos neste projeto"
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800/60 shadow-2xs transition-all cursor-pointer ${
                                  !canApprove ? "opacity-60 hover:opacity-85" : ""
                                }`}
                              >
                                <X className="w-3 h-3" />
                                <span>Não Aprovar</span>
                              </button>
                            )}

                            {/* Botão Reavaliar (voltar para Em Análise) */}
                            {req.status !== "under_review" && req.status && (
                              <button
                                type="button"
                                onClick={() => handleStatusClick(req, "under_review")}
                                disabled={actionInProgressId === req.id}
                                title={
                                  canApprove
                                    ? "Reabrir para Em Análise"
                                    : "Apenas perfis com permissão podem alterar status do requisito"
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/40 border border-amber-200 dark:border-amber-800/50 shadow-2xs transition-all cursor-pointer ${
                                  !canApprove ? "opacity-60 hover:opacity-85" : ""
                                }`}
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                <span>Reavaliar</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    )}

                    {/* Responsável / Origem */}
                    <td className="py-4 px-6 text-slate-600 dark:text-slate-300 font-medium truncate max-w-[160px]">
                      {scope === "project"
                        ? req.responsible_name || "Não atribuído"
                        : req.source || "Biblioteca Pessoal"}
                    </td>

                    {/* Ações */}
                    <td className="py-4 px-6 text-right">
                      <div className="flex items-center justify-end gap-1.5 opacity-80 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => onSelectRequirement(req)}
                          title="Visualizar / Editar requisito"
                          className="p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {onDeleteRequirement && (
                          <button
                            type="button"
                            onClick={() => onDeleteRequirement(req)}
                            title="Excluir requisito"
                            className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Barra de Paginação */}
      <Pagination
        currentPage={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        pageSizeOptions={[10, 20, 50]}
        itemLabel={scope === "global" ? "requisitos globais" : "requisitos"}
      />
    </div>
  );
}

