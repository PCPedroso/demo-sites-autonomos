import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Mail,
  MessageSquare,
  Phone,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  BEST_TIME_LABELS,
  buildMessagesCsv,
  CONTACT_CHANNEL_LABELS,
  CONTACT_STATUS_LABELS,
  formatSourceLabel,
  PACKAGE_LABELS,
  PROFESSION_LABELS,
  type ContactRecord,
  type ContactStatus,
  type DirectThreadRecord,
} from '../../analytics/metrics';
import {
  deleteContactMessage,
  replyToContactThreadFromAdmin,
  subscribeDirectThread,
  updateContactMessage,
} from '../../firebase/client';
import { formatFirestoreActionError } from '../../firebase/errors';
import {
  downloadCsvFile,
  formatDateTime,
  formatIsoTime,
  type MessageFilter,
} from './adminUtils';

interface MessagesTabProps {
  messages: ContactRecord[];
  loadingMessages: boolean;
  messagesError: string | null;
  selectedMsgId: string | null;
  onSelectMsgId: (id: string | null) => void;
}

const STATUS_BADGE_MAP: Record<ContactStatus, string> = {
  novo:
    'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/30',
  em_atendimento:
    'bg-amber-100 text-amber-900 border-amber-200 dark:bg-[#472A00] dark:text-[#FFDDB8] dark:border-[#F59E0B]/30',
  respondido:
    'bg-sky-50 text-sky-800 border-sky-200 dark:bg-[#00354A] dark:text-[#C4E7FF] dark:border-[#38BDF8]/30',
  arquivado:
    'bg-slate-100 text-slate-600 border-slate-200 dark:bg-[#1A2540] dark:text-[#94A3B8] dark:border-slate-700',
};

const SURFACE_CARD =
  'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31]';
const INPUT_BASE =
  'w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8]/70 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-[#10B981]';
const SECONDARY_BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#1A2540] text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-45';
const PRIMARY_BTN =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-45';

