# Admin weather assistant

Open `/es/admin/weather` from the admin sidebar. The page and the conversation
and weather endpoints require the existing `ADMIN_EMAILS` allowlist.

Chats belong to the authenticated user. Open an existing chat from the history
or create one with **Nuevo chat**. The first question becomes the title. The
transcript and each answer’s tool details are stored in the database.

## Configuration

- `OPENAI_API_KEY`: existing server-side credential.
- `WEATHER_ASSISTANT_MODEL`: optional override; default `gpt-4.1-mini`.
- Weather provider: Open-Meteo current weather, daily forecasts and geocoding, with no API key
  for this personal learning prototype. Review provider subscription terms
  before expanding it to commercial/public use.

## Request flow

1. `POST /api/conversations` creates a conversation for the authenticated admin.
2. The chat sends `{ conversationId, messageId, question, locale }` to
   `POST /api/weather-assistant`. The service reserves the question before calling
   the model. It builds context from the four previous user messages in that chat.
3. Responses API uses the `get_weather`, `get_forecast` and `get_hourly_forecast`
   tools. The service passes each `function_call_output` with its original
   `call_id` and uses `previous_response_id` inside the current turn.
4. The database atomically saves the response and tool calls, completes the
   question, and updates the conversation. The endpoint returns
   `{ success: true, data: { messageId, status } }`. Repeating a message ID
   returns the saved status. A different question in a busy chat returns `409`.
   Pending requests expire after 90 seconds.

The browser cannot supply a previous response ID or choose tools/models.
There are at most three model requests and two weather lookups per submission,
with an overall timeout. Invalid arguments, missing locations and provider
failures are returned to the model as structured tool results. Unknown tools,
incomplete responses and upstream model errors fail safely.

The geocoder prefers an exact town name among the results, then uses the provider’s ranking. The resolved location is included in the answer.
Add a country or region to distinguish towns with the same name. The assistant provides current conditions and daily forecasts using data from [Open-Meteo](https://open-meteo.com).

OpenAI responses use `store: true` for the response chain during one turn. The
chat database stores the rendered conversation and normalized tool results.

## Observability

When `LATITUDE_API_KEY` and `LATITUDE_PROJECT_SLUG` are configured, the existing
startup instrumentation exports the run to Latitude. Each question is grouped
under `weather-assistant`, with a `weather-assistant` tag and feature/locale
metadata. OpenAI calls include the model, messages and token usage. Each
weather tool execution has a child tool span with its call ID, arguments,
result, duration and error status, including errors returned as tool results.
Each request uses recent context loaded from its own conversation.

`next.config.ts` keeps `openai` external to the server bundle so startup
instrumentation and route handlers share the same patched SDK instance.

The existing Langfuse instrumentation remains enabled. The existing masking
rules also apply to Latitude's tool argument and result attributes. Short-lived
verification scripts must initialize telemetry before importing the agent,
await its readiness, and flush telemetry before exiting.
