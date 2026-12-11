# Admin weather assistant

Open `/es/admin/weather` from the admin sidebar. Access to both the page and
`POST /api/weather-assistant` requires the existing `ADMIN_EMAILS` allowlist.
The current local configuration has one administrator. No anonymous access or
agent bearer-token access is accepted.

The chat keeps its transcript in session storage. Follow-up questions can use
up to four previous user questions. For example, “¿Y mañana?” can reuse the
town from the preceding question. The tool inspector below each answer shows
which weather tools ran for that turn.

## Configuration

- `OPENAI_API_KEY`: existing server-side credential.
- `WEATHER_ASSISTANT_MODEL`: optional override; default `gpt-4.1-mini`.
- Weather provider: Open-Meteo current weather, daily forecasts and geocoding, with no API key
  for this personal learning prototype. Review provider subscription terms
  before expanding it to commercial/public use.

## Request flow

1. `components/admin/weather-form.tsx` sends `{ question, locale, history }` through
   `lib/api/weather-assistant.ts`.
2. The route authenticates the admin and validates the question, locale and optional history.
3. `lib/services/weather-assistant.ts` calls Responses API with instructions,
   the active question, its separate chronological history and the `get_weather`,
   `get_forecast` and `get_hourly_forecast` tools.
4. The tools geocode a location name. `get_weather` fetches current conditions.
   `get_forecast` selects the requested dates from seven daily forecasts starting
   on the current local date. Relative days use the forecast location’s timezone.
   `get_hourly_forecast` requests a local time window and returns hourly temperature,
   wind, gusts and precipitation measurements.
5. The service sends `function_call_output` with the original `call_id` and
   uses `previous_response_id` to continue the same chain. Instructions and
   tools are supplied on every model request.
6. A completed response with no pending function calls and nonempty text is
   returned as `{ success: true, data: { answer, usedWeather, toolCalls } }`.

The browser cannot supply a previous response ID or choose tools/models.
There are at most three model requests and two weather lookups per submission,
with an overall timeout. Invalid arguments, missing locations and provider
failures are returned to the model as structured tool results. Unknown tools,
incomplete responses and upstream model errors fail safely.

The geocoder prefers an exact town name among the results, then uses the provider’s ranking. The resolved location is included in the answer.
Add a country or region to distinguish towns with the same name. The assistant provides current conditions and daily forecasts using data from [Open-Meteo](https://open-meteo.com).

OpenAI responses use `store: true` for the response chain; no IDs or weather
results are persisted in the Trailrunningcal database.

## Observability

When `LATITUDE_API_KEY` and `LATITUDE_PROJECT_SLUG` are configured, the existing
startup instrumentation exports the run to Latitude. Each question is grouped
under `weather-assistant`, with a `weather-assistant` tag and feature/locale
metadata. OpenAI calls include the model, messages and token usage. Each
weather tool execution has a child tool span with its call ID, arguments,
result, duration and error status, including errors returned as tool results.
Each request supplies its own recent context from the tab.

`next.config.ts` keeps `openai` external to the server bundle so startup
instrumentation and route handlers share the same patched SDK instance.

The existing Langfuse instrumentation remains enabled. The existing masking
rules also apply to Latitude's tool argument and result attributes. Short-lived
verification scripts must initialize telemetry before importing the agent,
await its readiness, and flush telemetry before exiting.
