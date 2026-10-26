# Supporter Mode Panel — Dashboard Scope

## User-selected behavior
- Trigger: only the configured owner's messages.
- Account routing: manually choose one connected supporter account for each selected group chat.
- Reaction: custom emoji chosen in the panel.

## Panel requirements
- Dedicated Supporter Mode navigation entry; do not reuse or overwrite the existing Banat reaction settings.
- Master enable switch plus per-group enable switch.
- Group selector and explicit account assignment.
- Custom emoji input/selector with validation and a clear default.
- Per-group cooldown setting to avoid duplicate/repeated reactions.
- Connection status per account, plus recent sanitized success/error activity.
- Clear unavailable state if the bot backend cannot safely run independent Messenger sessions; never display fake connected accounts.

## API contract to coordinate with mess-bot
- Read Supporter Mode configuration.
- Save validated configuration.
- Read available group IDs and verified connected-account metadata.
- Read recent Supporter Mode activity/errors.
- API errors must be surfaced to the operator; do not silently fall back to the primary account.

## Guardrails
- Trigger only on owner-authored messages, never bot-authored roasts or other members' messages.
- Do not change existing reaction-engine settings.
- Do not expose session cookies, appState, API keys, or message bodies.
- Do not deploy or merge from this work.

## Acceptance tests
- Panel loads/saves its own configuration independently.
- Group/account selections remain stable on refresh.
- Invalid emoji, missing account, and disconnected account produce visible validation errors.
- Mobile and desktop navigation both expose the panel.
- Typecheck, lint, and production build pass.
