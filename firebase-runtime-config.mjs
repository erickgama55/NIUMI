// Firebase client configuration is public by design. Preview deployments are
// pinned to the isolated Spark test project; the existing production route
// remains unchanged for every non-preview hostname.
const PRODUCTION_CONFIG = Object.freeze({
  apiKey: "AIzaSyCyhdz3UvD5nB3L0pYiVuBQW65Vyhw3G_w",
  authDomain: "niumioax.firebaseapp.com",
  projectId: "niumioax",
  storageBucket: "niumioax.firebasestorage.app",
  messagingSenderId: "1003692894925",
  appId: "1:1003692894925:web:076d341a28df6e3e359784"
});
const TEST_CONFIG = Object.freeze({
  apiKey: "AIzaSyDK7LzmrSexRGC2cwoCocvv-8bRriOscTw",
  authDomain: "niumi-familyvault-test.firebaseapp.com",
  projectId: "niumi-familyvault-test",
  storageBucket: "niumi-familyvault-test.firebasestorage.app",
  messagingSenderId: "571813617989",
  appId: "1:571813617989:web:da112e8941ae4dfd929e2c"
});
const PREVIEW_HOSTS = new Set([
  "niumi-language-preview.erickgm55.workers.dev"
]);
const PREVIEW_HOST_PATTERN = /^[a-f0-9]{8,}-niumi-app\.erickgm55\.workers\.dev$/i;

export function resolveFirebaseRuntimeConfig(hostname) {
  const host = String(hostname || "").trim().toLowerCase().replace(/\.$/, "");
  if (PREVIEW_HOSTS.has(host) || PREVIEW_HOST_PATTERN.test(host)) return TEST_CONFIG;
  // Preview URLs can never fall back to production.
  return PRODUCTION_CONFIG;
}
