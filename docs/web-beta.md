# Phase 32E · Private web beta

The beta uses DeepSeek for chat, extraction, evidence review and optional terminal draft generation. The web draft workflow uses reviewed templates. Brave Search provides discovery and explicit web results. Prior Google chat history remains visible but is excluded from DeepSeek prompts. Local answers use saved evidence. For a private trial use separate accounts, synthetic profiles and no real outreach.

## Operator setup

1. Get API access from [DeepSeek](https://platform.deepseek.com/) and [Brave Search](https://api-dashboard.search.brave.com/). Check pricing, quotas, provider data terms and balances first. Confirm the exact DeepSeek model ID on your account. The sample default is `deepseek-v4-flash`.
2. Review the deployment checklist in [Fly setup](deployment-fly.md). Keep automated searches and outbound outreach disabled. If a usage policy is active, update its model and rates for DeepSeek. Set perGroundingQuery to the Brave price per request. Allow for both services in the per-call web chat reservation. A model mismatch blocks metered requests. Drafts and manual diagnostics are outside the research meter.
3. After merge, run these commands from a clean PowerShell checkout. Inspect any local fly.toml changes first.

```powershell
git switch main
git pull --ff-only
$fly = "$env:USERPROFILE\.fly\bin\fly.exe"
& $fly deploy -a gradreach-agent
.\scripts\configure-deepseek.ps1 -Model deepseek-v4-flash
```

The script checks for the new build, prompts privately for both API keys, imports secrets and restarts Fly. The final check validates configuration only. Never share credentials. For manual setup use GRADREACH_AI_PROVIDER=deepseek, DEEPSEEK_MODEL, DEEPSEEK_API_KEY and SEARCH_PROVIDER_API_KEY (Brave). Setting a DeepSeek key alone selects DeepSeek unless explicitly overridden. The previous Gemini configuration stays isolated. To restore Google routing with existing Google credentials run `& $fly secrets set GRADREACH_AI_PROVIDER=gemini -a gradreach-agent`. Its grounding quota may still block discovery.

4. Optional live check, one synthetic JSON request and one Brave lookup. These may incur charges and are disabled when an app usage policy is set. In that case test through the workspace instead.

```powershell
& $fly ssh console -a gradreach-agent -C "node dist/interfaces/check-beta.js --live"
```

## Before sharing

- Register a second, ordinary account, verify email or Google sign-in, and confirm /admin is denied. Keep the owner account private.
- Save a test profile with a research interest. Ask an ordinary question, then “Search the web for University of Helsinki computer science masters”. Open the source and compare the answer.
- Run professor and program searches, extract one batch and check evidence, deadlines and unknown requirements. Save a program, track its application, generate a draft without sending, then sign out and back in.
- Check persistence, isolation, usage, provider errors and incident logs. Confirm the production health route and rollback plan. Share only the public app link after these pass.
