import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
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

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedMsgId) || null,
    [messages, selectedMsgId],
  );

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
    } catch (err) {
      setMsgActionError(
        formatFirestoreActionError(err, 'Não foi possível excluir esta mensagem.'),
      );
    }
  };

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={msgSearch}
            onChange={(e) => setMsgSearch(e.target.value)}
            placeholder="Buscar por nome, protocolo, telefone, profissão ou texto..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-emerald-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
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
                    ? 'bg-white dark:bg-[#1A2540] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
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
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar Leads CSV</span>
          </button>
        </div>
      </div>

      {(messagesError || msgActionError) && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
          {messagesError || msgActionError}
        </div>
      )}

      {loadingMessages ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-6 text-sm text-slate-500">
          Carregando atendimentos...
        </div>
      ) : filteredMessages.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-10 text-center space-y-2">
          <p className="text-sm font-semibold">Nenhum atendimento encontrado</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Os envios feitos pelo atendimento direto no site aparecerão aqui em tempo real.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredMessages.map((msg) => {
            const isExpanded = selectedMsgId === msg.id;
            const noteValue = noteDrafts[msg.id] ?? msg.adminNote;
            const phoneDigits = msg.phone.replace(/\D/g, '');
            const statusTone =
              msg.status === 'novo'
                ? 'text-emerald-700 dark:text-emerald-400'
                : msg.status === 'em_atendimento'
                  ? 'text-amber-700 dark:text-amber-400'
                  : msg.status === 'respondido'
                    ? 'text-sky-700 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400';

            return (
              <article
                key={msg.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
                        {msg.protocol}
                      </span>
                      <span className="text-xs text-slate-400">·</span>
                      <h3 className="text-base font-bold">{msg.name}</h3>
                      <span className="text-xs text-slate-400">·</span>
                      <span className={`text-xs font-semibold ${statusTone}`}>
                        {CONTACT_STATUS_LABELS[msg.status]}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {msg.phone}
                      {msg.email ? ` · ${msg.email}` : ''}
                      {' · '}
                      {PROFESSION_LABELS[msg.profession] || msg.profession}
                      {' · '}
                      {formatSourceLabel(msg.source)}
                      {' · '}
                      {formatDateTime(msg.createdAtMs)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Pacote:{' '}
                      <strong className="font-semibold text-slate-700 dark:text-slate-200">
                        {PACKAGE_LABELS[msg.packageInterest]}
                      </strong>
                      {' · '}
                      Preferência:{' '}
                      <strong className="font-semibold text-slate-700 dark:text-slate-200">
                        {CONTACT_CHANNEL_LABELS[msg.contactChannel]}
                      </strong>
                      {' · '}
                      Horário:{' '}
                      <strong className="font-semibold text-slate-700 dark:text-slate-200">
                        {BEST_TIME_LABELS[msg.bestTime]}
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMsgActionError(null);
                        onSelectMsgId(isExpanded ? null : msg.id);
                        setReplyDraft('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {isExpanded ? 'Recolher conversa' : 'Responder no site'}
                      </span>
                    </button>

                    {phoneDigits.length >= 8 && (
                      <a
                        href={`tel:${phoneDigits}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ligar</span>
                      </a>
                    )}

                    {msg.email && (
                      <a
                        href={`mailto:${encodeURIComponent(msg.email)}?subject=${encodeURIComponent(`Retorno ao seu atendimento (${msg.protocol})`)}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>E-mail</span>
                      </a>
                    )}

                    {msg.status === 'novo' && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateMessageStatus(msg.id, 'em_atendimento')
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Em atendimento</span>
                      </button>
                    )}

                    {msg.status !== 'respondido' && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateMessageStatus(msg.id, 'respondido')
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Marcar respondida</span>
                      </button>
                    )}

                    {msg.status !== 'arquivado' && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateMessageStatus(msg.id, 'arquivado')
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Arquivar</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleDeleteMessage(msg.id, msg.threadToken)}
                      aria-label="Excluir mensagem"
                      title="Excluir mensagem"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {msg.message ? (
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    {msg.message}
                  </p>
                ) : (
                  <p className="text-xs italic text-slate-400 pt-1">
                    Sem texto adicional na mensagem inicial.
                  </p>
                )}

                {msg.adminNote && !isExpanded && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 rounded-lg px-3 py-2">
                    <span className="font-semibold">Nota interna:</span> {msg.adminNote}
                  </p>
                )}

                {isExpanded && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-4">
                    <div className="rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Conversa ao vivo com {msg.name}
                        </h4>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          O visitante vê suas respostas em tempo real no site
                        </span>
                      </div>

                      {!msg.threadToken ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Mensagem anterior à ativação do chat direto em protocolo. Use Ligar ou E-mail para responder.
                        </p>
                      ) : threadLoading ? (
                        <p className="text-xs text-slate-500">Sincronizando mensagens...</p>
                      ) : activeThread && activeThread.messages.length > 0 ? (
                        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                          {activeThread.messages.map((item, idx) => {
                            const isTeam = item.sender === 'equipe';
                            return (
                              <div
                                key={`${item.at}-${idx}`}
                                className={`rounded-lg p-2.5 text-xs leading-relaxed ${
                                  isTeam
                                    ? 'ml-6 bg-slate-900 text-white dark:bg-emerald-500/20 dark:text-slate-100 border border-transparent dark:border-emerald-500/30'
                                    : 'mr-6 bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800'
                                }`}
                              >
                                <div className="flex items-center justify-between opacity-75 mb-0.5 text-[11px]">
                                  <span className="font-semibold">
                                    {isTeam ? 'Você (Equipe)' : activeThread.visitorAlias}
                                  </span>
                                  <span className="tabular-nums">
                                    {formatIsoTime(item.at)}
                                  </span>
                                </div>
                                <p className="whitespace-pre-wrap">{item.text}</p>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">
                          Nenhuma mensagem na linha do tempo.
                        </p>
                      )}

                      {msg.threadToken && (
                        <form
                          onSubmit={(e) => void handleSendAdminReply(msg, e)}
                          className="flex gap-2"
                        >
                          <input
                            type="text"
                            maxLength={1000}
                            value={replyDraft}
                            onChange={(e) => setReplyDraft(e.target.value)}
                            placeholder="Responder diretamente para o visitante no site..."
                            className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                          />
                          <button
                            type="submit"
                            disabled={sendingReply || !replyDraft.trim()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 disabled:opacity-45 cursor-pointer shrink-0"
                          >
                            <Send className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{sendingReply ? 'Enviando...' : 'Enviar'}</span>
                          </button>
                        </form>
                      )}
                    </div>

                    <div className="flex flex-wrap items-end gap-2">
                      <div className="flex-1 min-w-[220px]">
                        <label
                          htmlFor={`note-${msg.id}`}
                          className="block text-xs font-semibold mb-1"
                        >
                          Anotação interna (visível apenas no painel administrativo)
                        </label>
                        <input
                          id={`note-${msg.id}`}
                          type="text"
                          maxLength={500}
                          value={noteValue}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [msg.id]: e.target.value,
                            }))
                          }
                          placeholder="Ex.: Proposta enviada, aguardar retorno na sexta..."
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={savingNoteId === msg.id}
                        onClick={() => void handleSaveNote(msg)}
                        className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                      >
                        {savingNoteId === msg.id ? 'Salvando...' : 'Salvar nota'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
