import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const captureException = vi.fn();

const init = vi.fn();
vi.mock('@sentry/react', () => ({ captureException, init, browserTracingIntegration: vi.fn() }));

describe('application error monitoring', () => {
  beforeEach(() => captureException.mockClear());
  afterEach(() => vi.unstubAllEnvs());

  it('does not transmit errors when monitoring is not configured', async () => {
    const { captureAppError } = await import('./sentry');
    captureAppError(new Error('private failure'), 'react-root');
    await Promise.resolve();

    expect(captureException).not.toHaveBeenCalled();
  });

  it('reports only the error and a low-cardinality source tag', async () => {
    vi.stubEnv('VITE_SENTRY_DSN', 'https://public@example.invalid/1');
    const error = new Error('render failed');
    const { captureAppError } = await import('./sentry');

    captureAppError(error, 'react-route');

    await vi.waitFor(() => expect(captureException).toHaveBeenCalledWith(error, {
      tags: { app_error_source: 'react-route' },
    }));
  });
});

it('removes private data before sending errors and traces', async () => {
  vi.stubEnv('VITE_SENTRY_DSN', 'https://public@example.invalid/1');
  try {
    const { initSentry } = await import('./sentry');
    initSentry();
    await vi.waitFor(() => expect(init).toHaveBeenCalled());
    const { beforeSend, beforeSendTransaction } = init.mock.calls[0][0];
    const fields = {
      user: { email: 'sensitive' }, request: { url: 'sensitive' }, breadcrumbs: [{ message: 'sensitive' }],
      extra: { draft: 'sensitive' }, transaction: '/join/sensitive',
    };
    const error = beforeSend({ ...fields, message: 'sensitive', exception: { values: [{
      value: 'sensitive', stacktrace: { frames: [{ filename: 'index.js?sensitive', vars: { form: 'sensitive' } }] },
    }] } });
    const trace = beforeSendTransaction({ ...fields, spans: [{ description: 'sensitive', data: { url: 'sensitive' } }] });
    expect(JSON.stringify([error, trace])).not.toContain('sensitive');
  } finally { vi.unstubAllEnvs(); }
});
