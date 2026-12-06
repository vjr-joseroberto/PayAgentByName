# Frontend — 02 · Design system

Objetivo: **um MVP de hackathon com cara de produto financeiro sério e moderno.** Direção: *"tesouraria noturna"* — fundo escuro profundo, superfícies em vidro sutil, acentos neon contidos e muito respiro. Evitar o visual genérico de template.

> Antes de implementar: carregar a skill de front-end disponível e o guia de design do ambiente; aplicar as decisões abaixo como **restrições**, não como sugestão.

## 1. Fundamentos

### Cor (tokens CSS em `src/styles/tokens.css`)
| Token | Valor | Uso |
|---|---|---|
| `--bg-0` | `#07090F` | Fundo da página |
| `--bg-1` | `#0D111B` | Cartões |
| `--bg-2` | `#141A28` | Elevação, hover |
| `--line` | `rgba(255,255,255,.08)` | Bordas |
| `--text-0` | `#F2F5FA` | Texto principal |
| `--text-1` | `#A3ACBF` | Texto secundário |
| `--brand` | `#7C5CFF` | Ação primária, foco |
| `--brand-2` | `#22D3EE` | Destaques de dado, links |
| `--ok` | `#34D399` | Pago, permitido |
| `--warn` | `#FBBF24` | Aguardando revisão, recusado pela conta |
| `--bad` | `#F87171` | Erro de infraestrutura, bloqueado |

Contraste mínimo AA (4.5:1 para texto). **Cor nunca é o único sinal**: todo status leva ícone + texto.

### Tipografia
- Títulos e números: **Inter Tight** (ou Geist) 600; texto: **Inter** 400/500; hashes e endereços: **JetBrains Mono** 13 px.
- Escala: 12 / 14 / 16 / 20 / 28 / 44. Números com `font-variant-numeric: tabular-nums`.

### Espaço e forma
- Grade de 8 px; cartões com raio 16, botões 12, chips 999.
- Sombras suaves coloridas (`0 20px 60px -20px rgba(124,92,255,.35)`) só no elemento focal da tela.
- Fundo com **gradiente radial** discreto (roxo no canto superior esquerdo, ciano no inferior direito) e ruído sutil.

## 2. Componentes (`src/components/ui`)

| Componente | Detalhes |
|---|---|
| `Button` | primário (gradiente brand), secundário (vidro), perigo; estado `loading` com barra, foco visível |
| `Card` | borda `--line`, `backdrop-filter: blur(12px)`, cabeçalho opcional |
| `StatusBadge` | ícone + rótulo; mapeia `InvoiceStatus` → cor |
| `EnsName` | avatar determinístico (gradiente derivado do hash do nome) + nome + botão copiar |
| `Address` | `0x1234…abcd`, copiar, link no explorador |
| `TokenChip` | símbolo, ícone simples, 6/18 casas formatadas |
| `TxLink` | hash curto + ícone externo |
| `Timeline` | linha vertical, nós que **acendem** em sequência; cada nó com título, detalhe e prova |
| `UsageBar` | barra do teto diário (verde → âmbar > 70% → vermelho > 90%) |
| `Toast` | confirmações e erros, `aria-live` |
| `Modal` | foco preso, `Esc` fecha |
| `GuardCompare` | duas colunas "Allowed" / "Blocked" da tela de guard rails |

## 3. Movimento

- Entrada de cartões: fade + 8 px de subida, 240 ms, `cubic-bezier(.2,.8,.2,1)`, escalonado em 40 ms.
- Linha do tempo: cada nó acende quando o evento chega (SSE/poll), com pulso curto no nó ativo.
- Recusa on-chain: **shake** curto (200 ms) e brilho âmbar na borda do cartão.
- Respeitar `prefers-reduced-motion` (desliga shake e pulso).

## 4. Elementos de "wow" controlados (priorizar nesta ordem)

1. **Timeline viva** da fatura (ENS → risco → cotação → pagamento).
2. **Guard rails lado a lado** (permitido vs recusado) com a transação real.
3. **Avatar ENS** gerado + chips de preferência de token.
4. **Barra de uso do teto diário** animada.
5. Tela de revisão com a pré-visualização do que será assinado (typed data legível).

Não fazer: gráficos decorativos sem dado, 3D, parallax pesado, bibliotecas de animação grandes.

## 5. Acessibilidade

- Teclado em tudo; foco visível (anel 2 px `--brand-2`); ordem lógica.
- `aria-live="polite"` para mudanças de status; rótulos em ícones.
- Alvos de toque ≥ 44 px; layout responsivo a partir de 360 px.
- Não depender de hover.

## 6. Tecnologia de estilo

- **Tailwind CSS 3** com os tokens acima mapeados em `theme.extend.colors` (cores sempre via token, nunca hex solto no JSX).
- Ícones: `lucide-react`.
- Fontes: `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono` (locais, sem CDN).
- Sem biblioteca de componentes pesada; componentes próprios (acima) para controle total do visual.

## 7. Verificação visual

Checklist antes do commit de F7:
- [ ] Captura das 6 telas em 1440 px e 390 px
- [ ] Contraste conferido nas combinações de status
- [ ] `prefers-reduced-motion` testado
- [ ] Nenhum texto cortado com nomes ENS longos (truncar com tooltip)
- [ ] Revisão com a skill de front-end registrada na mensagem do commit