export function MessagesTab({
  messages,
  loadingMessages,
  messagesError,
  selectedMsgId,
  onSelectMsgId,
}: MessagesTabProps) {
  const [msgSearch, setMsgSearch] = useState('');
  const [msgFilter, setMsgFilter] = useState<MessageFilter>('all');
  const [activeThread, setActiveThread] = useState<DirectThreadRecord | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [msgActionError, setMsgActionError] = useState<string | null>(null);

  const filteredMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    return messages.filter((item) => {
      if (msgFilter !== 'all' && item.status !== msgFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.protocol.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        (PROFESSION_LABELS[item.profession] || '').toLowerCase().includes(q)
      );
    });
  }, [messages, msgSearch, msgFilter]);

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedMsgId) || null,
    [messages, selectedMsgId],
  );

  const activeMessage = useMemo(
    () => selectedMessage ?? filteredMessages[0] ?? null,
    [selectedMessage, filteredMessages],
  );

  useEffect(() => {
    if (!activeMessage?.threadToken) {
      setActiveThread(null);
      setThreadLoading(false);
      return;
    }
    setThreadLoading(true);
    const unsub = subscribeDirectThread(
      activeMessage.threadToken,
      (thread) => {
        setActiveThread(thread);
        setThreadLoading(false);
      },
      () => {
        setThreadLoading(false);
      },
    );
    return unsub;
  }, [activeMessage?.threadToken]);

  const handleExportMessagesCsv = () => {
    const csv = buildMessagesCsv(filteredMessages);
    downloadCsvFile(
      `contatos-recebidos-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
    );
  };

  const handleSendAdminReply = async (msg: ContactRecord, e: React.FormEvent) => {
    e.preventDefault();
    if (!replyDraft.trim()) return;
    setSendingReply(true);
    setMsgActionError(null);
    try {
      await replyToContactThreadFromAdmin(msg, replyDraft.trim());
      setReplyDraft('');
    } catch (err) {
      setMsgActionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar a resposta no site.',
      );
    } finally {
      setSendingReply(false);
    }
  };

  const handleSaveNote = async (msg: ContactRecord) => {
    const nextNote = noteDrafts[msg.id] ?? msg.adminNote;
    setSavingNoteId(msg.id);
    setMsgActionError(null);
    try {
      await updateContactMessage(msg.id, { status: msg.status, adminNote: nextNote });
    } catch (err) {
      setMsgActionError(
        formatFirestoreActionError(err, 'Não foi possível salvar a anotação interna.'),
      );
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleUpdateMessageStatus = async (msgId: string, status: ContactStatus) => {
    setMsgActionError(null);
    try {
      await updateContactMessage(msgId, { status });
    } catch (err) {
      setMsgActionError(
        formatFirestoreActionError(
          err,
          'Não foi possível atualizar o status da mensagem.',
        ),
      );
    }
  };

  const handleDeleteMessage = async (msgId: string, threadToken?: string) => {
    setMsgActionError(null);
    try {
      await deleteContactMessage(msgId, threadToken);
      if (selectedMsgId === msgId) {
        onSelectMsgId(null);
      }
    } catch (err) {
      setMsgActionError(
        formatFirestoreActionError(err, 'Não foi possível excluir esta mensagem.'),
      );
    }
  };

  const activePhoneDigits = activeMessage ? activeMessage.phone.replace(/\D/g, '') : '';
  const activeNoteValue = activeMessage
    ? noteDrafts[activeMessage.id] ?? activeMessage.adminNote
    : '';

  return (
    <section className="space-y-4">
      <div
        className={`${SURFACE_CARD} p-4 flex flex-wrap items-center justify-between gap-3`}
      >
        <div className="relative flex-1 min-w-[230px]">
          <Search
            className="w-4 h-4 text-slate-400 dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={msgSearch}
            onChange={(e) => setMsgSearch(e.target.value)}
            placeholder="Nome, telefone, protocolo, profissão..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8]/70 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-[#10B981]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
            {(
              [
                ['all', 'Todas'],
                ['novo', 'Novas'],
                ['em_atendimento', 'Em atendimento'],
                ['respondido', 'Respondidas'],
                ['arquivado', 'Arquivadas'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setMsgFilter(key)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  msgFilter === key
                    ? 'bg-white dark:bg-[#1A2540] text-slate-900 dark:text-[#F1F5F9] shadow-xs'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportMessagesCsv}
            disabled={filteredMessages.length === 0}
            className={`${SECONDARY_BTN} py-2 whitespace-nowrap`}
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar Leads CSV</span>
          </button>
        </div>
      </div>

      {(messagesError || msgActionError) && (
        <div className="rounded-xl border border-red-200 dark:border-[#EF4444]/40 bg-red-50 dark:bg-[#68000A]/50 p-4 text-sm text-red-700 dark:text-[#FFDAD7]">
          {messagesError || msgActionError}
        </div>
      )}

      {loadingMessages ? (
        <div className={`${SURFACE_CARD} p-6 text-sm text-slate-500 dark:text-[#94A3B8]`}>
          Carregando atendimentos...
        </div>
      ) : filteredMessages.length === 0 ? (
        <div className={`${SURFACE_CARD} p-10 text-center space-y-2`}>
          <p className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
            Nenhum atendimento encontrado
          </p>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Os envios feitos pelo atendimento direto no site aparecerão aqui em tempo real.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Coluna Esquerda — Caixa de Entrada */}
          <div className={`${SURFACE_CARD} lg:col-span-5 overflow-hidden`}>
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-[#0F172A]/60">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
                  Caixa de Entrada
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  Selecione um protocolo para abrir os detalhes e responder ao vivo
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-md text-xs font-mono font-semibold tabular-nums bg-slate-200/70 dark:bg-[#1A2540] text-slate-700 dark:text-[#F1F5F9]">
                {filteredMessages.length}
              </span>
            </div>

            <div className="p-3 space-y-2.5 max-h-[760px] overflow-y-auto">
              {filteredMessages.map((msg) => {
                const isSelected = activeMessage?.id === msg.id;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => {
                      setMsgActionError(null);
                      onSelectMsgId(msg.id);
                      setReplyDraft('');
                    }}
                    className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer space-y-2 ${
                      isSelected
                        ? 'border-emerald-600 dark:border-[#10B981] bg-emerald-50/50 dark:bg-[#003824]/25'
                        : 'border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0F172A] hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold tabular-nums text-slate-600 dark:text-[#94A3B8]">
                        {msg.protocol}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${STATUS_BADGE_MAP[msg.status]}`}
                      >
                        {CONTACT_STATUS_LABELS[msg.status]}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-[#F1F5F9] truncate">
                        {msg.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                        {PROFESSION_LABELS[msg.profession] || msg.profession} ·{' '}
                        {formatSourceLabel(msg.source)}
                      </p>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                      {msg.message || 'Sem texto adicional na mensagem inicial.'}
                    </p>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      <span className="tabular-nums">{formatDateTime(msg.createdAtMs)}</span>
                      <div className="flex items-center gap-2">
                        {msg.adminNote && (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-[#FFDDB8]">
                            <FileText className="w-3 h-3" aria-hidden="true" />
                            <span>Nota</span>
                          </span>
                        )}
                        {msg.threadToken && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-[#10B981]">
                            <MessageSquare className="w-3 h-3" aria-hidden="true" />
                            <span>Chat</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Coluna Direita — Atendimento e Conversa ao Vivo */}
          {activeMessage && (
            <article className={`${SURFACE_CARD} lg:col-span-7 p-5 sm:p-6 space-y-5`}>
              {/* Cabeçalho do atendimento */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md font-mono text-xs font-bold tabular-nums bg-slate-100 dark:bg-[#1A2540] text-slate-700 dark:text-[#F1F5F9] border border-slate-200 dark:border-slate-700">
                      {activeMessage.protocol}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${STATUS_BADGE_MAP[activeMessage.status]}`}
                    >
                      {CONTACT_STATUS_LABELS[activeMessage.status]}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-[#F1F5F9]">
                    {activeMessage.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Recebido em{' '}
                    <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300">
                      {formatDateTime(activeMessage.createdAtMs)}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activePhoneDigits.length >= 8 && (
                    <a
                      href={`tel:${activePhoneDigits}`}
                      className={SECONDARY_BTN}
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Ligar</span>
                    </a>
                  )}
                  {activeMessage.email && (
                    <a
                      href={`mailto:${encodeURIComponent(activeMessage.email)}?subject=${encodeURIComponent(`Retorno ao seu atendimento (${activeMessage.protocol})`)}`}
                      className={SECONDARY_BTN}
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>E-mail</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void handleDeleteMessage(activeMessage.id, activeMessage.threadToken)
                    }
                    aria-label="Excluir mensagem"
                    title="Excluir mensagem"
                    className="p-2 rounded-lg border border-red-200 dark:border-[#EF4444]/40 bg-red-50/70 dark:bg-[#68000A]/40 text-red-700 dark:text-[#FFDAD7] hover:bg-red-100 dark:hover:bg-[#68000A] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Metadados estruturados */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Telefone / WhatsApp
                  </p>
                  <p className="font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9] truncate">
                    {activeMessage.phone}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">E-mail</p>
                  <p className="font-semibold text-slate-900 dark:text-[#F1F5F9] truncate">
                    {activeMessage.email || 'Não informado'}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Profissão · Origem
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-[#F1F5F9] truncate">
                    {PROFESSION_LABELS[activeMessage.profession] || activeMessage.profession}{' '}
                    · {formatSourceLabel(activeMessage.source)}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Pacote de interesse
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-[#F1F5F9] truncate">
                    {PACKAGE_LABELS[activeMessage.packageInterest]}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Canal e Melhor Horário
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-[#F1F5F9] truncate">
                    {CONTACT_CHANNEL_LABELS[activeMessage.contactChannel]} ·{' '}
                    {BEST_TIME_LABELS[activeMessage.bestTime]}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Dispositivo
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-[#F1F5F9] capitalize">
                    {activeMessage.deviceType || 'Não identificado'}
                  </p>
                </div>
              </div>

              {/* Ações rápidas de status */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-slate-600 dark:text-[#94A3B8]">
                  Status do protocolo:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['novo', 'Nova', null],
                      ['em_atendimento', 'Em atendimento', Clock],
                      ['respondido', 'Respondida', CheckCircle2],
                      ['arquivado', 'Arquivada', Archive],
                    ] as const
                  ).map(([statusKey, label, Icon]) => {
                    const isCurrent = activeMessage.status === statusKey;
                    return (
                      <button
                        key={statusKey}
                        type="button"
                        onClick={() =>
                          void handleUpdateMessageStatus(activeMessage.id, statusKey)
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113]'
                            : 'bg-white dark:bg-[#1A2540] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-[#F1F5F9] hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {Icon && <Icon className="w-3 h-3" aria-hidden="true" />}
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mensagem inicial enviada */}
              <div className="rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                  Mensagem inicial do visitante
                </p>
                {activeMessage.message ? (
                  <p className="text-sm text-slate-800 dark:text-[#F1F5F9] leading-relaxed whitespace-pre-wrap">
                    {activeMessage.message}
                  </p>
                ) : (
                  <p className="text-xs italic text-slate-400 dark:text-[#94A3B8]">
                    Sem texto adicional na mensagem inicial.
                  </p>
                )}
              </div>

              {/* Conversa ao vivo */}
              <div className="rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-[#94A3B8]">
                    Conversa ao vivo com {activeMessage.name}
                  </h4>
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    O visitante acompanha pelo protocolo em tempo real
                  </span>
                </div>

                {!activeMessage.threadToken ? (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Mensagem anterior à ativação do chat direto em protocolo. Use Ligar ou E-mail para responder.
                  </p>
                ) : threadLoading ? (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Sincronizando mensagens...
                  </p>
                ) : activeThread && activeThread.messages.length > 0 ? (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {activeThread.messages.map((item, idx) => {
                      const isTeam = item.sender === 'equipe';
                      return (
                        <div
                          key={`${item.at}-${idx}`}
                          className={`rounded-xl p-3 text-xs leading-relaxed ${
                            isTeam
                              ? 'ml-8 bg-slate-900 text-white dark:bg-[#003824] dark:text-[#6FFBBE] border border-transparent dark:border-[#10B981]/30'
                              : 'mr-8 bg-white dark:bg-[#131C31] text-slate-800 dark:text-[#F1F5F9] border border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between opacity-80 mb-1 text-[11px]">
                            <span className="font-semibold">
                              {isTeam ? 'Equipe AM' : activeThread.visitorAlias}
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatIsoTime(item.at)}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap">{item.text}</p>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Nenhuma mensagem registrada na linha do tempo.
                  </p>
                )}

                {activeMessage.threadToken && (
                  <form
                    onSubmit={(e) => void handleSendAdminReply(activeMessage, e)}
                    className="flex flex-col sm:flex-row gap-2 pt-1"
                  >
                    <input
                      type="text"
                      maxLength={1000}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder="Responder diretamente para o visitante no site..."
                      className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8]/70 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-[#10B981]"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyDraft.trim()}
                      className={`${PRIMARY_BTN} shrink-0`}
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {sendingReply ? 'Enviando...' : 'Enviar resposta ao cliente'}
                      </span>
                    </button>
                  </form>
                )}
              </div>

              {/* Nota interna da equipe */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <label
                  htmlFor={`note-${activeMessage.id}`}
                  className="block text-xs font-bold text-slate-800 dark:text-[#F1F5F9]"
                >
                  Nota interna da equipe (visível apenas no painel administrativo)
                </label>
                <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                  <textarea
                    id={`note-${activeMessage.id}`}
                    rows={2}
                    maxLength={500}
                    value={activeNoteValue}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({
                        ...prev,
                        [activeMessage.id]: e.target.value,
                      }))
                    }
                    placeholder="Ex.: Proposta enviada, aguardar retorno na sexta..."
                    className={`${INPUT_BASE} flex-1 min-w-0 resize-y`}
                  />
                  <button
                    type="button"
                    disabled={savingNoteId === activeMessage.id}
                    onClick={() => void handleSaveNote(activeMessage)}
                    className={`${SECONDARY_BTN} py-2.5 shrink-0`}
                  >
                    {savingNoteId === activeMessage.id ? 'Salvando...' : 'Salvar nota'}
                  </button>
                </div>
              </div>
            </article>
          )}
        </div>
      )}
    </section>
  );
}

