import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Code2,
  Copy,
  Download,
  FileText,
  Landmark,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import guiaClientesMd from '../../../docs/GUIA_PARA_CLIENTES.md?raw';
import guiaDevsMd from '../../../docs/GUIA_DESENVOLVEDORES.md?raw';
import manualTecnicoBancosMd from '../../../docs/MANUAL_TECNICO_PIX_BANCOS.md?raw';
import manualUsuarioPixMd from '../../../docs/MANUAL_USUARIO_RECEBA_PIX.md?raw';
import {
  extractMarkdownHeadings,
  MarkdownViewer,
  type MarkdownHeading,
} from '../common/MarkdownViewer';

export type AdminManualId =
  | 'pix-bancos'
  | 'pix-usuario'
  | 'guia-devs'
  | 'guia-clientes';

interface ManualDocumentMeta {
  id: AdminManualId;
  fileName: string;
  title: string;
  shortTitle: string;
  audienceLabel: string;
  audienceTone: 'internal' | 'client' | 'dev' | 'commercial';
  summary: string;
  content: string;
}

export const ADMIN_MANUALS: ManualDocumentMeta[] = [
  {
    id: 'pix-bancos',
    fileName: 'MANUAL_TECNICO_PIX_BANCOS.md',
    title: 'Manual Técnico Pix por Banco',
    shortTitle: 'Técnico Pix (Bancos)',
    audienceLabel: 'Equipe Técnica & Suporte',
    audienceTone: 'internal',
    summary:
      'Checklist operacional por banco (Mercado Pago, Efí, Inter, BB, Sicoob, Sicredi e BR Code), variáveis de ambiente, OAuth, webhooks e mTLS.',
    content: manualTecnicoBancosMd,
  },
  {
    id: 'pix-usuario',
    fileName: 'MANUAL_USUARIO_RECEBA_PIX.md',
    title: 'Manual do Usuário — Receba por Pix',
    shortTitle: 'Manual Cliente Pix',
    audienceLabel: 'Entregar ao Cliente na Criação do Site',
    audienceTone: 'client',
    summary:
      'Passo a passo em linguagem simples para o profissional conectar Mercado Pago, cadastrar API Pix/mTLS ou ativar QR Code Estático gratuito.',
    content: manualUsuarioPixMd,
  },
  {
    id: 'guia-devs',
    fileName: 'GUIA_DESENVOLVEDORES.md',
    title: 'Guia de Desenvolvedores',
    shortTitle: 'Guia Devs',
    audienceLabel: 'Engenharia & Deploy',
    audienceTone: 'dev',
    summary:
      'Arquitetura técnica, rotas API, esquema Firestore, regras de segurança, criptografia AES-256-GCM, deploy Cloud Run e testes.',
    content: guiaDevsMd,
  },
  {
    id: 'guia-clientes',
    fileName: 'GUIA_PARA_CLIENTES.md',
    title: 'Guia para Clientes',
    shortTitle: 'Guia Clientes',
    audienceLabel: 'Comercial & Onboarding',
    audienceTone: 'commercial',
    summary:
      'Visão completa da plataforma, fluxo de contratação, cobrança Pix da assinatura, recebimento direto do profissional e indicações.',
    content: guiaClientesMd,
  },
];

function getAudienceBadgeClass(tone: ManualDocumentMeta['audienceTone']): string {
  switch (tone) {
    case 'internal':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300';
    case 'client':
      return 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]';
    case 'dev':
      return 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200';
    case 'commercial':
      return 'bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#FFDDB8]';
  }
}

function renderManualIcon(id: AdminManualId): React.ReactNode {
  switch (id) {
    case 'pix-bancos':
      return <Landmark className="w-4 h-4 shrink-0" aria-hidden="true" />;
    case 'pix-usuario':
      return <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />;
    case 'guia-devs':
      return <Code2 className="w-4 h-4 shrink-0" aria-hidden="true" />;
    case 'guia-clientes':
      return <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />;
  }
}

interface AdminManualsTabProps {
  initialDocId?: AdminManualId;
}

