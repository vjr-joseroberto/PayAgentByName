# Infra — 03 · Deploy (última fase do roadmap)

> Regra do projeto (Q8): rodar **local** é o padrão; hospedar é a **última tarefa**. **Exceção a registrar:** a trilha ENS exige um **link de demo ao vivo** (o vídeo sozinho não qualifica), então pelo menos uma exposição pública do app é necessária antes da submissão.

## 1. Opções (do mais barato ao mais robusto)

| Opção | Esforço | Quando usar | Observações |
|---|---|---|---|
| **A. Túnel para a máquina local** (Cloudflare Tunnel `cloudflared`, ngrok) | 15 min | Cumprir o "link ao vivo" na janela de avaliação | URL pública temporária; a máquina precisa ficar ligada |
| **B. Frontend estático (Vercel/Netlify/Cloudflare Pages) + backend em PaaS (Railway/Render/Fly.io)** | 1–2 h | Demo estável | SQLite precisa de volume persistente; segredos no painel do provedor |
| **C. VPS único (Docker Compose: backend + nginx servindo o build do front)** | 2–3 h | Controle total | Mais manutenção |

Recomendação para o hackathon: **A para o primeiro link**, **B** se sobrar tempo.

## 2. Preparar o build

- Backend: `npm run build` (typecheck) e rodar com `node --import tsx` ou compilar com `tsc` para `dist/` (decisão em F10; `tsx` em produção é aceitável no MVP).
- Frontend: `VITE_API_URL=<url pública do backend> npm run build` → `frontend/dist`.
- Variáveis de ambiente de produção = as do `.env` (sem `OWNER_PK`; **não** envie a chave do dono ao servidor).

## 3. CORS e segurança no ar

- `CORS_ORIGIN` = domínio do front.
- **Sem autenticação** no MVP: qualquer visitante poderia disparar pagamentos. Mitigações obrigatórias no ar:
  1. Rotas que gastam (`/invoices/:id/process`, `/demo/scenarios/*`) protegidas por `DEMO_TOKEN` (cabeçalho `x-demo-token`) e limitação de taxa simples.
  2. Os tetos do Router já limitam o dano (≤ 8 USDC/dia).
  3. Documentar no README que é uma demo de testnet.
- Segredos só nas variáveis do provedor. Revisar o histórico do git antes de publicar (`git log -p | grep -i "_PK"`).

## 4. Passo a passo (opção A)

1. `npm run dev` no backend (porta 3001) e `npm run build && npx vite preview` no front (porta 4173) — ou servir o `dist` pelo próprio Fastify (`@fastify/static`) para ter **uma só URL**.
2. `cloudflared tunnel --url http://localhost:3001` → URL pública `https://*.trycloudflare.com`.
3. Ajustar `CORS_ORIGIN`/`VITE_API_URL` e rebuildar o front se estiverem em origens distintas.
4. Smoke test pela URL pública (ver abaixo).
5. Colocar a URL no README e no formulário de submissão.

## 5. Smoke test pós-deploy

- [ ] `/health` responde
- [ ] Painel carrega saldos reais
- [ ] Cenário `happy-link-swap` termina em `PAID` com hash válido
- [ ] Cenário `scammer` termina em `ONCHAIN_REJECTED`
- [ ] Revisão: assinatura do MetaMask (perfil do revisor) aprova um recebedor novo
- [ ] `docs/entrega/` atualizado com a URL

## 6. Plano de volta (rollback)
Manter a versão local funcionando. Se o ambiente público falhar, regravar o vídeo com a demo local e registrar a limitação no README.
