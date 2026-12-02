Crie uma página web de demonstração (single-page, UM único arquivo HTML com CSS e JS embutidos) que servirá como PORTFÓLIO para eu oferecer criação de sites a profissionais autônomos brasileiros (advogados, engenheiros, fisioterapeutas, personal trainers, nutricionistas, psicólogos, arquitetos, contadores etc.).

# 1. OBJETIVO
Ao abrir a página, o profissional deve pensar: "isso é a minha cara, eu quero um desses". Ela é, ao mesmo tempo, (1) uma demonstração real de site profissional e (2) uma vitrine do meu serviço.

A página deve ser IMPRESSIONANTE, LEVE e EXCELENTE NO CELULAR. Se duas regras entrarem em conflito, a ordem de prioridade é: 1º experiência mobile, 2º leveza, 3º efeitos visuais.

# 2. PRIORIDADE MÁXIMA: EXPERIÊNCIA MOBILE
A maioria dos clientes abrirá este link pelo WhatsApp, no celular, muitas vezes em um Android simples e conexão 4G. Projete PRIMEIRO para 360×640 px e depois amplie para tablet e desktop (media queries com min-width). A versão desktop é secundária.

## 2.1 Primeira tela (acima da dobra, em 360×640)
- Deve mostrar, sem rolar: a barra de demonstração compacta, a profissão ativa, o nome e a frase de impacto do hero e o botão principal. O mockup de celular NÃO pode empurrar o botão para baixo da dobra.
- Barra "Modo demonstração" compacta (máx. 56 px de altura), com rótulo curto ("Veja como ficaria para:") e chips de profissão em linha única, com rolagem horizontal, scroll-snap, fade nas bordas indicando que há mais opções e o chip ativo centralizado automaticamente (scrollIntoView). Ao trocar de profissão, rolar suavemente para o início do site de exemplo.
- Mockup de celular: no mobile, menor (cerca de 55% da largura), ao lado ou abaixo do texto do hero, nunca antes do botão. No desktop pode ser maior.

## 2.2 Layout e tipografia
- <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"> e respeitar áreas seguras com env(safe-area-inset-top/bottom/left/right)
- Nunca usar 100vh: usar 100svh/100dvh com fallback
- ZERO rolagem horizontal em qualquer largura (320, 360, 390, 412, 768 e 1024 px). Nada pode estourar a tela: chips, textos longos, cards de preço
- Tipografia fluida com clamp(): corpo entre 16 e 18 px, títulos escaláveis, line-height de 1.5 a 1.65, parágrafos curtos (3 a 4 linhas no celular)
- Usar rem (não px) para texto, respeitando fonte ampliada do sistema
- Espaçamento generoso entre seções; cards em coluna única no mobile, com padding confortável
- Contraste forte (o celular é usado ao sol e com brilho baixo)

## 2.3 Toque e polegar
- Alvos de toque de no mínimo 48×48 px, com 8 px ou mais entre eles
- CTAs principais ao alcance do polegar: botões largos (largura total no mobile) com rótulos claros
- UM ÚNICO botão/barra fixa inferior, discreta, que só aparece depois da primeira tela: "Quero meu site", abrindo o MEU WhatsApp. Não criar nenhum outro botão flutuante, para não haver confusão com o WhatsApp do site de exemplo
- No site de exemplo, os botões de WhatsApp são ilustrativos: ao tocar, mostrar um aviso curto "Isto é uma demonstração. Quer um igual para você?" com botão para o MEU WhatsApp
- Hover e brilho que segue o cursor SOMENTE dentro de @media (hover: hover) and (pointer: fine). No toque, usar feedback com :active (leve escala/opacidade)
- -webkit-tap-highlight-color discreto e touch-action: manipulation

## 2.4 Formulário (mobile)
- Campos com font-size mínimo de 16 px (evita zoom automático no iOS)
- Atributos corretos: type="tel", type="email", inputmode, autocomplete, enterkeyhint
- Labels visíveis (não só placeholder) e botão de envio de largura total
- Formulário apenas visual, com nota de LGPD

