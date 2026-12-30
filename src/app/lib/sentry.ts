export function initSentry() {
  const dsn = import.meta.env.VITE_SENTRY_DSN
  if (!dsn) return

  // Monitoring is important, but it should not block the login shell. Load it
  // as a separate chunk; browser tracing still captures route and Core Web
  // Vitals data once initialized.
  void import("@sentry/react").then(Sentry => {
    Sentry.init({
      dsn,
      environment: import.meta.env.MODE,
      release: import.meta.env.VITE_APP_VERSION,
      sendDefaultPii: false,
      // Keep code locations and release metadata. Never send signed URLs,
      // form text, navigation history or database error values.
      beforeSend(event) {
        delete event.user;
        delete event.request;
        delete event.extra;
        delete event.breadcrumbs;
        delete event.message;
        delete event.transaction;
        for (const exception of event.exception?.values ?? []) {
          exception.value = 'Application error';
          for (const frame of exception.stacktrace?.frames ?? []) {
            if (frame.filename) frame.filename = frame.filename.split(/[?#]/)[0];
            delete frame.vars;
          }
        }
        return event;
      },
      beforeSendTransaction(event) {
        delete event.user;
        delete event.request;
        delete event.extra;
        delete event.breadcrumbs;
        event.transaction = event.contexts?.trace?.op === 'pageload' ? 'pageload' : 'navigation';
        for (const span of event.spans ?? []) {
          delete span.description;
          span.data = {};
        }
        if (event.contexts?.trace) delete event.contexts.trace.data;
        return event;
      },
      tracesSampleRate: import.meta.env.PROD ? 0.2 : 1.0,
      integrations: [Sentry.browserTracingIntegration()],
    })
  })
}

export type AppErrorSource = 'react-root' | 'react-route'

export function captureAppError(error: unknown, source: AppErrorSource) {
  if (!import.meta.env.VITE_SENTRY_DSN) return

  const reportable = error instanceof Error ? error : new Error('Unknown application error')
  void import('@sentry/react')
    .then(Sentry => {
      Sentry.captureException(reportable, {
        tags: { app_error_source: source },
      })
    })
    .catch(() => {
      // Monitoring must never replace or interrupt the user-facing recovery path.
    })
}
