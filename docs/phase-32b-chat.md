# Phase 32B · Ask GradReach

Open Ask on any workspace page. GradReach uses AI guidance when configured. Start a message with **Saved sources only:** for reviewed evidence without a provider call, or **Search the web for …** for a single live search against your search budget. Web answers require usable grounding links and are held until sources arrive. Treat them as unreviewed and confirm admissions claims with the university. Chat cannot promote evidence, apply or send mail.

The authenticated /api/chat endpoint streams newline-delimited JSON. MongoDB chat_threads stores each conversation under the account and a random thread ID. The title comes from the first question. Use History to resume, New chat to start fresh and Delete chat to remove the selected thread. Avoid personal documents and credentials. Gemini receives the question, up to four recent provider exchanges, target countries, fields and interests, and up to six reviewed excerpts. Local-only turns are excluded from provider history.

For the [DeepSeek web beta](web-beta.md), Brave provides explicit web search snippets. DeepSeek receives only prior DeepSeek turns as conversation history. Replies arrive in one completed message.

## Google operator checklist

- Set server-side LLM_PROVIDER_API_KEY and LLM_PROVIDER_MODEL for Gemini. Each falls back to GEMINI_SEARCH_API_KEY and GEMINI_SEARCH_MODEL respectively. Web requires the search key. Explicitly select an available model that supports Google Search grounding. The default model identifier is gemini-3.5-flash. Check model access, grounding quota and billing in the key's own Google project.
- Check Usage for chat and web_chat calls. A configured GRADREACH_USAGE_POLICY must match the selected model. Without prices, usage is unpriced. Web also reserves an existing daily discovery search. Provider, abuse and spending protections remain active. No subscription is required.
- Run npm test for fixture responses, then the disposable browser suite for account isolation and deletion. Live Gemini calls incur provider usage and require a separate authorized check.

## Future work

Pricing and feature bundles are undecided. Admin MFA needs secure authenticator enrollment, encrypted secret storage, replay protection, single-use recovery codes and a tested lost-device procedure before enforcement.