export function AdminManualsTab({ initialDocId = 'pix-bancos' }: AdminManualsTabProps) {
  const [selectedId, setSelectedId] = useState<AdminManualId>(initialDocId);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedDoc, setCopiedDoc] = useState(false);

  const activeDoc = useMemo(
    () => ADMIN_MANUALS.find((doc) => doc.id === selectedId) ?? ADMIN_MANUALS[0],
    [selectedId],
  );

  const allHeadings = useMemo(
    () => extractMarkdownHeadings(activeDoc.content),
    [activeDoc.content],
  );

  const filteredHeadings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allHeadings.filter((h) => h.level >= 2 && h.level <= 3);
    if (!q) return list;
    return list.filter((h) => h.text.toLowerCase().includes(q));
  }, [allHeadings, searchQuery]);

  const queryMatchCount = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return 0;
    return activeDoc.content.toLowerCase().split(q).length - 1;
  }, [activeDoc.content, searchQuery]);

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(activeDoc.content);
      setCopiedDoc(true);
      window.setTimeout(() => setCopiedDoc(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([activeDoc.content], {
      type: 'text/markdown;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = activeDoc.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleJumpToHeading = (heading: MarkdownHeading) => {
    const el = document.getElementById(heading.id);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header & Selector */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-tight flex items-center gap-2">
              <BookOpen
                className="w-5 h-5 text-emerald-700 dark:text-[#10B981]"
                aria-hidden="true"
              />
              <span>Central de Manuais e Guias Operacionais</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
              Documentação técnica interna e guias de implantação Pix disponíveis no painel administrativo. O manual do cliente será liberado publicamente apenas no fluxo de criação de cada site.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              id="admin-manual-copy-btn"
              onClick={() => void handleCopyMarkdown()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {copiedDoc ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Markdown copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copiar texto (.md)</span>
                </>
              )}
            </button>

            <button
              type="button"
              id="admin-manual-download-btn"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Baixar {activeDoc.fileName}</span>
            </button>
          </div>
        </div>

        {/* Document Picker Cards */}
        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
          role="tablist"
          aria-label="Selecionar manual"
        >
          {ADMIN_MANUALS.map((doc) => {
            const active = doc.id === activeDoc.id;
            return (
              <button
                key={doc.id}
                type="button"
                role="tab"
                id={`admin-manual-tab-${doc.id}`}
                aria-selected={active}
                onClick={() => {
                  setSelectedId(doc.id);
                  setCopiedDoc(false);
                }}
                className={`text-left rounded-xl border p-3 transition-colors cursor-pointer space-y-1.5 ${
                  active
                    ? 'border-emerald-600 bg-emerald-50/70 dark:border-[#10B981] dark:bg-emerald-950/30 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B1120] hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                      active
                        ? 'text-emerald-800 dark:text-emerald-300'
                        : 'text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {renderManualIcon(doc.id)}
                    <span>{doc.shortTitle}</span>
                  </span>
                </div>
                <span
                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${getAudienceBadgeClass(
                    doc.audienceTone,
                  )}`}
                >
                  {doc.audienceLabel}
                </span>
                <p className="text-[11px] text-slate-600 dark:text-[#94A3B8] line-clamp-2 leading-snug">
                  {doc.summary}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Reader Grid: Sidebar TOC + Document Content */}
      <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-4 items-start">
        <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-3.5 sm:p-4 space-y-3 lg:sticky lg:top-28">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="admin-manual-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar banco, OAuth, mTLS..."
              className="w-full pl-8 pr-8 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpar busca"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {searchQuery.trim().length >= 2 && (
            <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              {queryMatchCount > 0
                ? `${queryMatchCount} ocorrência(s) encontrada(s) neste documento.`
                : 'Nenhuma ocorrência exata neste documento.'}
            </p>
          )}

          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Índice do manual
            </h3>
            {filteredHeadings.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhuma seção correspondente.
              </p>
            ) : (
              <nav
                aria-label="Índice do manual"
                className="space-y-1 max-h-[55vh] overflow-y-auto pr-1"
              >
                {filteredHeadings.map((heading) => (
                  <button
                    key={heading.id}
                    type="button"
                    onClick={() => handleJumpToHeading(heading)}
                    className={`w-full text-left px-2 py-1 rounded-md text-xs hover:bg-slate-100 dark:hover:bg-[#1A2540] transition-colors cursor-pointer ${
                      heading.level === 2
                        ? 'font-semibold text-slate-800 dark:text-slate-100'
                        : 'pl-4 text-[11px] text-slate-600 dark:text-[#94A3B8]'
                    }`}
                  >
                    {heading.text}
                  </button>
                ))}
              </nav>
            )}
          </div>
        </aside>

        <article
          id="admin-manual-reader-body"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-4 sm:p-6 min-w-0"
        >
          <div className="mb-4 pb-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-mono">docs/{activeDoc.fileName}</span>
            <span
              className={`px-2 py-0.5 rounded-full font-semibold ${getAudienceBadgeClass(
                activeDoc.audienceTone,
              )}`}
            >
              {activeDoc.audienceLabel}
            </span>
          </div>
          <MarkdownViewer markdown={activeDoc.content} highlightQuery={searchQuery} />
        </article>
      </div>
    </div>
  );
}
