import { supabase } from '../supabase';
import type { Json } from './database.types';

export const CURRENT_CONSENT_VERSION = '2026-06-05-v1';

/**
 * Boundary cast for values written to `jsonb` columns. These values are
 * JSON-serializable at runtime, but their concrete app types (domain interfaces,
 * Record<string, unknown>, …) don't structurally satisfy the generated `Json`
 * type, which requires a recursive index signature. This names that conversion
 * at the single point it happens — the DB write — instead of scattering casts.
 */
// Preserve the non-null top level of objects and arrays for required jsonb
// columns. Nullable inputs still return Json, including null.
export function asJson(value: object): NonNullable<Json>;
export function asJson(value: unknown): Json;
export function asJson(value: unknown): Json {
  return value as Json;
}

/**
 * Boundary cast for READING a `jsonb` column back into a known app shape. The DB
 * stores it as `Json`; the caller asserts the shape it was written with. Symmetric
 * to {@link asJson}.
 */
export function fromJson<T>(value: Json | null | undefined): T {
  return value as T;
}

export function dbError(error: { message?: string; code?: string }): Error {
  return new Error(error.message || `Database error (code: ${error.code ?? 'unknown'})`);
}

// supabase.functions.invoke surfaces a generic "Edge Function returned a non-2xx
// status code" message on HTTP errors and drops the function's JSON { error }
// body, which it carries on FunctionsHttpError.context (a Response). Recover the
// real reason so the UI can show what actually went wrong.
export async function edgeFunctionErrorMessage(error: unknown, fallback: string): Promise<string> {
  const context = (error as { context?: unknown })?.context;
  if (context instanceof Response) {
    try {
      const body = await context.clone().json();
      const detail = body?.detail ? ` — ${typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)}` : '';
      if (typeof body?.error === 'string' && body.error.trim()) return `${body.error}${detail}`;
    } catch {
      try {
        const text = await context.clone().text();
        if (text.trim()) return text.trim();
      } catch { /* fall through to message */ }
    }
  }
  const message = (error as { message?: unknown })?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
}

export function isMissingFoodImportSchema(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    /food_types|instrumental_samples|import_batches|e_tongue_measurements|gcms_compounds|composition_profiles|instrumental_measurement_profiles/i.test(message) &&
    /schema cache|could not find|does not exist|PGRST205/i.test(message)
  );
}

export async function acceptPanelistConsent(userId: string): Promise<string> {
  const acceptedAt = new Date().toISOString();
  const { error } = await supabase
    .from('profiles')
    .update({
      consent_accepted_at: acceptedAt,
      consent_version: CURRENT_CONSENT_VERSION,
      consent_user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
    })
    .eq('id', userId);

  if (error) throw dbError(error);
  return acceptedAt;
}

export async function insertAuditEvent(input: {
  actorId?: string | null;
  eventType: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const uuidEntityId = input.entityId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.entityId)
    ? input.entityId
    : null;
  const metadata = input.entityId && !uuidEntityId
    ? { entityId: input.entityId, ...input.metadata }
    : input.metadata;

  const { error } = await supabase.from('audit_events').insert({
    actor_id: input.actorId ?? null,
    event_type: input.eventType,
    entity_type: input.entityType,
    entity_id: uuidEntityId,
    metadata: asJson(metadata ?? {}),
  });
  if (error && !/audit_events|schema cache|does not exist/i.test(error.message ?? '')) throw dbError(error);
}