## 2.5 Navegador embutido do WhatsApp e redes sociais
- Tudo deve funcionar sem depender de recursos limitados nesses navegadores
- "Compartilhar esta demonstração": usar navigator.share se existir; senão copiar o link; se a cópia falhar, mostrar o link selecionável em um campo
- O hash da URL (#advogado) deve funcionar mesmo em navegador embutido
- Links wa.me abertos de forma simples (sem popups nem window.open)
- Open Graph e Twitter Card com título e descrição curtos, para o preview do link ficar atraente na conversa

## 2.6 Orientação e extras
- Funcionar em paisagem sem barras fixas cobrindo o conteúdo
- theme-color coerente com a profissão ativa (atualizar via JS ao trocar)

# 3. PRINCÍPIO CENTRAL: IMPRESSIONANTE E LEVE
O efeito uau deve vir de DESIGN INTELIGENTE, não de peso. Antes de adicionar qualquer recurso visual, pergunte: "isso custa pouco no celular?". Se não, escolha uma alternativa mais barata.

## 3.1 Orçamento de performance (metas obrigatórias)
- HTML final (CSS + JS + dados) com no máximo ~90 KB sem compressão
- Zero imagens externas, bibliotecas, frameworks, iframes e vídeos
- No máximo 2 famílias do Google Fonts e 3 a 4 pesos no total, com <link rel="preconnect">, display=swap e fallback em system fonts de tamanho parecido (evita saltos de layout)
- Lighthouse no celular: Performance, Acessibilidade, Boas práticas e SEO, todos 95+
- LCP abaixo de 2 s em 4G e CLS próximo de 0
- JavaScript abaixo de 15 KB (sem contar o objeto de dados), sem bloquear a renderização (script no fim do body ou defer)

## 3.2 Regras de animação barata
- Animar SOMENTE transform e opacity. Nunca width, height, top, left, margin, box-shadow ou filter
- Proibido: backdrop-filter, blur pesado, sombras enormes, SVG com filtros
- Revelar seções ao rolar com IntersectionObserver (nunca evento scroll), uma única vez por elemento
- content-visibility: auto nas seções abaixo da dobra
- will-change apenas onde for realmente necessário
- Respeitar prefers-reduced-motion (desligar tudo, exceto trocas de estado essenciais)
- Animações contínuas apenas no hero, pausadas quando a aba estiver oculta ou o elemento fora da tela; no mobile, intensidade reduzida ou fundo estático
- Evitar camadas sobrepostas em excesso (custam GPU em Android básico)

## 3.3 Os 4 momentos "uau" (obrigatórios, todos de baixo custo)
1. TROCA DE PROFISSÃO COMO TRANSFORMAÇÃO: ao clicar em outra profissão, paleta, tipografia de destaque e clima visual mudam com transição suave, usando só variáveis CSS e troca de data-attribute no <html>
2. HERO COM PERSONALIDADE: fundo com gradientes CSS e formas geométricas (mesh gradient lento ou padrão sutil), diferente para cada profissão, com movimento mínimo
3. MOCKUP DE CELULAR EM CSS PURO: no hero, um celular desenhado só com CSS, mostrando uma miniatura do site daquela profissão, para o cliente se imaginar no celular dos seus próprios clientes
4. ACABAMENTO: cards com leve elevação e brilho que segue o cursor (só em dispositivos com hover), números que contam até o valor final ao entrar na tela, microinterações nos botões

# 4. ESTRUTURA DA PÁGINA

## 4.1 Barra superior fixa ("Modo demonstração")
Seletor de profissão (chips, conforme 2.1) que troca INSTANTANEAMENTE todo o site de exemplo: textos, serviços, depoimentos, FAQ, ícones, paleta e tom de voz. Profissões iniciais: Advogado(a), Engenheiro(a), Fisioterapeuta, Personal Trainer, Nutricionista, Psicólogo(a), Arquiteto(a), Contador(a).

Arquitetura: todo o conteúdo fica em UM objeto JavaScript de dados. A página renderiza SOMENTE a profissão ativa, via template, reaproveitando o mesmo DOM (atualizando textos, sem recriar a página). Reservar alturas mínimas nas seções para evitar saltos de layout ao trocar.

## 4.2 Site de exemplo (muda conforme a profissão)
- Hero: nome fictício, especialidade, frase de impacto, botão "Agendar pelo WhatsApp" (ilustrativo, conforme 2.3) e mockup de celular
- Sobre: apresentação humana e confiável, com registro profissional fictício (OAB, CREA, CREFITO, CREF, CRN, CRP, CAU, CRC etc.)
- Serviços: 4 a 6 cards com ícones SVG inline simples (paths curtos, reaproveitados com <symbol>/<use>)
- Como funciona: 3 a 4 passos
- Depoimentos: 3 fictícios, com iniciais no lugar de fotos
- FAQ em acordeão, usando <details>/<summary> nativo
- Contato: botão de WhatsApp (ilustrativo), formulário visual, horários, endereço fictício e placeholder estilizado de mapa feito em CSS (SEM iframe). No mobile, botões grandes de ligar (tel:) e de abrir rota (link para o Maps)
- Rodapé com aviso discreto "Conteúdo ilustrativo para demonstração" e nota de LGPD

## 4.3 Seção "QUERO O MEU SITE"
Identidade visual própria, claramente separada do site de exemplo.
- Título empático, ex.: "Seu consultório, escritório ou estúdio merece ser encontrado."
- Benefícios em linguagem simples: aparecer no Google, passar credibilidade, receber contatos direto no WhatsApp, funcionar bem no celular, ser fácil de atualizar
- Argumento de venda embutido: informar que ESTA PRÓPRIA PÁGINA carrega rápido e funciona bem no celular, e que é isso que o cliente dele também terá (o peso baixo como prova)
- 3 pacotes: Essencial (página única), Profissional (até 5 seções + formulário + SEO local) e Completo (blog, agendamento, integrações), com valores editáveis [R$ ___]. No mobile, empilhados em coluna única, com o Profissional destacado como "mais escolhido"
- Incluso: domínio, hospedagem, certificado de segurança, otimização para celular, prazo de entrega
- Passo a passo: conversa → proposta → aprovação → entrega
- Botão grande "Falar comigo no WhatsApp" com wa.me/[MEU NÚMERO] e mensagem pré-preenchida
- Meus dados: [MEU NOME], [MINHA CIDADE/ESTADO], [MEU E-MAIL], [MEU INSTAGRAM]

# 5. DESIGN
- Moderno, limpo, premium e acolhedor, sem cara de template genérico
- Paleta e personalidade por profissão: advogado em azul-marinho/dourado sóbrio; fisioterapeuta e nutricionista em verde/teal leve; personal trainer em cores vibrantes; psicólogo em tons calmos; engenheiro e arquiteto com visual técnico e minimalista; contador sóbrio e confiável
- Todo o tema controlado por variáveis CSS (cores, raio de borda, fonte de destaque, intensidade de sombra)
- Sem imagens externas: gradientes, formas geométricas, padrões CSS e SVG inline; reservar áreas bem visíveis para fotos reais futuras
- Modo claro e escuro automático via prefers-color-scheme (apenas trocando variáveis)
- Acessível: contraste adequado, HTML semântico, foco visível, aria onde necessário

# 6. CONTEÚDO (MUITO IMPORTANTE)
- Todo o texto em português do Brasil, natural, humano e persuasivo, sem clichês
- Copy específica por profissão, com serviços e dúvidas reais do mercado (advogado = "Consulta inicial", "Direito de Família"; fisioterapeuta = "Avaliação postural", "Pilates clínico"; personal = "Treino online", "Consultoria de hábitos")
- Respeitar as normas de publicidade das profissões regulamentadas: tom sóbrio, SEM promessas de resultado, sem "garantido", sem antes/depois
- Apenas nomes, registros, telefones e endereços FICTÍCIOS
- Nota de LGPD no formulário e no rodapé

# 7. FUNCIONALIDADES (JavaScript puro, sem frameworks)
- Troca de profissão sem recarregar a página
- Hash na URL (ex.: #advogado) lido ao abrir e em hashchange, para eu enviar links diretos por cliente
- Barra/botão fixo "Quero meu site" (meu WhatsApp), conforme 2.3
- Aviso de demonstração nos botões do site de exemplo
- Menu mobile e rolagem suave (scroll-behavior em CSS)
- Botão "Compartilhar esta demonstração" com fallbacks (2.5)

# 8. SEO E COMPARTILHAMENTO (leve)
- <title>, meta description, Open Graph e Twitter Card básicos
- Favicon como emoji em SVG data-URI (zero arquivos extras)
- lang="pt-BR" e meta theme-color

# 9. ENTREGA
- Um único arquivo .html pronto para abrir e hospedar
- Código limpo e comentado, com o objeto de dados no topo e instruções de como adicionar uma nova profissão
- Ao final, um RELATÓRIO com:
  a) Leveza: tamanho estimado do arquivo, número de requisições externas (esperado: apenas as fontes) e técnicas usadas para manter a página rápida
  b) Checklist mobile confirmando: nenhuma rolagem horizontal em 320 px; botão principal visível na primeira tela em 360×640; alvos de toque ≥ 48 px; campos ≥ 16 px; áreas seguras respeitadas; fallback de compartilhamento; hover só em dispositivos com hover
- Lista curta do que preciso substituir (meu nome, WhatsApp, e-mail, valores, redes sociais)