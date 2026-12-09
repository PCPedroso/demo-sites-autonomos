ATUALIZAÇÃO DA PÁGINA JÁ CRIADA: ADICIONAR MÓDULO DE AGENDAMENTO ONLINE

Mantenha TUDO que já existe: estrutura, design, troca de profissão pelo objeto de dados, regras mobile, regras de leveza, textos, o botão fixo único "Quero meu site" e os avisos de demonstração. NÃO reescreva nem simplifique o que já funciona. Faça apenas as alterações abaixo e devolva o arquivo .html COMPLETO e atualizado, marcando com comentários <!-- NOVO --> e <!-- ALTERADO --> cada trecho modificado.
[Se estiver em outra conversa, cole aqui o HTML atual: ______ ]

Prioridades (inalteradas): 1º mobile, 2º leveza, 3º efeitos.
Orçamento atualizado: o módulo pode adicionar no máximo ~10 KB; HTML total até ~100 KB; JS até ~20 KB (sem contar os dados). Continuam proibidos na demo: iframes, bibliotecas, scripts e requisições externas.

## 1. O QUE CONSTRUIR
No site de exemplo, crie uma seção ancorada "Agendamento" (logo após "Serviços") com um widget SIMULADO, em HTML/CSS/JS puro, que muda com a profissão ativa. Nada é enviado a lugar nenhum. Fluxo em 3 passos na mesma tela, com indicador de progresso:
1. SERVIÇO E MODALIDADE: cards selecionáveis com nome, duração e modalidade (presencial, online, domicílio ou visita, conforme a profissão).
2. DIA E HORÁRIO: faixa horizontal com os próximos 14 dias (scroll-snap; dias sem atendimento desabilitados) e grade de horários (3 colunas em 360 px, alvos ≥ 48 px). Os horários são gerados por JS de forma DETERMINÍSTICA (mesma profissão = mesmos horários), com alguns indisponíveis, respeitando antecedência mínima, intervalo entre atendimentos e janelas de atendimento da profissão. Exibir "Horário de Brasília".
3. DADOS: apenas os campos mínimos da profissão, checkbox de consentimento LGPD (obrigatório) e botão "Confirmar agendamento".
TELA FINAL: resumo (serviço, data, hora, modalidade), aviso "Isto é uma demonstração. Nenhum agendamento foi feito." e botão "Quero isso no meu site" que abre o MEU WhatsApp (wa.me/5554992637981) com mensagem pré-preenchida contendo a profissão, o serviço e o horário escolhidos (encodeURIComponent). Incluir o link "Agendar novamente".

## 2. DADOS
Adicione ao objeto de cada profissão a chave `agendamento`: { rotuloBotao, servicos:[{nome, duracaoMin, modalidades[]}], diasAtendimento, janelas, antecedenciaMinHoras, intervaloMin, campos[], avisoFormulario, textoConfirmacao, politicaCancelamento }. Tudo configurável ali, sem mexer na lógica. Comente no código como editar.

## 3. CUIDADOS POR PROFISSÃO (refletir nos dados e na copy)
- Advogado(a): "Consulta inicial" (50 min, presencial/online). Campos: nome, WhatsApp, e-mail, área de interesse (lista genérica). NÃO pedir detalhes do caso; aviso "Não envie informações do seu caso por este formulário." Sem "consulta grátis", sem escassez ("últimas vagas") e sem promessas. Tom sóbrio.
- Psicólogo(a): "Primeira sessão" (50 min, presencial/online). Campos mínimos: nome, WhatsApp, e-mail. NÃO perguntar o motivo. Texto de confirmação neutro e discreto. Mencionar que o atendimento online segue as normas do conselho profissional.
- Fisioterapeuta: avaliação (60 min), sessão e pilates; presencial ou domicílio. Campos mínimos; dados de saúde só por escolha de lista, nunca texto livre obrigatório. Sem antes/depois.
- Nutricionista: primeira consulta (60 min) e retorno (30 min). Campos mínimos. Sem promessas de resultado nem antes/depois.
- Personal Trainer: aula experimental, aula individual e treino online; local (academia, parque, domicílio, online); opção de recorrência semanal; política de cancelamento (ex.: 12 h). Questionário de saúde só DEPOIS do agendamento (mencionar na confirmação).
- Engenheiro(a) e Arquiteto(a): visita técnica e reunião de briefing (60 a 90 min); campos: cidade/bairro (não o endereço completo) e tipo de projeto; intervalo maior entre atendimentos (60 min, deslocamento).
- Contador(a): reunião de diagnóstico (40 min, online/presencial); campo "perfil" (MEI, autônomo, empresa); aviso de períodos de maior demanda (ex.: temporada do Imposto de Renda).
Todos: coleta mínima de dados, consentimento LGPD, política de cancelamento visível e copy conforme as normas de publicidade da profissão.

## 4. MOBILE (prioridade máxima)
- Zero rolagem horizontal em 320, 360, 390 e 412 px (a faixa de dias rola dentro do próprio container, com fade nas bordas).
- Alvos ≥ 48 px; campos com font-size ≥ 16 px; type="tel"/"email", autocomplete, inputmode e enterkeyhint corretos; labels visíveis.
- Botões de avançar/confirmar em largura total, inline (NÃO fixos). Reservar altura mínima no widget para não haver salto de layout ao trocar de passo ou de profissão.
- Enquanto o módulo estiver visível (IntersectionObserver), esconder a barra fixa "Quero meu site", para não cobrir os botões. Continua existindo UM único elemento fixo na página.
- Hover só em @media (hover: hover); no toque, feedback com :active.

## 5. ACESSIBILIDADE E LEVEZA
- Horários e serviços como grupo de opções (role="radiogroup"/"radio" ou inputs radio nativos), navegação por teclado, foco visível, aria-live para anunciar o resumo e as mudanças de passo, foco movido para o título do novo passo.
- Animar só transform e opacity; respeitar prefers-reduced-motion; renderizar a grade com UMA função reaproveitando o DOM; sem bibliotecas.

## 6. INTEGRAÇÃO COM O RESTANTE
- O botão principal do hero passa a rolar até o módulo, com rótulo por profissão ("Agendar consulta", "Agendar avaliação", "Agendar aula experimental", "Agendar visita técnica", "Agendar reunião"). Os demais botões de WhatsApp do site de exemplo seguem ilustrativos, com o aviso de demonstração.
- No mockup de celular do hero, mostrar uma mini-grade de horários em CSS puro.
- Na seção "Quero o meu site", adicionar "Agendamento online" aos benefícios e diferenciá-lo nos pacotes, em linguagem simples e sem citar nomes de ferramentas. Essencial: botão de agendamento pelo WhatsApp com mensagem pronta. Profissional: página de agendamento ligada à sua agenda, com confirmação por e-mail. Completo: vários serviços, lembretes e, opcionalmente, pagamento.

## 7. COMENTÁRIO PARA IMPLANTAÇÃO REAL
No código, em comentário de até 15 linhas, explique como trocar o widget simulado pela página real do cliente (Google Agenda, Cal.com ou Easy!Appointments): botão que só carrega o iframe ao clique (padrão facade), com loading="lazy", e a recomendação de citar o serviço de agendamento na política de privacidade.

## 8. ENTREGA
Atualize o relatório final: tamanho do arquivo, requisições externas (esperado: só as fontes), checklist mobile (320 px sem rolagem horizontal, alvos ≥ 48 px, campos ≥ 16 px, sem salto de layout ao trocar de profissão, fluxo completo por teclado, barra fixa oculta sobre o módulo) e uma lista curta do que mudou.