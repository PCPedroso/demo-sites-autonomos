# Incubação Temporária de Projetos de Clientes (`clientes/`)

Esta pasta abriga temporariamente os **bundles estáticos em homologação** de clientes criados a partir da **Aplicação Mestre (AM)** enquanto ainda não foram migrados ("emancipados") para um repositório GitHub próprio.

## Regras Obrigatórias da Incubação

1. **Isolamento fora de `src/` e `public/`:**
   - Os arquivos aqui dentro **não** são incluídos no bundle público da vitrine (`dist/`) nem listados como assets públicos estáticos em `/`.
   - O acesso acontece exclusivamente por duas vias controladas pelo servidor Express (`server.ts` + `server/routes/staging.ts`):
     - **Prévia privada autenticada (`GET /api/staging/:requestId/html`)**: exige token Google válido e permissão verificada no Firestore (`ownerUid == auth.uid` ou Admin autorizado).
     - **Link compartilhável revogável (`GET /homologacao/:shareToken`)**: protegido por token aleatório sem PII na coleção `homologacao_links`, podendo ser pausado ou revogado pelo cliente ou pelo Admin a qualquer momento.
2. **Bloqueio de indexação (`noindex`) enquanto estiver na AM:**
   - Todo `index.html` dentro de `clientes/<slug>/` deve conter `<meta name="robots" content="noindex, nofollow">` e o servidor envia `X-Robots-Tag: noindex, nofollow, noarchive` e `Cache-Control: no-store`.
3. **Zero segredos e zero módulos da AM:**
   - Nunca armazene chaves de API, credenciais ou código da vitrine AM (`#welcome-gate`, `#brand-prof-menu`, `#quero-meu-site`, `#admin`, `#preferencias`).
4. **Checklist de Emancipação (quando o cliente for para repositório próprio):**
   - Copiar o conteúdo de `clientes/<slug>/` para o novo repositório GitHub;
   - Remover `<meta name="robots" content="noindex, nofollow">` do `index.html`;
   - Atualizar `<link rel="canonical">`, `og:url` e URLs absolutas com o domínio definitivo do cliente;
   - Copiar a imagem/emblema real ou foto profissional definitiva para `assets/` do novo repositório;
   - Atualizar o campo `deliveredUrl` e mudar o status para `entregue` no painel Admin, podendo em seguida arquivar ou remover a pasta temporária em `clientes/<slug>/`.
