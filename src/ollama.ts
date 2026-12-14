// A ProviderSession that answers through a local model served by Ollama's OpenAI-compatible endpoint
// (http://localhost:11434/v1). AI Connect normally routes answers through the visitor's AI Wallet; its
// agent loop (runConversation) is provider-agnostic, so this session lets the same loop, tools and
// message format run against a local model with no wallet, no account and no API key.
//
// AI Connect does not export its own OpenAI-compatible session (webSession is internal), so this
// re-implements the small ProviderSession interface. It is non-streaming: Ollama returns the whole
// answer, which is all the agent loop and the eval need. onUsage reports the token counts of each model
// turn, which the loop itself does not surface, so a caller can sum tokens across a multi-step answer.

import type {
  AssistantMessage,
  ChatMessage,
  ChatRequest,
  ChatResponse,
  FinishReason,
  GenerationOptions,
  ProviderSession,
  ToolCall,
  ToolDefinition,
  ToolChoice,
  ToolResultPart,
  Usage,
} from '@tensorpass/aiconnect';

export interface OllamaSessionConfig {
  model: string;
  endpoint?: string;
  providerName?: string;
  fetch?: typeof fetch;
  // Called once per model turn with that turn's token counts, so a caller can sum them over a whole answer.
  onUsage?: (usage: Usage) => void;
}

interface WireToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface WireMessage {
  role: string;
  content: string | null;
  tool_calls?: WireToolCall[];
  tool_call_id?: string;
}

interface WireChoice {
  message?: { content?: string | null; tool_calls?: WireToolCall[] };
  finish_reason?: string;
}

interface WireResponse {
  model?: string;
  choices?: WireChoice[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

const DEFAULT_ENDPOINT = 'http://localhost:11434/v1/chat/completions';

const FINISH_REASONS: Record<string, FinishReason> = {
  stop: 'stop',
  length: 'length',
  tool_calls: 'toolCalls',
  content_filter: 'contentFilter',
};

function textOf(content: string | ToolResultPart[] | Parameters<typeof String>[0]): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .filter((part): part is { type: 'text'; text: string } => (part as { type?: string }).type === 'text')
      .map((part) => part.text)
      .join('\n');
  }
  return String(content ?? '');
}

function toWireMessages(messages: ChatMessage[]): WireMessage[] {
  return messages.map((message): WireMessage => {
    if (message.role === 'assistant') {
      const calls = message.toolCalls?.map((call): WireToolCall => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: JSON.stringify(call.arguments ?? {}) },
      }));
      return {
        role: 'assistant',
        content: message.content ? message.content : null,
        ...(calls && calls.length ? { tool_calls: calls } : {}),
      };
    }
    if (message.role === 'tool') {
      return { role: 'tool', tool_call_id: message.toolCallId, content: textOf(message.content) };
    }
    return { role: message.role, content: textOf(message.content) };
  });
}

function toWireTools(tools: ToolDefinition[]): unknown[] {
  return tools.map((tool) => ({
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
  }));
}

function toWireToolChoice(choice: ToolChoice): unknown {
  if (typeof choice === 'object') {
    return { type: 'function', function: { name: choice.name } };
  }
  return choice;
}

function parseArguments(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw || '{}') as unknown;
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function applyOptions(body: Record<string, unknown>, options: GenerationOptions | undefined): void {
  if (!options) {
    return;
  }
  if (options.maxTokens !== undefined) {
    body.max_tokens = options.maxTokens;
  }
  if (options.temperature !== undefined) {
    body.temperature = options.temperature;
  }
  if (options.topP !== undefined) {
    body.top_p = options.topP;
  }
  if (options.stop) {
    body.stop = options.stop;
  }
  if (options.toolChoice !== undefined) {
    body.tool_choice = toWireToolChoice(options.toolChoice);
  }
  if (options.parallelToolCalls !== undefined) {
    body.parallel_tool_calls = options.parallelToolCalls;
  }
}

export function ollamaSession(config: OllamaSessionConfig): ProviderSession {
  const endpoint = config.endpoint ?? DEFAULT_ENDPOINT;
  const providerName = config.providerName ?? 'Ollama';
  const doFetch = config.fetch ?? fetch;

  return {
    providerId: providerName,
    model: config.model,
    async chat(request: ChatRequest): Promise<ChatResponse> {
      const body: Record<string, unknown> = {
        model: config.model,
        messages: toWireMessages(request.messages),
        stream: false,
        // The agent loop sends no generation options, so default to a deterministic answer; a caller that
        // sets request.options.temperature overrides this in applyOptions below.
        temperature: 0,
      };
      if (request.tools && request.tools.length) {
        body.tools = toWireTools(request.tools);
      }
      applyOptions(body, request.options);

      const response = await doFetch(endpoint, {
        method: 'POST',
        signal: request.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(`${providerName} ${response.status}: ${detail.slice(0, 300)}`);
      }

      const data = (await response.json()) as WireResponse;
      const choice = data.choices?.[0];
      const toolCalls: ToolCall[] = (choice?.message?.tool_calls ?? []).map((call) => ({
        id: call.id,
        name: call.function.name,
        arguments: parseArguments(call.function.arguments),
      }));
      const content = choice?.message?.content ?? '';
      // Some local models report finish_reason "stop" even when they emitted tool calls; the agent loop
      // decides to run tools from message.toolCalls, so reflect that in the reason too.
      let finishReason: FinishReason = FINISH_REASONS[choice?.finish_reason ?? 'stop'] ?? 'stop';
      if (toolCalls.length && finishReason === 'stop') {
        finishReason = 'toolCalls';
      }

      request.onStart?.({ providerName, model: data.model ?? config.model });

      const usage: Usage | undefined = data.usage
        ? {
          inputTokens: data.usage.prompt_tokens ?? 0,
          outputTokens: data.usage.completion_tokens ?? 0,
          cachedInputTokens: 0,
        }
        : undefined;
      if (usage) {
        config.onUsage?.(usage);
      }

      const message: AssistantMessage = {
        role: 'assistant',
        content,
        ...(toolCalls.length ? { toolCalls } : {}),
      };
      return { message, finishReason, model: data.model ?? config.model, ...(usage ? { usage } : {}) };
    },
  };
}
