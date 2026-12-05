import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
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

const STATUS_FILTERS: ReadonlyArray<readonly [MessageFilter, string]> = [
  ['all', 'Todas'],
  ['novo', 'Novas'],
  ['em_atendimento', 'Em atendimento'],
  ['respondido', 'Respondidas'],
  ['arquivado', 'Arquivadas'],
];

const STATUS_SELECT_OPTIONS: ReadonlyArray<ContactStatus> = [
  'novo',
  'em_atendimento',
  'respondido',
  'arquivado',
];

function getStatusBadgeClass(status: ContactStatus): string {
  switch (status) {
    case 'novo':
      return 'bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#FFDDB8]';
    case 'em_atendimento':
      return 'bg-sky-100 text-sky-800 dark:bg-[#00354A] dark:text-[#C4E7FF]';
    case 'respondido':
      return 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]';
    case 'arquivado':
    default:
      return 'bg-slate-200 text-slate-700 dark:bg-[#1E293B] dark:text-[#94A3B8]';
  }
}

function formatDeviceLabel(deviceType: ContactRecord['deviceType']): string {
  return deviceType === 'mobile' ? 'Celular' : 'Desktop';
}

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
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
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

  // Keep a lead selected in master-detail view when items are available
  useEffect(() => {
    if (filteredMessages.length === 0) return;
    if (!selectedMsgId || !filteredMessages.some((m) => m.id === selectedMsgId)) {
      onSelectMsgId(filteredMessages[0].id);
    }
  }, [filteredMessages, selectedMsgId, onSelectMsgId]);

  const selectedMessage = useMemo(
    () =>
      filteredMessages.find((m) => m.id === selectedMsgId) ||
      messages.find((m) => m.id === selectedMsgId) ||
      null,
    [filteredMessages, messages, selectedMsgId],
  );

  useEffect(() => {
    setConfirmDeleteId(null);
    setSavedNoteId(null);
  }, [selectedMessage?.id]);

  useEffect(() => {
    if (!selectedMessage?.threadToken) {
      setActiveThread(null);
      setThreadLoading(false);
      return;
    }
    setThreadLoading(true);
    const unsub = subscribeDirectThread(
      selectedMessage.threadToken,
      (thread) => {
        setActiveThread(thread);
        setThreadLoading(false);
      },
      () => {
        setThreadLoading(false);
      },
    );
    return unsub;
  }, [selectedMessage?.threadToken]);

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
      setSavedNoteId(msg.id);
      window.setTimeout(() => {
        setSavedNoteId((curr) => (curr === msg.id ? null : curr));
      }, 2200);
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
    if (confirmDeleteId !== msgId) {
      setConfirmDeleteId(msgId);
      return;
    }
    setMsgActionError(null);
    setDeletingId(msgId);
    try {
      await deleteContactMessage(msgId, threadToken);
      setConfirmDeleteId(null);
      if (selectedMsgId === msgId) {
        onSelectMsgId(null);
      }
    } catch (err) {
      setMsgActionError(
        formatFirestoreActionError(err, 'Não foi possível excluir esta mensagem.'),
      );
    } finally {
      setDeletingId(null);
    }
  };

  const selectedPhoneDigits = selectedMessage
    ? selectedMessage.phone.replace(/\D/g, '')
    : '';
  const selectedNoteValue = selectedMessage
    ? noteDrafts[selectedMessage.id] ?? selectedMessage.adminNote
    : '';
  const isNoteDirty = selectedMessage
    ? selectedNoteValue !== selectedMessage.adminNote
    : false;

  const threadMessages = useMemo(() => {
    if (activeThread && activeThread.messages.length > 0) {
      return activeThread.messages;
    }
    if (selectedMessage && selectedMessage.message.trim()) {
      return [
        {
          sender: 'visitante' as const,
          text: selectedMessage.message.trim(),
          at: new Date(selectedMessage.createdAtMs || Date.now()).toISOString(),
        },
      ];
    }
    return [];
  }, [activeThread, selectedMessage]);

  return (
    <section className="space-y-4">
      {(messagesError || msgActionError) && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs sm:text-sm text-red-700 dark:text-red-300">
          {messagesError || msgActionError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column (5 cols): Busca, Filtros e Lista de Solicitações */}
        <section
          aria-label="Lista de atendimentos"
          className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-[17px] font-bold text-slate-900 dark:text-[#F1F5F9]">
              Solicitações
            </h2>
            <button
              type="button"
              onClick={handleExportMessagesCsv}
              disabled={filteredMessages.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1A2540] border border-slate-200 dark:border-[#1E293B] text-[11px] font-semibold text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-[#1E293B] disabled:opacity-45 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exportar CSV</span>
            </button>
          </div>

          <label className="relative block">
            <span className="sr-only">Buscar atendimentos</span>
            <Search
              className="w-3.5 h-3.5 text-slate-400 dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={msgSearch}
              onChange={(e) => setMsgSearch(e.target.value)}
              placeholder="Nome, telefone, protocolo, profissão..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-[13px] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:border-emerald-600 dark:focus:border-[#10B981]"
            />
          </label>

          {/* Segmented status filter */}
          <div
            role="group"
            aria-label="Filtrar solicitações por status"
            className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B]"
          >
            {STATUS_FILTERS.map(([key, label]) => {
              const active = msgFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMsgFilter(key)}
                  aria-pressed={active}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-[#10B981] font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Lead Cards */}
          {loadingMessages ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
              Carregando atendimentos...
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0F172A] p-6 text-center space-y-1">
              <p className="text-xs font-semibold text-slate-700 dark:text-[#F1F5F9]">
                Nenhum atendimento encontrado
              </p>
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Os envios feitos pelo atendimento direto no site aparecerão aqui em tempo real.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 max-h-[680px] overflow-y-auto pr-0.5">
              {filteredMessages.map((msg) => {
                const isSelected = selectedMessage?.id === msg.id;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => {
                      setMsgActionError(null);
                      onSelectMsgId(msg.id);
                      setReplyDraft('');
                    }}
                    className={`text-left p-3 rounded-lg border flex flex-col gap-1 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50/70 dark:bg-[#1A2540] border-emerald-600 dark:border-[#10B981]'
                        : 'bg-slate-50/70 dark:bg-[#0F172A] border-slate-200 dark:border-[#1E293B] hover:bg-slate-100 dark:hover:bg-[#1A2540]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          isSelected
                            ? 'text-emerald-700 dark:text-[#10B981] font-semibold'
                            : 'text-slate-500 dark:text-[#94A3B8]'
                        }`}
                      >
                        {msg.protocol}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${getStatusBadgeClass(
                          msg.status,
                        )}`}
                      >
                        {CONTACT_STATUS_LABELS[msg.status]}
                      </span>
                    </div>

                    <p className="text-[13px] font-semibold text-slate-900 dark:text-[#F1F5F9] truncate">
                      {msg.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                      {PROFESSION_LABELS[msg.profession] || msg.profession} ·{' '}
                      {formatSourceLabel(msg.source)}
                    </p>
                    <p
                      className={`text-xs line-clamp-2 ${
                        isSelected
                          ? 'text-slate-800 dark:text-[#F1F5F9]'
                          : 'text-slate-600 dark:text-[#94A3B8]'
                      }`}
                    >
                      {msg.message || 'Sem mensagem adicional na solicitação.'}
                    </p>
                    <span className="text-[11px] text-slate-400 dark:text-[#94A3B8] tabular-nums">
                      {formatDateTime(msg.createdAtMs)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column (7 cols): Detalhe do Lead + Nota Interna + Chat */}
        <section
          aria-label="Detalhes e conversa do atendimento"
          className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 flex flex-col gap-4"
        >
          {!selectedMessage ? (
            <div className="py-16 text-center space-y-2">
              <MessageSquare
                className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600"
                aria-hidden="true"
              />
              <p className="text-sm font-semibold text-slate-700 dark:text-[#F1F5F9]">
                Selecione uma solicitação na lista ao lado
              </p>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Aqui você acompanha os dados do cliente, notas internas e o chat em tempo real.
              </p>
            </div>
          ) : (
            <>
              {/* Lead Header & Controls */}
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-[#1E293B]">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-[#F1F5F9] truncate">
                      {selectedMessage.name}
                    </h2>
                    <span className="font-mono text-xs text-emerald-700 dark:text-[#10B981] tabular-nums">
                      {selectedMessage.protocol}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                    {PROFESSION_LABELS[selectedMessage.profession] ||
                      selectedMessage.profession}
                    {activeThread?.topic ? ` · ${activeThread.topic}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {selectedPhoneDigits.length >= 8 && (
                    <a
                      href={`tel:${selectedPhoneDigits}`}
                      aria-label={`Ligar para ${selectedMessage.name}`}
                      title={`Ligar (${selectedMessage.phone})`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}

                  {selectedMessage.email && (
                    <a
                      href={`mailto:${encodeURIComponent(selectedMessage.email)}?subject=${encodeURIComponent(`Retorno ao seu atendimento (${selectedMessage.protocol})`)}`}
                      aria-label={`Enviar e-mail para ${selectedMessage.name}`}
                      title={`Enviar e-mail (${selectedMessage.email})`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9] transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}

                  <select
                    aria-label="Status do atendimento"
                    value={selectedMessage.status}
                    onChange={(e) =>
                      void handleUpdateMessageStatus(
                        selectedMessage.id,
                        e.target.value as ContactStatus,
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-xs font-medium text-slate-900 dark:text-[#F1F5F9] focus:outline-none focus:border-emerald-600 dark:focus:border-[#10B981] cursor-pointer"
                  >
                    {STATUS_SELECT_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {CONTACT_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>

                  {confirmDeleteId === selectedMessage.id ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={deletingId === selectedMessage.id}
                        onClick={() =>
                          void handleDeleteMessage(
                            selectedMessage.id,
                            selectedMessage.threadToken,
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === selectedMessage.id
                          ? 'Excluindo...'
                          : 'Confirmar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-[#1E293B] text-xs text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9] cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void handleDeleteMessage(
                          selectedMessage.id,
                          selectedMessage.threadToken,
                        )
                      }
                      aria-label="Excluir atendimento"
                      title="Excluir atendimento"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-red-50 border border-red-300 text-red-700 hover:bg-red-600 hover:text-white dark:bg-[#68000A] dark:border-[#EF4444] dark:text-[#FFDAD7] dark:hover:bg-[#EF4444] dark:hover:text-[#410004] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {/* Metadata Grid */}
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B]">
                <div className="min-w-0">
                  <dt className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                    Telefone
                  </dt>
                  <dd className="font-mono text-xs text-slate-900 dark:text-[#F1F5F9] tabular-nums truncate">
                    {selectedMessage.phone || '—'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                    E-mail
                  </dt>
                  <dd className="text-xs text-slate-900 dark:text-[#F1F5F9] truncate">
                    {selectedMessage.email || '—'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                    Origem / Dispositivo
                  </dt>
                  <dd className="text-xs text-slate-900 dark:text-[#F1F5F9] truncate">
                    {formatSourceLabel(selectedMessage.source)} ·{' '}
                    {formatDeviceLabel(selectedMessage.deviceType)}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                    Pacote
                  </dt>
                  <dd className="text-xs font-medium text-emerald-700 dark:text-[#10B981] truncate">
                    {PACKAGE_LABELS[selectedMessage.packageInterest]}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                    Canal preferido
                  </dt>
                  <dd className="text-xs text-slate-900 dark:text-[#F1F5F9] truncate">
                    {CONTACT_CHANNEL_LABELS[selectedMessage.contactChannel]}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                    Melhor horário
                  </dt>
                  <dd className="text-xs text-slate-900 dark:text-[#F1F5F9] tabular-nums truncate">
                    {BEST_TIME_LABELS[selectedMessage.bestTime]}
                  </dd>
                </div>
                <div className="col-span-2 min-w-0">
                  <dt className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                    Abertura do registro
                  </dt>
                  <dd className="text-xs text-slate-900 dark:text-[#F1F5F9] tabular-nums">
                    {formatDateTime(selectedMessage.createdAtMs)}
                  </dd>
                </div>
              </dl>

              {/* Nota interna da equipe */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="nota-equipe"
                    className="text-xs font-medium text-slate-600 dark:text-[#94A3B8]"
                  >
                    Nota interna da equipe
                  </label>
                  {(isNoteDirty ||
                    savingNoteId === selectedMessage.id ||
                    savedNoteId === selectedMessage.id) && (
                    <button
                      type="button"
                      disabled={savingNoteId === selectedMessage.id || !isNoteDirty}
                      onClick={() => void handleSaveNote(selectedMessage)}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-[#1A2540] border border-slate-200 dark:border-[#1E293B] text-[11px] font-semibold text-emerald-700 dark:text-[#10B981] hover:bg-slate-200/70 dark:hover:bg-[#1E293B] disabled:opacity-60 cursor-pointer"
                    >
                      {savedNoteId === selectedMessage.id && !isNoteDirty && (
                        <Check className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>
                        {savingNoteId === selectedMessage.id
                          ? 'Salvando...'
                          : savedNoteId === selectedMessage.id && !isNoteDirty
                            ? 'Nota salva'
                            : 'Salvar nota'}
                      </span>
                    </button>
                  )}
                </div>
                <textarea
                  id="nota-equipe"
                  rows={2}
                  maxLength={500}
                  value={selectedNoteValue}
                  onChange={(e) =>
                    setNoteDrafts((prev) => ({
                      ...prev,
                      [selectedMessage.id]: e.target.value,
                    }))
                  }
                  placeholder="Escreva observações internas visíveis apenas no painel administrativo..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-[13px] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:border-emerald-600 dark:focus:border-[#10B981] resize-y"
                />
              </div>

              {/* Histórico de mensagens */}
              <div className="flex flex-col gap-2.5 p-3.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B]">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-[#1E293B]">
                  <span className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Histórico de mensagens
                  </span>
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-[#10B981]">
                    {selectedMessage.threadToken ? 'Canal ao vivo' : 'Registro inicial'}
                  </span>
                </div>

                {threadLoading ? (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] py-2">
                    Sincronizando mensagens...
                  </p>
                ) : threadMessages.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] py-2">
                    Nenhuma mensagem registrada nesta conversa ainda.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2.5 max-h-64 overflow-y-auto pr-1">
                    {threadMessages.map((item, idx) => {
                      const isTeam = item.sender === 'equipe';
                      const senderLabel = isTeam
                        ? 'Equipe'
                        : activeThread?.visitorAlias || selectedMessage.name;
                      return (
                        <div
                          key={`${item.at}-${idx}`}
                          className={`flex flex-col gap-1 max-w-[85%] ${
                            isTeam ? 'items-end self-end' : 'items-start self-start'
                          }`}
                        >
                          <span
                            className={`text-[11px] font-medium tabular-nums ${
                              isTeam
                                ? 'text-emerald-700 dark:text-[#10B981]'
                                : 'text-slate-500 dark:text-[#94A3B8]'
                            }`}
                          >
                            {senderLabel} · {formatIsoTime(item.at)}
                          </span>
                          <div
                            className={`px-3 py-2 rounded-xl border text-[13px] leading-relaxed whitespace-pre-wrap ${
                              isTeam
                                ? 'bg-emerald-50 border-emerald-500 text-emerald-950 dark:bg-[#003824] dark:border-[#10B981] dark:text-[#6FFBBE]'
                                : 'bg-white border-slate-200 text-slate-800 dark:bg-[#1A2540] dark:border-[#1E293B] dark:text-[#F1F5F9]'
                            }`}
                          >
                            {item.text}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Campo de resposta */}
              {selectedMessage.threadToken ? (
                <form
                  onSubmit={(e) => void handleSendAdminReply(selectedMessage, e)}
                  className="flex flex-col gap-2.5"
                >
                  <label htmlFor="resposta-cliente" className="sr-only">
                    Responder ao cliente
                  </label>
                  <textarea
                    id="resposta-cliente"
                    rows={3}
                    maxLength={1000}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    placeholder="Escreva sua resposta para enviar ao cliente..."
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-[13px] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:border-emerald-600 dark:focus:border-[#10B981] resize-y"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={sendingReply || !replyDraft.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {sendingReply ? 'Enviando...' : 'Enviar resposta ao cliente'}
                      </span>
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] rounded-lg p-3">
                  Mensagem anterior à ativação do chat direto por protocolo. Utilize os botões de telefone ou e-mail no topo para responder.
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </section>
  );
}
