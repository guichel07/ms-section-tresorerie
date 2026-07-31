import { fmt } from '../constants';
import { computeBalance, withRunningBalances, type Movement } from '../balance';

export type ChatAiProvider = 'claude' | 'gemini';

export interface ChatAiCredentials {
  provider: ChatAiProvider;
  apiKey: string;
  model?: string;
}

export interface TresorerieChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface TresorerieChatContext {
  movements: Movement[];
}

const DEFAULT_CHAT_MODELS: Record<ChatAiProvider, string> = {
  claude: 'claude-sonnet-5',
  gemini: 'gemini-2.5-flash',
};

export type TresorerieChatErrorCode = 'missing_credentials' | 'request_failed' | 'invalid_response';

export class TresorerieChatError extends Error {
  readonly code: TresorerieChatErrorCode;

  constructor(code: TresorerieChatErrorCode, message: string) {
    super(message);
    this.name = 'TresorerieChatError';
    this.code = code;
  }
}

/** Résume les vrais mouvements de trésorerie (solde, historique complet) en texte compact — jamais de donnée inventée. */
function buildContextText(context: TresorerieChatContext): string {
  if (context.movements.length === 0) return 'Aucun mouvement de trésorerie enregistré pour le moment.';

  const balance = computeBalance(context.movements);
  const withRunning = withRunningBalances(context.movements);
  const totalEntrees = context.movements.filter((m) => m.type === 'entree').reduce((s, m) => s + m.amount, 0);
  const totalSorties = context.movements.filter((m) => m.type === 'sortie').reduce((s, m) => s + m.amount, 0);

  const list = withRunning
    .map(
      (m) =>
        `- ${m.type === 'entree' ? 'Entrée' : 'Sortie'} de ${m.amount} F — "${m.label}", le ${m.date} (solde après : ${m.runningBalance} F)${m.proofImage ? ' [justificatif joint]' : ''}`
    )
    .join('\n');

  return `Solde actuel : ${balance} F. Total des entrées : ${totalEntrees} F. Total des sorties : ${totalSorties} F. ${context.movements.length} mouvement(s) au total.\n\nHistorique complet (du plus récent au plus ancien) :\n${list}`;
}

function buildSystemPrompt(context: TresorerieChatContext): string {
  return `Tu es l'assistant Trésorerie de Mama Solution. Réponds en français, de façon concise et factuelle.
Tu dois t'appuyer UNIQUEMENT sur les données réelles ci-dessous — n'invente jamais un montant, un motif ou une date qui n'y figure pas.
Si l'information demandée n'est pas dans ces données, dis-le clairement plutôt que d'inventer une réponse.

Données réelles de trésorerie :
${buildContextText(context)}`;
}

const SEARCH_STOPWORDS = new Set([
  'de', 'du', 'des', 'la', 'le', 'les', 'un', 'une', 'et', 'ou', 'a', 'au', 'aux', 'en', 'sur',
  'pour', 'par', 'qui', 'que', 'nous', 'vous', 'ils', 'elle', 'il', 'on', 'ce', 'cette', 'ces',
  'notre', 'nos', 'votre', 'vos', 'leur', 'leurs', 'avec', 'sans', 'plus', 'quel', 'quelle',
  'solde', 'mouvement', 'entree', 'sortie', 'combien',
]);

function matchesQuestion(label: string, questionLower: string): boolean {
  return label
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !SEARCH_STOPWORDS.has(w))
    .some((word) => questionLower.includes(word));
}

/** Repli hors-ligne, sans appel réseau : recherche par mot-clé dans le vrai libellé des mouvements, plus le solde — utilisé quand aucune IA n'est configurée. */
export function localTresorerieSearch(question: string, context: TresorerieChatContext): string {
  const q = question.toLowerCase();

  if (q.includes('solde')) {
    return `Solde actuel : ${fmt(computeBalance(context.movements))}.`;
  }

  const lines: string[] = [];
  for (const m of context.movements) {
    if (!matchesQuestion(m.label, q)) continue;
    lines.push(`${m.type === 'entree' ? 'Entrée' : 'Sortie'} de ${fmt(m.amount)} — "${m.label}", le ${m.date.slice(0, 10)}.`);
  }

  if (lines.length === 0) {
    return "Aucun mouvement correspondant trouvé dans les données réelles (aucune IA configurée pour une recherche plus large — recherche par mot-clé uniquement).";
  }
  return lines.join('\n');
}

export class TresorerieChatClient {
  private credentials: ChatAiCredentials | null = null;

  configure(credentials: ChatAiCredentials): void {
    if (!credentials.apiKey.trim()) {
      throw new TresorerieChatError('missing_credentials', "La clé d'API ne peut pas être vide");
    }
    this.credentials = credentials;
  }

  isConfigured(): boolean {
    return this.credentials !== null;
  }

  async ask(history: TresorerieChatMessage[], context: TresorerieChatContext): Promise<string> {
    if (!this.credentials) {
      throw new TresorerieChatError('missing_credentials', "Aucun fournisseur IA n'est configuré (Claude ou Gemini)");
    }

    const system = buildSystemPrompt(context);
    return this.credentials.provider === 'claude'
      ? this.callClaude(this.credentials, system, history)
      : this.callGemini(this.credentials, system, history);
  }

  private async callClaude(
    credentials: ChatAiCredentials,
    system: string,
    history: TresorerieChatMessage[]
  ): Promise<string> {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': credentials.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: credentials.model ?? DEFAULT_CHAT_MODELS.claude,
        max_tokens: 2048,
        system,
        messages: history.map((m) => ({ role: m.role, content: m.content })),
      }),
    });

    if (!response.ok) {
      throw new TresorerieChatError('request_failed', `L'appel à Claude a échoué (HTTP ${response.status})`);
    }

    const data = (await response.json()) as {
      content?: { type?: string; text?: string }[];
      stop_reason?: string;
    };
    const text = data.content?.find((block) => block.type === 'text')?.text;
    if (!text) {
      const hint = data.stop_reason === 'max_tokens' ? ' (réponse coupée, réessaie)' : '';
      throw new TresorerieChatError('invalid_response', `Claude a renvoyé une réponse vide${hint}`);
    }
    return text;
  }

  private async callGemini(
    credentials: ChatAiCredentials,
    system: string,
    history: TresorerieChatMessage[]
  ): Promise<string> {
    const model = credentials.model ?? DEFAULT_CHAT_MODELS.gemini;
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${credentials.apiKey}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: history.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
        }),
      }
    );

    if (!response.ok) {
      throw new TresorerieChatError('request_failed', `L'appel à Gemini a échoué (HTTP ${response.status})`);
    }

    const data = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new TresorerieChatError('invalid_response', 'Gemini a renvoyé une réponse vide');
    }
    return text;
  }
}
