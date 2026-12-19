function waitForActivation(registration, signal) {
  const worker = registration.installing ?? registration.waiting ?? registration.active;
  if (!worker) return Promise.reject(new Error('The offline worker is not available.'));
  return new Promise((resolve, reject) => {
    function cleanup() {
      worker.removeEventListener('statechange', checkState);
      signal.removeEventListener('abort', cancel);
    }
    function cancel() {
      cleanup();
      reject(signal.reason);
    }
    function checkState() {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        cleanup();
        if (worker.state === 'activated') resolve();
        else reject(new Error('The offline worker could not install. Check your connection and try again.'));
      }
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      signal.addEventListener('abort', cancel, { once: true });
    }
    worker.addEventListener('statechange', checkState);
    checkState();
  });
}

export async function saveOfflineGuide({ serviceWorker, cacheStorage, timeoutMs = 45000 }) {
  let timer;
  const controller = new AbortController();
  try {
    await Promise.race([
      (async () => {
        const registration = await serviceWorker.register('service-worker.js');
        await waitForActivation(registration, controller.signal);
        if (!await cacheStorage.match(new URL('index.html', window.location.href))) {
          throw new Error('The daily guide was not saved to the offline cache.');
        }
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Offline saving timed out. Check your connection and try again.')), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
