// Load the tokenizer off the UI thread and discard inputs after each request.
export function runWorker(payload, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker("./passage-worker.js?v=2");
    const abort = () => { worker.terminate(); reject(signal.reason); };
    signal.addEventListener("abort", abort, { once: true });
    function finish({ result, error }) {
      signal.removeEventListener("abort", abort);
      worker.terminate();
      if (error) reject(new Error(error));
      else resolve(result);
    }
    worker.onmessage = event => finish(event.data);
    worker.onerror = () => finish({ error: "Couldn’t load the tokenizer. Refresh the page and try again." });
    worker.postMessage(payload);
  });
}
