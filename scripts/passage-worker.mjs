import { extractPassage } from "../lib/passages.mjs";

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ result: extractPassage(data.text, data.question) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
